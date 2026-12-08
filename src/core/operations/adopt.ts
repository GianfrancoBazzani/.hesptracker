// The adoption of an operation from an agent by the sync (spec 8.2). A user can record a Kraken
// order by conversation before the sync gets it. The sync then does not insert a second operation:
// it sets the external id on the operation of the agent and takes the values of the exchange.
import type { Db } from "@/db/client";
import { listAdoptionCandidates, setExchangeValuesOfOperation } from "@/db/queries/operation";
import { getSettingsRow } from "@/db/queries/settings";
import { D, parseAmount, type Amount } from "../decimal";
import type { Deps } from "../deps";
import { localDay, parseInstant } from "../time";

// An order of the exchange, with the asset that the core resolved.
export type OrderToAdopt = {
  accountId: string;
  assetId: string;
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  executedAt: string; // UTC ISO
  externalId: string;
};

// Gives the id of the adopted operation, or null if no operation is a candidate. The candidate is an
// operation of the user with the origin AGENT, not void, with no external id, with the same account,
// asset, and type, the same quantity as a decimal value, and the same day in the time zone of the
// user (UTC if the user has none), as the duplicate check. With more than one candidate, the one with
// the earliest creation time. The adoption sets the external id, the unit price, the fee, and the
// execution time of the exchange; the origin, the agent id, and the activity id stay. It runs in the
// transaction `tx` of the caller, thus the read of the candidates and the write cannot mix with a
// different write (R31). An order with a value that is not correct is not adopted: the write path
// then gives its issue.
export async function adoptOperation(tx: Db, deps: Deps, userId: string, order: OrderToAdopt): Promise<string | null> {
  const quantity = parseAmount(order.quantity, "positive");
  const unitPrice = parseAmount(order.unitPrice, "nonNegative");
  const fee = parseAmount(order.fee, "nonNegative");
  const executedAt = parseInstant(order.executedAt);
  if (quantity === null || unitPrice === null || fee === null || executedAt === null || order.externalId === "") return null;

  const timeZone = (await getSettingsRow(tx, userId))?.timeZone ?? null;
  const day = localDay(executedAt, timeZone);
  const candidates = await listAdoptionCandidates(tx, userId, order);
  const match = candidates.find(
    (candidate) => D(candidate.quantity).eq(D(quantity)) && localDay(candidate.executedAt, timeZone) === day,
  );
  if (!match) return null;
  const changed = await setExchangeValuesOfOperation(tx, userId, match.id, {
    externalId: order.externalId,
    unitPrice,
    fee,
    executedAt,
  });
  return changed ? match.id : null;
}
