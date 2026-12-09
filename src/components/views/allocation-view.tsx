"use client";
import Link from "next/link";
import { useState } from "react";
import type { Allocation, AllocationBasis, AssetDetail, Period } from "@/core";
import { AllocationBlock, type AllocationBlockItem } from "../allocation-block";
import { AssetDetailModal, type AssetPreview } from "../asset-detail-modal";
import { BlockHeading } from "../block-heading";
import type { ActionResult, Display } from "../display";
import { MAX_SLICES, sliceBarClass } from "../donut";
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

// The Allocation page (STYLE.md 13.3, 14.3). Each number comes from the core: the view only shows it.
export function AllocationView({
  allocation: a,
  showAll,
  display,
  onLoadAsset,
}: {
  allocation: Allocation;
  showAll: boolean;
  display: Display;
  onLoadAsset?: (assetId: string, period: Period) => Promise<ActionResult<AssetDetail>>;
}) {
  const [inspected, setInspected] = useState<AssetPreview | null>(null);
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
  // An account with an unknown value (—) has holdings that the tracker cannot value; an empty account has the value 0.
  const unknown = a.scope !== null && a.byAccount.rows.find((r) => r.key === a.scope?.accountId)?.value === null;
  const noRow = u ? "No position of this view has a price." : unknown ? "No position is assigned to this account." : "This account holds no position.";
  const none = <EmptyState><p>{noRow}</p></EmptyState>;

  const classItems: AllocationBlockItem[] = a.byClass.rows.map((row) => ({
    key: row.key,
    label: classLabel(row.label),
    detail: `${row.positions === 1 ? "1 position" : `${row.positions} positions`}: ${row.detail}`,
    weight: row.weight,
    value: row.value,
  }));

  const assetItems: AllocationBlockItem[] = a.byAsset.rows.map((row) => ({
    key: row.key,
    label: row.label,
    detail: row.detail,
    weight: row.weight,
    value: row.value,
    href: `/positions/${row.key}`,
    monoLabel: true,
    inspectable: true,
  }));

  const accountItems: AllocationBlockItem[] = a.byAccount.rows.map((row) => ({
    key: row.key,
    label: row.label,
    detail: row.detail,
    weight: row.weight,
    value: row.value,
    href: row.key === UNASSIGNED ? undefined : href({ account: row.key }),
  }));

  const openAsset = (assetId: string) => {
    const row = a.byAsset.rows.find((r) => r.key === assetId);
    if (!row) return;
    setInspected({ assetId: row.key, symbol: row.label, name: row.detail });
  };

  // Top composition ribbon segments derived strictly from core weights (max 8 slices).
  const ribbonRows = a.byAsset.other ? a.byAsset.rows.slice(0, MAX_SLICES - 1) : a.byAsset.rows.slice(0, MAX_SLICES);
  const ribbonSegments = [
    ...ribbonRows.map((r, i) => ({ key: r.key, weight: r.weight, index: i })),
    ...(a.byAsset.other ? [{ key: "__other__", weight: a.byAsset.other.weight, index: MAX_SLICES - 1 }] : []),
  ].filter((seg) => seg.weight !== null && Number(seg.weight) > 0);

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

        <div className="flex flex-col gap-5 rounded-lg bg-bg-subtle px-6 py-5">
          <StatRow stats={[
            {
              label: market ? "Market value" : "Invested",
              value: (
                <span className="inline-flex items-baseline gap-2">
                  <Num value={toNum(a.total)} kind="money" locale={locale} className="type-num-xl text-ink" />
                  {a.currency && <span className="type-num text-ink-muted">{a.currency}</span>}
                </span>
              ),
            },
            { label: "Positions", value: a.positions },
            ...(a.positions > 0 ? [{ label: "Asset classes", value: a.byClass.rows.length }] : []),
            ...(market && u ? [{ label: "No price", value: u.count }] : []),
          ]} />
          {ribbonSegments.length > 0 && (
            <div aria-hidden="true" className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-line">
              {ribbonSegments.map((seg) => (
                <div
                  key={seg.key}
                  className={`h-full first:rounded-l-full last:rounded-r-full ${sliceBarClass(seg.index)}`}
                  style={{ width: `${Number(seg.weight)}%` }}
                />
              ))}
            </div>
          )}
        </div>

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
            <AllocationBlock
              stacked
              label="Chart of the allocation by asset class"
              column="Class"
              valueColumn={valueColumn}
              items={classItems}
              other={a.byClass.other}
              showAll={showAll}
              locale={locale}
              centerCount={a.byClass.rows.length}
              centerCaption={a.byClass.rows.length === 1 ? "class" : "classes"}
            />
          )}
        </section>

        <section aria-labelledby="by-asset" className="flex-[2_1_520px]">
          <BlockHeading id="by-asset" title="By asset" count={a.byAsset.rows.length} link={more("by-asset", a.byAsset)} />
          {a.positions === 0 ? none : (
            <AllocationBlock
              stacked
              label="Chart of the allocation by asset"
              column="Asset"
              valueColumn={valueColumn}
              items={assetItems}
              other={a.byAsset.other}
              showAll={showAll}
              locale={locale}
              centerCount={a.byAsset.rows.length}
              centerCaption={a.byAsset.rows.length === 1 ? "asset" : "assets"}
              onInspect={openAsset}
            />
          )}
        </section>
      </div>

      <section aria-labelledby="by-account">
        <BlockHeading id="by-account" title="By account" count={a.byAccount.rows.length} link={more("by-account", a.byAccount)} />
        <div className="flex flex-col gap-6">
          <AllocationBlock
            label="Chart of the allocation by account"
            column="Account"
            valueColumn={valueColumn}
            items={accountItems}
            other={a.byAccount.other}
            showAll={showAll}
            locale={locale}
            selectedKey={a.scope?.accountId}
            centerCount={a.byAccount.rows.length}
            centerCaption={a.byAccount.rows.length === 1 ? "account" : "accounts"}
          />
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

      <AssetDetailModal
        key={inspected?.assetId ?? "closed"}
        asset={inspected}
        onClose={() => setInspected(null)}
        onLoad={onLoadAsset}
        display={display}
      />
    </>
  );
}
