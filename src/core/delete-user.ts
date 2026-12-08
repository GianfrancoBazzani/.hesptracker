import { deleteUserData } from "@/db/queries/delete-user";
import type { Actor } from "./actor";
import type { Deps } from "./deps";
import { CoreError } from "./errors";

// The only function that deletes an activity item. Only the human can call it.
export async function deleteUserAccount(deps: Deps, actor: Actor): Promise<void> {
  if (actor.kind !== "human") throw new CoreError("NOT_ALLOWED", "Only you can delete your user account.");
  await deleteUserData(deps.db, actor.userId);
  deps.log.info("user account deleted");
}
