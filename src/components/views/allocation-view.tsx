import Link from "next/link";
import type { Allocation, AllocationBasis } from "@/core";
import { AllocationBlock } from "../allocation-block";
import { BlockHeading } from "../block-heading";
import type { Display } from "../display";
import { EmptyState } from "../empty-state";
import { Num, toNum } from "../num";
import { Segmented } from "../segmented";
import { StatRow } from "../stat-row";

const UNASSIGNED = "UNASSIGNED";   // the key of the row of the positions with no account (allocation design 5.1)
const NAMED = 8;                   // a sentence names a maximum of eight symbols

// An asset class in sentence case (STYLE.md 4.3): `REAL_ESTATE` shows as `Real estate`. `ETF` is an
// abbreviation, so it stays in capitals.
function classLabel(label: string): string {
  if (label === "ETF") return label;
  const words = label.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The Allocation page (allocation design, section 6). Each number comes from the core: the view only shows it.
export function AllocationView({ allocation: a, showAll, display }: { allocation: Allocation; showAll: boolean; display: Display }) {
  const locale = display.locale;
  // Each link keeps the basis, the account, and the full lists of the page, and changes one of them.
  function href(change: { basis?: AllocationBasis; account?: string | null; all?: boolean } = {}, hash = "") {
    const account = change.account === undefined ? a.scope?.accountId : change.account;
    const query = new URLSearchParams({ basis: change.basis ?? a.basis });
    if (account) query.set("account", account);
    if (change.all ?? showAll) query.set("all", "1");
    return `/allocation?${query}${hash}`;
  }
  const title = <h1 id="allocation-title" className="type-title text-ink">Allocation</h1>;

  // No holding in the portfolio: with all the accounts, each holding has a value or is in `unpriced`.
  if (a.scope === null && a.positions === 0 && a.unpriced === null) {
    return (
      <section aria-labelledby="allocation-title" className="flex flex-col gap-6">
        {title}
        <EmptyState>
          <p>No positions yet</p>
          <Link href="/settings#connect" className="text-ink">Connect an agent</Link>
        </EmptyState>
      </section>
    );
  }

  const market = a.basis === "MARKET";
  const u = a.unpriced;
  const names = u && u.count <= NAMED ? `: ${u.symbols.join(", ")}` : "";
  const more = (id: string, group: Allocation["byClass"]) =>
    group.other && !showAll ? { href: href({ all: true }, `#${id}`), label: "See all" } : undefined;
  // The header of the value column says what the amount is: a market value, or an invested amount.
  const valueColumn = `${market ? "Value" : "Invested"}${a.currency ? ` ${a.currency}` : ""}`;
  const block = { showAll, valueColumn, locale };
  // An account with an unknown value (—) has holdings that the tracker cannot value; an empty account has the value 0.
  const unknown = a.scope !== null && a.byAccount.rows.find((r) => r.key === a.scope?.accountId)?.value === null;
  const noRow = u ? "No position of this view has a price." : unknown ? "No position is assigned to this account." : "This account holds no position.";
  const none = <EmptyState><p>{noRow}</p></EmptyState>;
  return (
    <>
      <section aria-labelledby="allocation-title" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex flex-col gap-1">
            {title}
            {a.scope ? (
              <p className="flex flex-wrap items-baseline gap-2 text-ink-muted">
                <span className="text-ink">{a.scope.accountName}</span>
                <span aria-hidden="true">·</span>
                <span>{a.scope.platformName}</span>
                <span aria-hidden="true">·</span>
                <Link href={href({ account: null })} className="transition-colors duration-100 hover:text-ink">See all accounts</Link>
              </p>
            ) : <p className="text-ink-muted">All accounts</p>}
          </div>
          <Segmented label="Basis" value={a.basis} options={[
            { value: "MARKET", label: "Market value", href: href({ basis: "MARKET" }) },
            { value: "INVESTED", label: "Invested", href: href({ basis: "INVESTED" }) },
          ]} />
        </div>
        <StatRow stats={[
          { label: market ? "Market value" : "Invested", value: (
            <><Num value={toNum(a.total)} kind="money" locale={locale} />{a.currency && <span className="type-num text-ink-muted"> {a.currency}</span>}</>
          ) },
          { label: "Positions", value: a.positions },
          ...(market && u ? [{ label: "No price", value: u.count }] : []),
        ]} />
        {(!market || u || a.stale) && (
          <p className="max-w-[68ch] text-ink-muted">
            {!market && "This view shows the invested amount of each position, not its market value. "}
            {!market && a.scope && "This account shows its part, by quantity, of the invested amount of each asset. It is not the amount that you paid in this account. "}
            {u && !market && `${u.count === 1 ? "1 position has" : `${u.count} positions have`} no price${names}. `}
            {u && market && (
              <>
                {u.count === 1 ? "1 position has no price and is" : `${u.count} positions have no price and are`} not in this view{names}{" "}
                (<Num value={toNum(u.invested)} kind="money" locale={locale} className="type-num" />{a.currency ? ` ${a.currency}` : ""} invested).{" "}
                <Link href={href({ basis: "INVESTED" })} className="text-ink">See the allocation by invested amount</Link>{" "}
              </>
            )}
            {a.stale && "Some prices of this view are not current."}
          </p>
        )}
      </section>
      <div className="flex flex-wrap gap-14">
        <section aria-labelledby="by-class" className="flex-[1_1_300px]">
          <BlockHeading id="by-class" title="By asset class" count={a.byClass.rows.length} link={more("by-class", a.byClass)} />
          {a.positions === 0 ? none : (
            <AllocationBlock {...block} stacked label="Chart of the allocation by asset class" column="Class" group={a.byClass}
              first={(row) => <span className="text-ink">{classLabel(row.label)}</span>}
              second={(row) => `${row.positions === 1 ? "1 position" : `${row.positions} positions`}: ${row.detail}`} />
          )}
        </section>
        <section aria-labelledby="by-asset" className="flex-[2_1_520px]">
          <BlockHeading id="by-asset" title="By asset" count={a.byAsset.rows.length} link={more("by-asset", a.byAsset)} />
          {a.positions === 0 ? none : (
            <AllocationBlock {...block} stacked label="Chart of the allocation by asset" column="Asset" group={a.byAsset}
              first={(row) => <Link href={`/positions/${row.key}`} className="type-num-strong text-ink">{row.label}</Link>}
              second={(row) => row.detail} />
          )}
        </section>
      </div>
      <section aria-labelledby="by-account">
        <BlockHeading id="by-account" title="By account" count={a.byAccount.rows.length} link={more("by-account", a.byAccount)} />
        <div className="flex flex-col gap-6">
          <AllocationBlock {...block} label="Chart of the allocation by account" column="Account" group={a.byAccount}
            selectedKey={a.scope?.accountId}
            first={(row) => row.key === UNASSIGNED
              ? <span className="text-ink">{row.label}</span>
              : <Link href={href({ account: row.key })} className="text-ink">{row.label}</Link>}
            second={(row) => row.detail} />
          {!market && !a.scope && (
            <p className="max-w-[68ch] text-ink-muted">
              An account shows its part, by quantity, of the invested amount of each asset. It is not the amount that you paid in that account.
            </p>
          )}
          {a.unassigned.length > 0 && (
            <p className="max-w-[68ch] text-accent-ink">
              The tracker cannot say which account holds {a.unassigned.join(", ")}: an account sold more than it bought. If a sale is in the
              incorrect account, correct it with your agent. If you moved the asset between accounts, this version cannot record that. The
              totals stay correct.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
