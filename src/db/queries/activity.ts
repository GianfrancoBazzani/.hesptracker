// The queries of the table activity. Each takes the user id. No query deletes an item.
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../client";
import { activity, agent } from "../schema";

type ActivityRecord = typeof activity.$inferSelect;
export type ActivityActorColumn = ActivityRecord["actor"];

// A row to insert. The user id is a separate argument of insertActivity.
export type NewActivityRow = Omit<ActivityRecord, "userId" | "reviewedAt">;

// A row with the current callsign of its agent (null for a human or the sync) and the SQLite rowid,
// which is the second sort key of the list.
export type ActivityRow = Omit<ActivityRecord, "userId"> & { agentCallsign: string | null; rowid: number };

// The position in the list after which the next page starts: the time and the rowid of the last row.
export type ActivityPosition = { createdAt: string; rowid: number };

const rowid = sql<number>`${activity}.rowid`;

const rowColumns = {
  id: activity.id,
  actor: activity.actor,
  agentId: activity.agentId,
  type: activity.type,
  status: activity.status,
  data: activity.data,
  requestId: activity.requestId,
  reviewedAt: activity.reviewedAt,
  createdAt: activity.createdAt,
  agentCallsign: agent.callsign,
  rowid,
};

function selectRows(db: Db, userId: string) {
  return db
    .select(rowColumns)
    .from(activity)
    .leftJoin(agent, and(eq(agent.id, activity.agentId), eq(agent.userId, userId)));
}

export async function insertActivity(db: Db, userId: string, row: NewActivityRow): Promise<void> {
  await db.insert(activity).values({ ...row, userId });
}

// One page of the items of the user, the most recent first: by time, then by rowid. `actors` null
// gives all the actors. `after` null starts at the most recent item.
export async function listActivityRows(
  db: Db,
  userId: string,
  page: { actors: ActivityActorColumn[] | null; after: ActivityPosition | null; limit: number },
): Promise<ActivityRow[]> {
  const { actors, after, limit } = page;
  return selectRows(db, userId)
    .where(
      and(
        eq(activity.userId, userId),
        actors ? inArray(activity.actor, actors) : undefined,
        after
          ? or(
              lt(activity.createdAt, after.createdAt),
              and(eq(activity.createdAt, after.createdAt), sql`${rowid} < ${after.rowid}`),
            )
          : undefined,
      ),
    )
    .orderBy(desc(activity.createdAt), desc(rowid))
    .limit(limit);
}

// The item of the user with this id, or null: an item of a different user is null.
export async function getActivityRow(db: Db, userId: string, activityId: string): Promise<ActivityRow | null> {
  const rows = await selectRows(db, userId)
    .where(and(eq(activity.userId, userId), eq(activity.id, activityId)))
    .limit(1);
  return rows[0] ?? null;
}

// Sets the review time of the item if it has none. The only change of an item.
export async function setActivityReviewedAt(db: Db, userId: string, activityId: string, at: string): Promise<void> {
  await db
    .update(activity)
    .set({ reviewedAt: at })
    .where(and(eq(activity.userId, userId), eq(activity.id, activityId), isNull(activity.reviewedAt)));
}
