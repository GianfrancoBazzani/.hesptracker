// The void and the restore of one operation (spec 7.4). A void is a soft delete: the row stays, thus
// the sync does not write a voided order again. Each is one transaction with its activity item.
import { inTransaction, type Db } from "@/db/client";
import { getOperationRow, setOperationVoidedAt, type OperationRow } from "@/db/queries/operation";
import { addActivity, type OperationSnapshot } from "../activity";
import type { Actor } from "../actor";
import type { Deps } from "../deps";
import { CoreError } from "../errors";
import { toOperationView, toSnapshot } from "./read";

// Voids an active operation of the user and adds an OPERATION_VOIDED item.
export function voidOperation(deps: Deps, actor: Actor, operationId: string): Promise<{ activityId: string }> {
  return change(deps, actor, operationId, "void");
}

// Restores a voided operation of the user and adds an OPERATION_RESTORED item.
export function restoreOperation(deps: Deps, actor: Actor, operationId: string): Promise<{ activityId: string }> {
  return change(deps, actor, operationId, "restore");
}

async function change(
  deps: Deps,
  actor: Actor,
  operationId: string,
  kind: "void" | "restore",
): Promise<{ activityId: string }> {
  // Only an agent or the human voids or restores an operation (spec 7.3, 7.4).
  if (actor.kind === "sync")
    throw new CoreError("NOT_ALLOWED", "The sync does not void or restore an operation. Ask the user or an agent to do it.");
  return inTransaction(deps.db, async (tx) => {
    const row = await getOperationRow(tx, actor.userId, operationId);
    if (!row) throw new CoreError("NOT_FOUND", "No operation has this id. Call list_operations to get the ids.");
    if (kind === "void" && row.voidedAt !== null)
      throw new CoreError(
        "ALREADY_VOIDED",
        "The operation is already void. Call list_operations with includeVoided to see it, or restore_operation to restore it.",
      );
    if (kind === "restore" && row.voidedAt === null)
      throw new CoreError("NOT_VOIDED", "The operation is not void, thus there is nothing to restore. Call list_operations to see it.");

    const operation = await setVoided(tx, deps, actor.userId, row, kind === "void");
    const activityId = await addActivity(
      tx,
      deps,
      actor,
      kind === "void"
        ? { type: "OPERATION_VOIDED", data: { activated: [], voided: [operationId], operations: [operation] } }
        : { type: "OPERATION_RESTORED", data: { activated: [operationId], voided: [], operations: [operation] } },
    );
    return { activityId };
  });
}

// Voids (void true) or restores the operation of the user in the transaction of the caller, and
// gives its snapshot for the activity item. The void and the restore of one operation and the undo
// use it. The row must be in the other state: if it changed during the call, the error is INTERNAL.
export async function setVoided(
  tx: Db,
  deps: Deps,
  userId: string,
  row: OperationRow,
  voided: boolean,
): Promise<OperationSnapshot> {
  const voidedAt = voided ? deps.now().toISOString() : null;
  if (!(await setOperationVoidedAt(tx, userId, row.id, voidedAt)))
    throw new CoreError("INTERNAL", "The operation changed during the call. Call list_operations and try again.");
  return toSnapshot(toOperationView({ ...row, voidedAt }));
}
