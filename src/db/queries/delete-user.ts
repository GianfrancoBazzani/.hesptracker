import type { Db } from "@/core";

// stub: plan 1 gives the schema and inTransaction. Then this deletes, in one transaction, each record of the user:
// the tool calls, the operations, the exchange connections, the activity, the agents, the accounts, the settings,
// the MANUAL assets of the user, the OAuth tokens and consents, the sessions, the linked accounts, and the user.
export async function deleteUserData(db: Db, userId: string): Promise<void> {
  void db; void userId;
  throw new Error("Plan 1 is not merged.");
}
