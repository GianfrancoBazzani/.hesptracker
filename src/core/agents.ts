import { randomUUID } from "node:crypto";
import { inTransaction, type Db } from "@/db/client";
import {
  findAgentByCallsign,
  findAgentByClient,
  getAgentRow,
  insertAgentIfAbsent,
  listAgentCallsigns,
  listAgentRows,
  updateAgentRow,
  type AgentPatch,
  type AgentRow,
} from "@/db/queries/agent";
import { getLatestConsentTime, getOAuthClientName, revokeClientForUser, userExists } from "@/db/queries/auth";
import { addActivity } from "./activity";
import { requireHuman, type Actor, type AgentActor } from "./actor";
import { isValidCallsign, makeCallsign } from "./callsign";
import type { Deps } from "./deps";
import { CoreError } from "./errors";

// An agent is one MCP client of one user (spec 7.2). The OAuth consent is its authorization; the
// record gives the author label of its changes. A removed record stays, as old items refer to it.
export type AgentView = { id: string; callsign: string; name: string; lastSeenAt: string; removedAt: string | null };

// The user and the OAuth client of the access token of an MCP request.
type ClientOfUser = { userId: string; clientId: string };

// The name of an agent whose client gave no name.
const DEFAULT_AGENT_NAME = "Agent";
// The tries to insert a new record. A try fails only if a different writer took the client or the
// callsign between the read and the insert; the next try reads the records again.
const CREATE_TRIES = 3;

// The OAuth client, for the Consent page. The name is the text that the client gives about itself:
// any client can give the name of a known agent. The origin is the identity that the client cannot
// choose: the host of its Client ID Metadata Document (the client id is the URL of that document),
// or the client id itself if it is not a URL.
export async function getConsentClient(deps: Deps, clientId: string): Promise<{ name: string | null; origin: string }> {
  return { name: await getOAuthClientName(deps.db, clientId), origin: clientOrigin(clientId) };
}

function clientOrigin(clientId: string): string {
  try {
    return new URL(clientId).host || clientId;
  } catch {
    return clientId;
  }
}

// The check of the MCP route for each request: the token of a removed agent is refused, also if it
// is a JWT that is still valid. A client with no record passes only if its user exists: the deletion
// of a user account removes the agent records, and its tokens stay valid until they expire. It
// writes nothing.
export async function checkAgentAccess(deps: Deps, input: ClientOfUser): Promise<void> {
  const row = await findAgentByClient(deps.db, input.userId, input.clientId);
  if (!row) {
    if (!(await userExists(deps.db, input.userId))) throw userDeleted();
    return;
  }
  if (row.removedAt !== null && !(await hasNewConsent(deps.db, input.userId, row))) throw agentRemoved();
}

// The actor of a tool call. The first call of a client creates its record and adds AGENT_ADDED. A
// call of a removed agent after a new consent clears the removal and adds AGENT_ADDED; the callsign
// and the name stay. Each call sets the last use.
export function resolveAgent(deps: Deps, input: ClientOfUser): Promise<AgentActor> {
  return inTransaction(deps.db, async (tx) => {
    const now = deps.now().toISOString();
    for (let tries = 0; tries < CREATE_TRIES; tries++) {
      const found = await findAgentByClient(tx, input.userId, input.clientId);
      if (found) return useRecord(tx, deps, input.userId, found, now);
      const created = await createRecord(tx, deps, input, now);
      if (created) return created;
    }
    throw new CoreError("INTERNAL", "The agent record could not be created. Try the call again.");
  });
}

// The agents of the user, in the sequence of their creation. A removed agent only with includeRemoved.
export async function listAgents(deps: Deps, actor: Actor, opts: { includeRemoved?: boolean } = {}): Promise<AgentView[]> {
  const rows = await listAgentRows(deps.db, actor.userId, { includeRemoved: opts.includeRemoved ?? false });
  return rows.map(toView);
}

// The human changes the callsign or the name of an agent. A change of a label adds no item (spec 7.5).
export async function updateAgent(
  deps: Deps,
  actor: Actor,
  agentId: string,
  patch: { callsign?: string; name?: string },
): Promise<AgentView> {
  requireHuman(actor);
  const changes: AgentPatch = {};
  if (patch.callsign !== undefined) {
    if (!isValidCallsign(patch.callsign))
      throw new CoreError("CALLSIGN_INVALID", "A callsign is 3 or 4 uppercase letters A to Z, for example IMP. SYNC and YOU are reserved.");
    changes.callsign = patch.callsign;
  }
  if (patch.name !== undefined) {
    const name = typeof patch.name === "string" ? patch.name.trim() : "";
    if (name === "") throw new CoreError("INVALID_FIELD", "The agent name must not be empty. Give a name, for example Importer.");
    changes.name = name;
  }
  return inTransaction(deps.db, async (tx) => {
    const row = await findAgent(tx, actor.userId, agentId);
    if (changes.callsign !== undefined && changes.callsign !== row.callsign) {
      if (await findAgentByCallsign(tx, actor.userId, changes.callsign))
        throw new CoreError("CALLSIGN_TAKEN", `Another agent has the callsign ${changes.callsign}. Choose a different callsign.`);
    }
    await updateAgentRow(tx, actor.userId, agentId, changes);
    return toView({ ...row, ...changes });
  });
}

