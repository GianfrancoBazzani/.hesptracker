// The void and the restore of one operation (spec 7.4). A void is a soft delete: the row stays, thus
// the sync does not write a voided order again. Each is one transaction with its activity item.
import { inTransaction } from "@/db/client";
import { getOperationRow, setOperationVoidedAt } from "@/db/queries/operation";
import { addActivity } from "../activity";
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

    const voidedAt = kind === "void" ? deps.now().toISOString() : null;
    if (!(await setOperationVoidedAt(tx, actor.userId, operationId, voidedAt)))
      throw new CoreError("INTERNAL", "The operation changed during the call. Call list_operations and try again.");
    const operation = toSnapshot(toOperationView({ ...row, voidedAt }));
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
