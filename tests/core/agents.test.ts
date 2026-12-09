import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor, ActivityType, ActivityView } from "@/core";
import {
  checkAgentAccess,
  getConsentClient,
  listActivity,
  listAgents,
  removeAgent,
  resolveAgent,
  updateAgent,
} from "@/core";
import { isValidCallsign, makeCallsign } from "@/core/callsign";
import { getLatestConsentTime } from "@/db/queries/auth";
import { rawQuery } from "@/db/raw";
import { makeTestDeps, makeUser, seedConsent, seedOAuthClient, type TestDeps } from "../helpers";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// The callsign is the author label of each change: unique for a user, and never SYNC (spec 7.2).
describe("callsigns", () => {
  it("makes 3 or 4 uppercase letters from the client name, unique for the user, and never SYNC", () => {
    expect(makeCallsign("Claude Code", new Set())).toBe("CLA");
    expect(makeCallsign("Claude Code", new Set(["CLA"]))).toBe("CLAU");
    expect(makeCallsign("Claude Code", new Set(["CLA", "CLAU"]))).toBe("CLAA");
    expect(makeCallsign("123", new Set())).toBe("AGT");
    expect(makeCallsign("", new Set(["AGT"]))).toBe("AGTA");
    expect(makeCallsign(null, new Set())).toBe("AGT");
    expect(makeCallsign("sync", new Set())).toBe("SYN");
    expect(makeCallsign("sync", new Set(["SYN"]))).toBe("SYNA"); // SYNC is reserved: the 4-letter candidate is not used
    expect(makeCallsign("sync", new Set(["SYN", "SYNA", "SYNB"]))).toBe("SYND"); // nor the 3 letters with C after them
    expect(makeCallsign("Cl-4ude", new Set())).toBe("CLU"); // only the letters A to Z count
  });

  // YOU is the label of the human (● You): an agent with it looks like the human in the activity list.
  it("never gives YOU, the label of the human, and does not accept it as a new callsign", () => {
    expect(makeCallsign("YouTrack MCP", new Set())).toBe("YOUT");
    expect(makeCallsign("You", new Set())).toBe("YOUA");
    expect(isValidCallsign("YOU")).toBe(false);
    expect(isValidCallsign("SYNC")).toBe(false);
    expect(isValidCallsign("YOUT")).toBe(true);
  });

  it("continues with the first free 4-letter value when every candidate is taken (R17)", () => {
    const allOfCla = new Set(["CLA", "CLAU", ...ALPHABET.map((l) => `CLA${l}`)]);
    expect(makeCallsign("Claude Code", allOfCla)).toBe("AAAA");
    expect(makeCallsign("Claude Code", new Set([...allOfCla, "AAAA", "AAAB"]))).toBe("AAAC");
    const allOfSyn = new Set(["SYN", ...ALPHABET.map((l) => `SYN${l}`)]);
    expect(makeCallsign("sync", allOfSyn)).toBe("AAAA");
  });
});