// The human removes an agent: the record gets its removal time, the tokens and the consent of its
// client are revoked, and an AGENT_REMOVED item is added, in one transaction. The record stays.
// An agent that is already removed, with no new consent, is not changed.
export async function removeAgent(deps: Deps, actor: Actor, agentId: string): Promise<void> {
  requireHuman(actor);
  await inTransaction(deps.db, async (tx) => {
    const row = await findAgent(tx, actor.userId, agentId);
    if (row.removedAt !== null && !(await hasNewConsent(tx, actor.userId, row))) return;
    await updateAgentRow(tx, actor.userId, agentId, { removedAt: deps.now().toISOString() });
    await revokeClientForUser(tx, actor.userId, row.oauthClientId);
    await addActivity(tx, deps, actor, { type: "AGENT_REMOVED", data: { callsign: row.callsign, name: row.name } });
  });
}

// The record of an existing client. A removed agent comes back only after a new consent.
async function useRecord(tx: Db, deps: Deps, userId: string, row: AgentRow, now: string): Promise<AgentActor> {
  const actor: AgentActor = { kind: "agent", userId, agentId: row.id, callsign: row.callsign };
  if (row.removedAt === null) {
    await updateAgentRow(tx, userId, row.id, { lastSeenAt: now });
    return actor;
  }
  if (!(await hasNewConsent(tx, userId, row))) throw agentRemoved();
  await updateAgentRow(tx, userId, row.id, { removedAt: null, lastSeenAt: now });
  await addActivity(tx, deps, actor, { type: "AGENT_ADDED", data: { callsign: row.callsign, name: row.name } });
  return actor;
}

// A new record with a free callsign, and its AGENT_ADDED item with the agent as the author. Null if
// a different writer took the client or the callsign first.
async function createRecord(tx: Db, deps: Deps, input: ClientOfUser, now: string): Promise<AgentActor | null> {
  const clientName = await getOAuthClientName(tx, input.clientId);
  const callsign = makeCallsign(clientName, new Set(await listAgentCallsigns(tx, input.userId)));
  const name = clientName?.trim() || DEFAULT_AGENT_NAME;
  const id = randomUUID();
  const inserted = await insertAgentIfAbsent(tx, input.userId, {
    id,
    oauthClientId: input.clientId,
    callsign,
    name,
    lastSeenAt: now,
    removedAt: null,
    createdAt: now,
  });
  if (!inserted) return null;
  const actor: AgentActor = { kind: "agent", userId: input.userId, agentId: id, callsign };
  await addActivity(tx, deps, actor, { type: "AGENT_ADDED", data: { callsign, name } });
  return actor;
}

// True if the user gave the client a consent after the removal of the record. The removal deletes
// the consent, thus a consent that exists after it is a new one.
async function hasNewConsent(db: Db, userId: string, row: AgentRow): Promise<boolean> {
  if (row.removedAt === null) return false;
  const consentAt = await getLatestConsentTime(db, userId, row.oauthClientId);
  return consentAt !== null && Date.parse(consentAt) > Date.parse(row.removedAt);
}

async function findAgent(db: Db, userId: string, agentId: string): Promise<AgentRow> {
  const row = await getAgentRow(db, userId, agentId);
  if (!row) throw new CoreError("NOT_FOUND", "No agent has this id. List the agents to get the ids.");
  return row;
}

function agentRemoved(): CoreError {
  return new CoreError(
    "AGENT_REMOVED",
    "The user removed this agent. Ask the user to connect the agent again; the new consent brings it back.",
  );
}

// The same code as a removed agent: the MCP route gives the 401 challenge, and the client asks for a
// new login.
function userDeleted(): CoreError {
  return new CoreError("AGENT_REMOVED", "The user account of this agent does not exist. Ask the user to connect the agent again.");
}

function toView(row: AgentRow): AgentView {
  return { id: row.id, callsign: row.callsign, name: row.name, lastSeenAt: row.lastSeenAt, removedAt: row.removedAt };
}
