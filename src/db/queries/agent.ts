// The queries of the table agent. Each takes the user id.
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../client";
import { agent } from "../schema";

// The record of one MCP client of a user (spec 7.2).
export type AgentRow = Omit<typeof agent.$inferSelect, "userId">;

// The fields that a change of a record can set.
export type AgentPatch = Partial<Pick<AgentRow, "callsign" | "name" | "lastSeenAt" | "removedAt">>;

const rowColumns = {
  id: agent.id,
  oauthClientId: agent.oauthClientId,
  callsign: agent.callsign,
  name: agent.name,
  lastSeenAt: agent.lastSeenAt,
  removedAt: agent.removedAt,
  createdAt: agent.createdAt,
};

// The record of the user for the OAuth client, or null.
export async function findAgentByClient(db: Db, userId: string, clientId: string): Promise<AgentRow | null> {
  const rows = await db
    .select(rowColumns)
    .from(agent)
    .where(and(eq(agent.userId, userId), eq(agent.oauthClientId, clientId)))
    .limit(1);
  return rows[0] ?? null;
}

// The record of the user with this id, or null: a record of a different user is null.
export async function getAgentRow(db: Db, userId: string, agentId: string): Promise<AgentRow | null> {
  const rows = await db
    .select(rowColumns)
    .from(agent)
    .where(and(eq(agent.userId, userId), eq(agent.id, agentId)))
    .limit(1);
  return rows[0] ?? null;
}

// The record of the user with this callsign, or null.
export async function findAgentByCallsign(db: Db, userId: string, callsign: string): Promise<AgentRow | null> {
  const rows = await db
    .select(rowColumns)
    .from(agent)
    .where(and(eq(agent.userId, userId), eq(agent.callsign, callsign)))
    .limit(1);
  return rows[0] ?? null;
}

// The callsigns of all the records of the user, also of the removed ones: a callsign is unique for a user.
export async function listAgentCallsigns(db: Db, userId: string): Promise<string[]> {
  const rows = await db.select({ callsign: agent.callsign }).from(agent).where(eq(agent.userId, userId));
  return rows.map((row) => row.callsign);
}

// The records of the user, in the sequence of their creation: by time, then by rowid.
export async function listAgentRows(db: Db, userId: string, opts: { includeRemoved: boolean }): Promise<AgentRow[]> {
  return db
    .select(rowColumns)
    .from(agent)
    .where(and(eq(agent.userId, userId), opts.includeRemoved ? undefined : isNull(agent.removedAt)))
    .orderBy(asc(agent.createdAt), asc(sql`${agent}.rowid`));
}

// Inserts the record unless a record of the user has its client or its callsign. True if it inserted.
export async function insertAgentIfAbsent(db: Db, userId: string, row: AgentRow): Promise<boolean> {
  const inserted = await db
    .insert(agent)
    .values({ ...row, userId })
    .onConflictDoNothing()
    .returning({ id: agent.id });
  return inserted.length > 0;
}

export async function updateAgentRow(db: Db, userId: string, agentId: string, patch: AgentPatch): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  await db
    .update(agent)
    .set(patch)
    .where(and(eq(agent.userId, userId), eq(agent.id, agentId)));
}