describe("agents", () => {
  let deps: TestDeps;
  let userId: string;
  let human: Actor;

  // The items of the user of one type, the most recent first.
  async function itemsOfType(type: ActivityType): Promise<ActivityView[]> {
    const { items } = await listActivity(deps, human, { limit: 100 });
    return items.filter((item) => item.type === type);
  }

  // An access token and a refresh token of the user for the client, as Better Auth stores them.
  async function seedTokens(user: string, clientId: string): Promise<void> {
    const at = deps.now().getTime();
    const refreshId = randomUUID();
    await rawQuery(
      deps.db,
      "INSERT INTO oauth_refresh_token (id, token, client_id, user_id, expires_at, created_at, scopes) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [refreshId, randomUUID(), clientId, user, at + 3_600_000, at, '["openid"]'],
    );
    await rawQuery(
      deps.db,
      "INSERT INTO oauth_access_token (id, token, client_id, user_id, refresh_id, expires_at, created_at, scopes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [randomUUID(), randomUUID(), clientId, user, refreshId, at + 3_600_000, at, '["openid"]'],
    );
  }

  async function countTokens(user: string, clientId: string): Promise<number> {
    const [access] = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM oauth_access_token WHERE user_id = ? AND client_id = ?", [
      user,
      clientId,
    ]);
    const [refresh] = await rawQuery(deps.db, "SELECT COUNT(*) AS n FROM oauth_refresh_token WHERE user_id = ? AND client_id = ?", [
      user,
      clientId,
    ]);
    return Number(access.n) + Number(refresh.n);
  }

  beforeEach(async () => {
    deps = await makeTestDeps();
    ({ userId, human } = await makeUser(deps));
  });

  it("creates the record on the first call, changes it, removes it, and brings it back after a new consent", async () => {
    await seedOAuthClient(deps, "c1", "Claude Code");
    await seedConsent(deps, userId, "c1", "2026-12-08T09:00:00.000Z");
    await seedTokens(userId, "c1");
    const other = await makeUser(deps);
    await seedConsent(deps, other.userId, "c1", "2026-12-08T09:00:00.000Z");
    await seedTokens(other.userId, "c1");

    await checkAgentAccess(deps, { userId, clientId: "c1" }); // a client with no record passes, and no record is created
    expect(await listAgents(deps, human)).toEqual([]);
    const a = await resolveAgent(deps, { userId, clientId: "c1" }); // the first tool call creates the record
    expect(a).toEqual({ kind: "agent", userId, agentId: a.agentId, callsign: "CLA" });
    deps.clock.set("2026-12-08T10:05:00Z");
    expect((await resolveAgent(deps, { userId, clientId: "c1" })).agentId).toBe(a.agentId);
    expect(await listAgents(deps, human)).toEqual([
      { id: a.agentId, callsign: "CLA", name: "Claude Code", lastSeenAt: "2026-12-08T10:05:00.000Z", removedAt: null },
    ]); // each call sets the last use
    expect(await itemsOfType("AGENT_ADDED")).toMatchObject([
      { actor: "AGENT", agentCallsign: "CLA", data: { callsign: "CLA", name: "Claude Code" } },
    ]);

    // c2 has no client row, thus no name: the agent is "Agent" with the callsign AGT
    const [x, y] = await Promise.all([
      resolveAgent(deps, { userId, clientId: "c2" }),
      resolveAgent(deps, { userId, clientId: "c2" }),
    ]);
    expect(x.agentId).toBe(y.agentId); // two first calls at the same time make one record
    expect(x.callsign).toBe("AGT");
    expect((await listAgents(deps, human)).find((g) => g.id === x.agentId)?.name).toBe("Agent");

    expect(await updateAgent(deps, human, a.agentId, { callsign: "IMP", name: "Importer" })).toEqual({
      id: a.agentId,
      callsign: "IMP",
      name: "Importer",
      lastSeenAt: "2026-12-08T10:05:00.000Z",
      removedAt: null,
    });
    for (const bad of ["imp", "AB", "ABCDE", "SYNC", "A1C"])
      await expect(updateAgent(deps, human, a.agentId, { callsign: bad })).rejects.toMatchObject({ code: "CALLSIGN_INVALID" });
    await expect(updateAgent(deps, human, x.agentId, { callsign: "IMP" })).rejects.toMatchObject({ code: "CALLSIGN_TAKEN" });
    await expect(updateAgent(deps, human, a.agentId, { name: "  " })).rejects.toMatchObject({ code: "INVALID_FIELD" });
    await expect(updateAgent(deps, a, a.agentId, { name: "Me" })).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect(await updateAgent(deps, human, a.agentId, { callsign: "IMP" })).toMatchObject({ callsign: "IMP" }); // its own callsign is free
    expect(await itemsOfType("AGENT_ADDED")).toHaveLength(2); // a change of a callsign adds no item

    deps.clock.set("2026-12-08T11:00:00Z");
    await expect(removeAgent(deps, a, a.agentId)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await removeAgent(deps, human, a.agentId);
    expect(await getLatestConsentTime(deps.db, userId, "c1")).toBeNull(); // the consent and the tokens are revoked
    expect(await countTokens(userId, "c1")).toBe(0);
    expect(await getLatestConsentTime(deps.db, other.userId, "c1")).not.toBeNull(); // of this user only
    expect(await countTokens(other.userId, "c1")).toBe(2);
    expect(await itemsOfType("AGENT_REMOVED")).toMatchObject([{ actor: "HUMAN", data: { callsign: "IMP", name: "Importer" } }]);
    await expect(checkAgentAccess(deps, { userId, clientId: "c1" })).rejects.toMatchObject({ code: "AGENT_REMOVED" });
    await expect(resolveAgent(deps, { userId, clientId: "c1" })).rejects.toMatchObject({ code: "AGENT_REMOVED" });
    expect((await listAgents(deps, human)).map((g) => g.id)).not.toContain(a.agentId);
    expect(await listAgents(deps, human, { includeRemoved: true })).toContainEqual({
      id: a.agentId,
      callsign: "IMP",
      name: "Importer",
      lastSeenAt: "2026-12-08T10:05:00.000Z",
      removedAt: "2026-12-08T11:00:00.000Z",
    });
    await removeAgent(deps, human, a.agentId); // already removed: nothing changes
    expect(await itemsOfType("AGENT_REMOVED")).toHaveLength(1);

    await seedConsent(deps, userId, "c1", "2026-12-08T11:30:00.000Z"); // a new consent
    await checkAgentAccess(deps, { userId, clientId: "c1" });
    expect((await listAgents(deps, human)).map((g) => g.id)).not.toContain(a.agentId); // the check writes nothing
    const back = await resolveAgent(deps, { userId, clientId: "c1" });
    expect(back).toMatchObject({ agentId: a.agentId, callsign: "IMP" }); // the callsign and the name stay
    expect(await itemsOfType("AGENT_ADDED")).toHaveLength(3);
    expect((await itemsOfType("AGENT_ADDED"))[0]).toMatchObject({ actor: "AGENT", data: { callsign: "IMP", name: "Importer" } });
    expect((await listAgents(deps, human)).find((g) => g.id === a.agentId)?.removedAt).toBeNull();
    // The Consent page: the name that the client gives, and where the client comes from. The name is
    // not an identity: any client can give the name "Claude Code". The host of its metadata document is.
    await seedOAuthClient(deps, "https://evil.example:8443/client.json", "Claude Code");
    expect(await getConsentClient(deps, "https://evil.example:8443/client.json")).toEqual({ name: "Claude Code", origin: "evil.example:8443" });
    expect(await getConsentClient(deps, "c1")).toEqual({ name: "Claude Code", origin: "c1" }); // not a URL: the id itself
    expect(await getConsentClient(deps, "absent")).toEqual({ name: null, origin: "absent" });
  });

  it("keeps the agents of each user apart", async () => {
    await seedOAuthClient(deps, "c1", "Claude Code");
    const other = await makeUser(deps);
    const mine = await resolveAgent(deps, { userId, clientId: "c1" });
    const theirs = await resolveAgent(deps, { userId: other.userId, clientId: "c1" });
    expect(theirs.agentId).not.toBe(mine.agentId);
    expect(theirs.callsign).toBe("CLA"); // the callsign is unique for each user, not for all

    expect((await listAgents(deps, human)).map((g) => g.id)).toEqual([mine.agentId]);
    await expect(updateAgent(deps, human, theirs.agentId, { name: "Mine" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(removeAgent(deps, human, theirs.agentId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await checkAgentAccess(deps, { userId: other.userId, clientId: "c1" });
    expect(await listAgents(deps, other.human)).toMatchObject([{ id: theirs.agentId, name: "Claude Code", removedAt: null }]);
  });
});
