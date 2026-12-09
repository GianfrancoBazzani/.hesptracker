import { randomUUID } from "node:crypto";
import { inTransaction, type Db } from "@/db/client";
import { insertAccount, listAccountRows } from "@/db/queries/account";
import { getPlatformBySlug, insertPlatformIfAbsent, type PlatformRow } from "@/db/queries/platform";
import { addActivity } from "./activity";
import type { Actor } from "./actor";
import type { Deps } from "./deps";
import { CoreError } from "./errors";

// An account of the user on a platform (spec 6.1). A platform is global and is created on demand.
export type AccountView = { id: string; name: string; platform: { id: string; name: string; slug: string } };

type AccountInput = { platformName: string; name: string };

// Creates the account and its ACCOUNT_CREATED item in one transaction. If the user already has an
// account with this name on this platform, the result is that account, and nothing is written: an
// agent can repeat the call, and no function deletes a duplicate.
export async function createAccount(deps: Deps, actor: Actor, input: AccountInput): Promise<AccountView> {
  return (await createAccountWithItem(deps, actor, input)).account;
}

// The same rules, in the transaction of the caller (the sync of plan 3 uses it).
export async function createAccountInTx(tx: Db, deps: Deps, actor: Actor, input: AccountInput): Promise<AccountView> {
  return (await createAccountWithItemInTx(tx, deps, actor, input)).account;
}

// The same as createAccount, and also the id of the ACCOUNT_CREATED item: null if the account
// already existed. Not in the contract: the tool create_account gives the id to runTool, which
// links the call to the item as its trace (spec 7.5).
export function createAccountWithItem(
  deps: Deps,
  actor: Actor,
  input: AccountInput,
): Promise<{ account: AccountView; activityId: string | null }> {
  return inTransaction(deps.db, (tx) => createAccountWithItemInTx(tx, deps, actor, input));
}

async function createAccountWithItemInTx(
  tx: Db,
  deps: Deps,
  actor: Actor,
  input: AccountInput,
): Promise<{ account: AccountView; activityId: string | null }> {
  const name = toName(input.name, "The account name must not be empty. Give a name, for example Main.");
  const platformName = toName(
    input.platformName,
    "The platform name must not be empty. Give the name of the exchange or the broker, for example Kraken.",
  );
  const slug = toSlug(platformName);
  if (slug === "")
    throw new CoreError("INVALID_FIELD", "The platform name must have a letter or a digit, for example Kraken.");
  const platform = await findOrCreatePlatform(tx, platformName, slug);
  const existing = (await listAccountRows(tx, actor.userId)).find((a) => a.platform.id === platform.id && a.name === name);
  if (existing) return { account: existing, activityId: null };
  const id = randomUUID();
  await insertAccount(tx, actor.userId, { id, platformId: platform.id, name, createdAt: deps.now().toISOString() });
  const activityId = await addActivity(tx, deps, actor, {
    type: "ACCOUNT_CREATED",
    data: { accountName: name, platformName: platform.name },
  });
  return { account: { id, name, platform: { id: platform.id, name: platform.name, slug: platform.slug } }, activityId };
}

// The accounts of the user, in the sequence of their creation.
export async function listAccounts(deps: Deps, actor: Actor): Promise<AccountView[]> {
  return listAccountRows(deps.db, actor.userId);
}

// The slug identifies a platform without regard to case or punctuation: "Trade Republic" and
// "trade-republic" are one platform. Each run of characters that are not a letter or a digit
// becomes "-".
function toSlug(platformName: string): string {
  return platformName
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

function toName(value: unknown, message: string): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (name === "") throw new CoreError("INVALID_FIELD", message);
  return name;
}

// The platform with this slug. A new platform gets the given name. If a different writer adds the
// same slug first, the insert does nothing and the read gives that platform.
async function findOrCreatePlatform(tx: Db, platformName: string, slug: string): Promise<PlatformRow> {
  const found = await getPlatformBySlug(tx, slug);
  if (found) return found;
  await insertPlatformIfAbsent(tx, { id: randomUUID(), name: platformName, slug });
  const created = await getPlatformBySlug(tx, slug);
  if (!created) throw new CoreError("INTERNAL", "The platform could not be created. Try again.");
  return created;
}
