"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { AssetDetail, Period } from "@/core";
import { classLabel } from "./asset-class";
import { AssetPriceChart } from "./asset-price-chart";
import { Button } from "./button";
import { attempt, type ActionResult, type Display } from "./display";
import { EmptyState } from "./empty-state";
import { Ledger } from "./ledger";
import { ChangePill, Num, qtyKind, toNum } from "./num";
import { RelTime, relTime } from "./rel-time";
import { Segmented } from "./segmented";
import { StatRow } from "./stat-row";

// What the caller knows about the asset before the detail loads.
export type AssetPreview = { assetId: string; symbol: string; name: string | null };
// The read of the detail of one asset: a page gives the server action to the component that opens the dialog.
export type LoadAsset = (assetId: string, period: Period) => Promise<ActionResult<AssetDetail>>;

const PERIODS: { value: Period; label: string }[] = [
  { value: "1W", label: "1W" }, { value: "1M", label: "1M" }, { value: "YTD", label: "YTD" }, { value: "1Y", label: "1Y" }, { value: "ALL", label: "All" },
];

const TABS = ["Overview", "Operations", "Accounts"] as const;
type Tab = (typeof TABS)[number];

const SOURCES: Record<string, string> = { KRAKEN: "Kraken", YAHOO: "Yahoo Finance", MANUAL: "Manual" };

const head = "type-caption px-2 pb-1.5 font-normal text-ink-muted first:pl-3 last:pr-3";
const cell = "px-2 py-2.5 align-middle transition-colors duration-100 group-hover:bg-bg-subtle first:rounded-l-md first:pl-3 last:rounded-r-md last:pr-3";
const textLink = "type-small text-ink-muted transition-colors duration-100 hover:text-ink";

