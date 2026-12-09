// The undo of an activity item (spec 7.3). Only the human undoes, on the dashboard. The undo is a new
// UNDO item; the item that it undoes does not change. One transaction holds the reads, the changes of
// the operations, and the new item.
import { inTransaction } from "@/db/client";
import { addActivity, findActivity, listItemOperations, pendingUndo, type OperationSnapshot } from "../activity";
import { requireHuman, type Actor } from "../actor";
import type { Deps } from "../deps";
import { CoreError } from "../errors";
import { setVoided } from "./void";

// Voids the operations that the item made active and that are active now, and restores the
// operations that the item voided and that are void now. The UNDO item names the item that it
// undoes, and its own activated (restored) and voided lists hold only the operations that it changed.
export async function undoActivity(deps: Deps, actor: Actor, activityId: string): Promise<{ activityId: string }> {
  requireHuman(actor);
  return inTransaction(deps.db, async (tx) => {
    const item = await findActivity(tx, actor.userId, activityId);
    const pending = pendingUndo(item, await listItemOperations(tx, actor.userId, item));
    if (pending === null)
      throw new CoreError(
        "NOT_UNDOABLE",
        "This type of activity item has no undo. Only a write, a void, a restore, or an undo of operations has one.",
      );
    if (pending.toVoid.length + pending.toRestore.length === 0)
      throw new CoreError(
        "NOTHING_TO_UNDO",
        "The undo changes no operation: each operation of the item is already in its state before the item. List the operations to see them.",
      );

    const operations: OperationSnapshot[] = [];
    for (const row of pending.toRestore) operations.push(await setVoided(tx, deps, actor.userId, row, false));
    for (const row of pending.toVoid) operations.push(await setVoided(tx, deps, actor.userId, row, true));
    const undoId = await addActivity(tx, deps, actor, {
      type: "UNDO",
      data: {
        undoes: activityId,
        activated: pending.toRestore.map((row) => row.id),
        voided: pending.toVoid.map((row) => row.id),
        operations,
      },
    });
    return { activityId: undoId };
  });
}
