"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { addConnection, removeConnection, syncNow } from "@/core";
import { scrub } from "@/core/secrets";
import { createLogger } from "@/lib/log";
import { requireHumanActor } from "@/lib/session";
import { getSyncDeps } from "@/lib/sync-deps";
import { runAction } from "./run-action";

// The actions of the exchanges block (plan 3). Only the human of the session cookie calls them.
// A key comes in only through addConnectionAction, and no log line, result, or URL holds it.

export async function addConnectionAction(formData: FormData) {
  const actor = await requireHumanActor();
  const apiKey = text(formData.get("apiKey"));
  const apiSecret = text(formData.get("apiSecret"));
  const accountId = text(formData.get("accountId")) || undefined;
  // Each log line of this action passes through scrub with the key and the secret, also in their
  // JSON form, as the logger writes a line as JSON.
  const secrets = [apiKey, apiSecret, apiKey.trim(), apiSecret.trim()].flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]);
  const requestId = randomUUID();
  const log = createLogger(requestId, (line) => {
    const clean = scrub(line, secrets);
    if ((JSON.parse(line) as { level: string }).level === "error") console.error(clean);
    else console.log(clean);
  });
  const deps = { ...getSyncDeps(requestId), log };
  // The result is the ConnectionView, which has no key field.
  const result = await runAction(() => addConnection(deps, actor, { apiKey, apiSecret, accountId }), log);
  revalidatePath("/", "layout");
  return result;
}

export async function syncNowAction(connectionId: string) {
  const actor = await requireHumanActor();
  const deps = getSyncDeps();
  const result = await runAction(() => syncNow(deps, actor, { connectionId }), deps.log);
  revalidatePath("/", "layout");
  return result;
}

export async function removeConnectionAction(connectionId: string) {
  const actor = await requireHumanActor();
  const deps = getSyncDeps();
  const result = await runAction(() => removeConnection(deps, actor, connectionId), deps.log);
  revalidatePath("/", "layout");
  return result;
}

// A field of the form as text: a file or an absent field is empty.
function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}