// Asset dialog (STYLE.md 11.12): one asset, with no change of page. It is the one view of an asset: a
// holding of the Overview page or of the Holdings page, an asset of the Allocation page, and a symbol of
// the command palette open it. It shows the value of the position, the price and the average cost of a
// period, and three tabs. Each number comes from the core (getAssetDetail). The period changes the chart only.
export function AssetDetailModal({ asset, onClose, onLoad, initialDetail = null, display }: {
  asset: AssetPreview | null;                       // null: the dialog is closed
  onClose: () => void;
  onLoad?: LoadAsset;
  initialDetail?: AssetDetail | null;               // a detail that the caller already has
  display: Display;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const pressedBackdrop = useRef(false);
  const [period, setPeriod] = useState<Period>(initialDetail?.period ?? "ALL");
  const [tab, setTab] = useState<Tab>("Overview");
  // The result of each period that was loaded. The parent gives the dialog a key, so each asset starts empty.
  const [results, setResults] = useState<Partial<Record<Period, ActionResult<AssetDetail>>>>(
    () => (initialDetail ? { [initialDetail.period]: { ok: true, data: initialDetail } } : {}),
  );
  // The detail that loaded last. It stays on the screen while a different period loads.
  const [last, setLast] = useState<AssetDetail | null>(initialDetail);

  const assetId = asset?.assetId ?? null;
  const result = results[period];
  const missing = result === undefined;

  // A modal <dialog> keeps the focus inside it. The focus starts on the title, so a screen reader reads the
  // dialog from its start; on close the focus goes back to the element that opened the dialog.
  useEffect(() => {
    if (!assetId) return;
    const opener = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    title.current?.focus();
    return () => {
      element?.close();
      opener?.focus();
    };
  }, [assetId]);

  useEffect(() => {
    if (!assetId || !onLoad || !missing) return;
    let stale = false;
    void attempt(() => onLoad(assetId, period)).then((loaded) => {
      if (stale) return;
      setResults((all) => ({ ...all, [period]: loaded }));
      if (loaded.ok) setLast(loaded.data);
    });
    return () => { stale = true; };
  }, [assetId, period, onLoad, missing]);

  if (!asset) return null;

  const locale = display.locale;
  const detail = (result?.ok ? result.data : null) ?? last;
  const error = result && !result.ok ? result.message : null;
  const retry = () => setResults((all) => ({ ...all, [period]: undefined }));
  const p = detail?.position ?? null;
  const priced = p !== null && p.price !== null;
  const qty = p ? qtyKind(p.asset.assetClass) : "qty";
  const name = p?.asset.name || asset.name || asset.symbol;
  const failure = error && (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="type-small text-down"><span aria-hidden="true">✕</span> {error}</p>
      <Button onClick={retry}>Retry</Button>
    </div>
  );

  // ← and → move between the tabs, and only the active tab is in the tab sequence.
  function onTabKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (TABS.indexOf(tab) + step + TABS.length) % TABS.length;
    setTab(TABS[next]);
    (e.currentTarget.children[next] as HTMLElement).focus();
    e.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // The dialog has no padding of its own, thus only a click on the scrim has the dialog as its target.
      onPointerDown={(e) => { pressedBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && pressedBackdrop.current) onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(740px,100vw-32px)] overflow-y-auto overscroll-contain rounded-xl border border-line-strong bg-raised text-ink backdrop:bg-scrim"
    >
      <div className="flex flex-col gap-6 p-7 max-sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 ref={title} id={`${id}-title`} tabIndex={-1} className="type-title truncate text-ink outline-none" title={name}>{name}</h2>
            <p className="type-small flex flex-wrap items-center gap-2 text-ink-muted">
              <span className="type-num-strong text-ink">{p?.asset.symbol ?? asset.symbol}</span>
              {p && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{classLabel(p.asset.assetClass)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{SOURCES[p.asset.source] ?? p.asset.source}</span>
                </>
              )}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}
            className="-mt-1 -mr-2 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-100 hover:bg-hover hover:text-ink">
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        {!detail || !p ? (failure || <p className="type-num-xl text-ink-muted">···</p>) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-2">
                {/* A position with no price shows its invested amount, and says so. */}
                <p className="flex items-baseline gap-2.5">
                  <Num value={toNum(priced ? p.marketValue : p.invested)} kind="money" locale={locale} className="type-num-xl text-ink" />
                  {detail.currency && <span className="type-num text-ink-muted">{detail.currency}</span>}
                </p>
                <p className="flex flex-wrap items-center gap-2">
                  {priced ? (
                    <>
                      <ChangePill value={toNum(detail.performancePct)} locale={locale} />
                      <Num value={toNum(p.unrealized)} kind="money" change locale={locale} className="type-num" />
                      <span className="text-ink-muted">unrealized</span>
                    </>
                  ) : <span className="text-ink-muted">Invested. This asset has no price.</span>}
                </p>
              </div>
              <Segmented label="Period" numeric value={period} options={PERIODS} onChange={(value) => setPeriod(value as Period)} />
            </div>

            {failure || (
              <div aria-busy={missing || undefined}>
                <AssetPriceChart series={detail.priceSeries} locale={locale} label={`Chart of the price and the average cost of ${p.asset.symbol}`} />
              </div>
            )}

            <div className="flex flex-col gap-5">
              <div role="tablist" aria-label="Details of the asset" onKeyDown={onTabKey} className="flex gap-6 border-b border-line">
                {TABS.map((t) => (
                  <button key={t} type="button" role="tab" id={`${id}-tab-${t}`} aria-selected={tab === t} aria-controls={`${id}-panel`}
                    tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}
                    className={`type-button -mb-px inline-flex cursor-pointer items-baseline gap-1.5 border-b-2 pb-2.5 transition-colors duration-100 ${
                      tab === t ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}>
                    {t}
                    {t === "Operations" && <span className="type-num-sm text-ink-muted">{detail.operationsCount}</span>}
                    {t === "Accounts" && <span className="type-num-sm text-ink-muted">{detail.accounts.length}</span>}
                  </button>
                ))}
              </div>

              <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} className="flex flex-col gap-3">
                {tab === "Overview" && (
                  <>
                    {/* The unrealized P&L is above the chart, thus it is not in this row. */}
                    <StatRow stats={[
                      { label: "Quantity", value: <Num value={toNum(p.quantity)} kind={qty} locale={locale} /> },
                      { label: "Average cost", value: <Num value={toNum(p.averageCost)} kind="price" locale={locale} /> },
                      { label: "Invested", value: <Num value={toNum(p.invested)} kind="money" locale={locale} /> },
                      { label: "Price", value: <><Num value={toNum(p.price)} kind="price" locale={locale} />{p.priceAt && <span className="type-num-sm text-ink-muted"> · {relTime(p.priceAt, display)}</span>}</> },
                      { label: "Realized P&L", value: <Num value={toNum(p.realized)} kind="money" change locale={locale} /> },
                      { label: "Fees", value: <Num value={toNum(detail.totalFees)} kind="money" locale={locale} /> },
                      { label: "Weight", value: <Num value={toNum(p.weight)} kind="weight" locale={locale} /> },
                      { label: "First operation", value: detail.firstOperationAt ? <RelTime at={detail.firstOperationAt} display={display} /> : <span className="text-ink-muted">—</span> },
                    ]} />
                    {p.historyIncomplete && (
                      <p className="max-w-[68ch] pt-2 text-accent-ink">The history of this position is incomplete. Record the missing purchase with your agent.</p>
                    )}
                  </>
                )}

                {tab === "Operations" && (
                  <>
                    {detail.recentOperations.length ? <Ledger operations={detail.recentOperations} display={display} /> : <EmptyState><p>No operations</p></EmptyState>}
                    {detail.hasMoreOperations && <Link href={`/activity?assetId=${asset.assetId}#ledger`} onClick={onClose} className={`${textLink} self-start`}>See all</Link>}
                  </>
                )}

                {tab === "Accounts" && (detail.accounts.length === 0 ? <EmptyState><p>No account holds this position</p></EmptyState> : (
                  <table className="-mx-3 w-[calc(100%+24px)] border-separate [border-spacing:0_2px]">
                    <thead>
                      <tr>
                        <th scope="col" className={`${head} text-left`}>Account</th>
                        <th scope="col" className={`${head} text-right`}>Quantity</th>
                        <th scope="col" className={`${head} text-right`}>Part</th>
                        <th scope="col" className={`${head} text-right max-sm:hidden`}>{priced ? "Value" : "Invested"}{detail.currency ? ` ${detail.currency}` : ""}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.accounts.map((account) => (
                        <tr key={account.accountId} className="group">
                          <td className={cell}>
                            <Link href={`/allocation?account=${account.accountId}`} onClick={onClose} className="text-ink">{account.accountName}</Link>
                            <div className="type-small text-ink-muted">{account.platformName}</div>
                          </td>
                          <td className={`${cell} type-num text-right text-ink`}><Num value={toNum(account.quantity)} kind={qty} locale={locale} /></td>
                          <td className={`${cell} type-num text-right text-ink`}><Num value={toNum(account.weight)} kind="weight" locale={locale} /></td>
                          <td className={`${cell} type-num text-right text-ink-muted max-sm:hidden`}>
                            <Num value={toNum(priced ? account.marketValue : account.invested)} kind="money" locale={locale} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
