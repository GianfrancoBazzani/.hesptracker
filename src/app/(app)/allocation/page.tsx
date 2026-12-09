import { notFound } from "next/navigation";
import { getAssetDetailAction } from "@/app/actions/position";
import { AllocationView } from "@/components/views/allocation-view";
import { computeAllocation, CoreError, getSettings, listAccounts, type AllocationBasis } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { getRequestPortfolio } from "@/app/(app)/portfolio";

const BASES: AllocationBasis[] = ["MARKET", "INVESTED"];
type Query = { basis?: string | string[]; account?: string | string[]; all?: string | string[] };

export default async function AllocationPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const query = await searchParams;
  // A value that is not one of the two bases gives the rule of the core (allocation design 5.2).
  const basis = BASES.find((b) => b === query.basis);
  const accountId = typeof query.account === "string" ? query.account : undefined;
  const [portfolio, accounts, settings] = await Promise.all([getRequestPortfolio(), listAccounts(deps, actor), getSettings(deps, actor)]);
  // An account of a different user, or an id that does not exist, gives the not-found page.
  const allocation = (() => {
    try {
      return computeAllocation(portfolio, accounts, { basis, accountId });
    } catch (e) {
      if (e instanceof CoreError && e.code === "ACCOUNT_NOT_FOUND") notFound();
      throw e;
    }
  })();
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  return <AllocationView allocation={allocation} showAll={query.all === "1"} display={display} onLoadAsset={getAssetDetailAction} />;
}
