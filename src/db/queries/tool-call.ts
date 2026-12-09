// The queries of the table tool_call, the trace of the MCP calls. Each takes the user id.
import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "../client";
import { toolCall } from "../schema";

type ToolCallRecord = typeof toolCall.$inferSelect;

// A row to insert. The user id is a separate argument of insertToolCall.
export type NewToolCallRow = Omit<ToolCallRecord, "userId">;

export type ToolCallRow = Pick<ToolCallRecord, "toolName" | "arguments" | "status" | "durationMs" | "createdAt">;

export async function insertToolCall(db: Db, userId: string, row: NewToolCallRow): Promise<void> {
  await db.insert(toolCall).values({ ...row, userId });
}

// The calls of the user that the item recorded, in the sequence of their time, then of their rowid.
export async function listToolCallsOfActivity(db: Db, userId: string, activityId: string): Promise<ToolCallRow[]> {
  return db
    .select({
      toolName: toolCall.toolName,
      arguments: toolCall.arguments,
      status: toolCall.status,
      durationMs: toolCall.durationMs,
      createdAt: toolCall.createdAt,
    })
    .from(toolCall)
    .where(and(eq(toolCall.userId, userId), eq(toolCall.activityId, activityId)))
    .orderBy(asc(toolCall.createdAt), asc(sql`${toolCall}.rowid`));
}
