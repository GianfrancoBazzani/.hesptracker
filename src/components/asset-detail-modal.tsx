"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { AssetDetail, Period } from "@/core";
import { AssetPriceChart } from "./asset-price-chart";
import { Button } from "./button";
import { attempt, type ActionResult, type Display } from "./display";
import { EmptyState } from "./empty-state";
import { Ledger } from "./ledger";
import { ChangePill, Num, qtyKind, toNum } from "./num";
import { relTime } from "./rel-time";

export type AssetPreview = {
  assetId: string;
  symbol: string;
  name: string | null;
};

type Tab = "overview" | "activities" | "accounts";

const PERIODS: { value: Period; label: string }[] = [
  { value: "1W", label: "1W" },
  { value: "1M", label: "1M" },
  { value: "YTD", label: "YTD" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "All" },
];

function classLabel(label: string): string {
  if (label === "ETF") return label;
  const words = label.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sourceLabel(source: string): string {
  if (source === "YAHOO") return "Yahoo Finance";
  if (source === "KRAKEN") return "Kraken";
  return "Manual";
}

function formatDate(iso: string | null, display: Display): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(display.locale, {
    timeZone: display.timeZone ?? "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dd className="type-num-lg text-ink">{value}</dd>
      <dt className="type-small text-ink-muted">{label}</dt>
    </div>
  );
}

// Asset detail modal (STYLE.md 11.12): opens when clicking an asset row or donut slice on the
// Allocation page. Shows the price evolution + average unit price step line, overview metrics,
// recent activities, and account breakdown.
export function AssetDetailModal({
  asset,
  onClose,
  onLoad,
  initialDetail = null,
  display,
}: {
  asset: AssetPreview | null;
  onClose: () => void;
  onLoad?: (assetId: string, period: Period) => Promise<ActionResult<AssetDetail>>;
  initialDetail?: AssetDetail | null;
  display: Display;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [period, setPeriod] = useState<Period>("ALL");
  const [tab, setTab] = useState<Tab>("overview");
  const [results, setResults] = useState<Record<string, ActionResult<AssetDetail>>>({});

  const assetId = asset?.assetId ?? null;
  const cacheKey = assetId ? `${assetId}:${period}` : "";
  const entry = cacheKey ? results[cacheKey] : undefined;
  const detail =
    (entry?.ok ? entry.data : undefined) ??
    (initialDetail && asset && initialDetail.position.asset.id === asset.assetId && initialDetail.period === period
      ? initialDetail
      : null);
  const error = entry && !entry.ok ? entry.message : null;
  const loading = Boolean(assetId && onLoad && !detail && !error);

  // Open/close native modal <dialog> and restore focus cleanly on close.
  useEffect(() => {
    if (!assetId) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    closeRef.current?.focus();
    return () => {
      if (el?.open) el.close();
      opener?.focus();
    };
  }, [assetId]);

  // Fetch asset detail for the active asset & period when not cached.
  useEffect(() => {
    if (!assetId || !onLoad || detail || error) return;
    let cancelled = false;
    const key = `${assetId}:${period}`;
    void attempt(() => onLoad(assetId, period)).then((res) => {
      if (cancelled) return;
      setResults((prev) => ({ ...prev, [key]: res }));
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, period, onLoad, detail, error]);

  if (!asset) return null;

  const locale = display.locale;
  const pos = detail?.position ?? null;
  const currency = detail?.currency ?? null;
  const priced = pos !== null && pos.price !== null;
  const headlineValue = pos ? (priced ? pos.marketValue : pos.invested) : null;
  const qty = pos ? qtyKind(pos.asset.assetClass) : "qty";
  const displayName = pos?.asset.name || asset.name || asset.symbol;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto max-h-[90vh] w-[min(740px,100vw-32px)] flex-col overflow-y-auto rounded-xl border border-line-strong bg-raised p-7 text-ink backdrop:bg-scrim open:flex max-sm:p-5"
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="type-title truncate text-ink" title={displayName}>
              {displayName}
            </h2>
            <p className="flex flex-wrap items-center gap-2 text-ink-muted">
              <span className="type-num-strong text-accent-ink">{pos?.asset.symbol ?? asset.symbol}</span>
              {pos && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="type-small">{classLabel(pos.asset.assetClass)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="type-small">{sourceLabel(pos.asset.source)}</span>
                </>
              )}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="type-body inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-100 hover:bg-hover hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <p className="flex items-baseline gap-2.5">
              {loading && !detail ? (
                <span className="type-num-xl text-ink-muted">···</span>
              ) : (
                <>
                  <Num value={toNum(headlineValue)} kind="money" locale={locale} className="type-num-xl text-ink" />
                  {currency && headlineValue !== null && <span className="type-num text-ink-muted">{currency}</span>}
                </>
              )}
            </p>
            {pos && (
              <p className="flex flex-wrap items-center gap-2">
                {priced ? (
                  <>
                    <ChangePill value={toNum(detail?.performancePct)} locale={locale} />
                    <Num value={toNum(pos.unrealized)} kind="money" change locale={locale} className="type-num" />
                    <span className="type-small text-ink-muted">unrealized return</span>
                  </>
                ) : (
                  <span className="type-small text-ink-muted">Invested capital · no current market price</span>
                )}
              </p>
            )}
          </div>

          <div role="group" aria-label="Period" className="inline-flex gap-0.5 rounded-md bg-bg-subtle p-[3px]">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                aria-pressed={period === p.value}
                onClick={() => setPeriod(p.value)}
                className={`type-num h-option inline-flex cursor-pointer items-center rounded-sm px-2.5 transition-colors duration-100 ${
                  period === p.value ? "bg-raised text-ink" : "text-ink-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-md bg-bg-subtle px-4 py-4">
            <p className="type-small text-down">✕ {error}</p>
            <Button
              variant="secondary"
              onClick={() =>
                setResults((prev) => {
                  const next = { ...prev };
                  delete next[cacheKey];
                  return next;
                })
              }
            >
              Retry
            </Button>
          </div>
        ) : loading && !detail ? (
          <div className="flex h-[210px] items-center justify-center rounded-md bg-bg-subtle">
            <span className="type-num text-ink-muted">···</span>
          </div>
        ) : detail ? (
          <>
            <AssetPriceChart
              series={detail.priceSeries}
              currency={currency}
              locale={locale}
              label={`Price evolution of ${detail.position.asset.symbol}`}
            />

            <div className="flex flex-col gap-5">
              <div role="tablist" aria-label="Asset sections" className="flex gap-6 border-b border-line">
                {(
                  [
                    { id: "overview", label: "Overview" },
                    { id: "activities", label: "Activities", count: detail.operationsCount },
                    { id: "accounts", label: "Accounts", count: detail.accounts.length },
                  ] as { id: Tab; label: string; count?: number }[]
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={`type-button -mb-px inline-flex cursor-pointer items-baseline gap-1.5 border-b-2 pb-2.5 transition-colors duration-100 ${
                        active ? "border-accent text-ink" : "border-transparent text-ink-muted hover:text-ink"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.count !== undefined && <span className="type-num-sm text-ink-muted">{item.count}</span>}
                    </button>
                  );
                })}
              </div>

              {tab === "overview" && pos && (
                <div className="flex flex-col gap-5">
                  <dl className="grid grid-cols-2 gap-x-8 gap-y-5 max-sm:grid-cols-1">
                    <Metric
                      label="Unrealized P&L"
                      value={<Num value={toNum(pos.unrealized)} kind="money" change currency={currency ?? undefined} locale={locale} />}
                    />
                    <Metric
                      label="Performance"
                      value={<Num value={toNum(detail.performancePct)} kind="pct" change locale={locale} />}
                    />
                    <Metric
                      label="Average unit price"
                      value={<Num value={toNum(pos.averageCost)} kind="price" currency={currency ?? undefined} locale={locale} />}
                    />
                    <Metric
                      label="Market price"
                      value={
                        <>
                          <Num value={toNum(pos.price)} kind="price" currency={currency ?? undefined} locale={locale} />
                          {pos.priceAt && (
                            <span className="type-num-sm text-ink-muted"> · {relTime(pos.priceAt, display)}</span>
                          )}
                        </>
                      }
                    />
                    <Metric
                      label="Minimum price"
                      value={
                        <Num
                          value={toNum(detail.priceSeries.summary?.minPrice)}
                          kind="price"
                          currency={currency ?? undefined}
                          locale={locale}
                        />
                      }
                    />
                    <Metric
                      label="Maximum price"
                      value={
                        <Num
                          value={toNum(detail.priceSeries.summary?.maxPrice)}
                          kind="price"
                          currency={currency ?? undefined}
                          locale={locale}
                        />
                      }
                    />
                    <Metric label="Quantity" value={<Num value={toNum(pos.quantity)} kind={qty} locale={locale} />} />
                    <Metric
                      label="Invested capital"
                      value={<Num value={toNum(pos.invested)} kind="money" currency={currency ?? undefined} locale={locale} />}
                    />
                    <Metric
                      label="Fees"
                      value={<Num value={toNum(detail.totalFees)} kind="money" currency={currency ?? undefined} locale={locale} />}
                    />
                    <Metric label="First activity" value={formatDate(detail.firstActivityAt, display)} />
                    <Metric
                      label="Realized P&L"
                      value={<Num value={toNum(pos.realized)} kind="money" change currency={currency ?? undefined} locale={locale} />}
                    />
                    <Metric label="Portfolio weight" value={<Num value={toNum(pos.weight)} kind="weight" locale={locale} />} />
                  </dl>
                  {pos.historyIncomplete && (
                    <p className="type-small max-w-[68ch] text-accent-ink">
                      The history of this position is incomplete. Record the missing purchase with your agent.
                    </p>
                  )}
                </div>
              )}

              {tab === "activities" && (
                <div className="flex flex-col gap-3">
                  {detail.recentOperations.length > 0 ? (
                    <Ledger operations={detail.recentOperations} display={display} />
                  ) : (
                    <EmptyState>
                      <p>No operations</p>
                    </EmptyState>
                  )}
                  {detail.hasMoreOperations && (
                    <Link
                      href={`/activity?assetId=${asset.assetId}#ledger`}
                      onClick={onClose}
                      className="type-small self-start text-ink-muted transition-colors duration-100 hover:text-ink"
                    >
                      See all in Activity →
                    </Link>
                  )}
                </div>
              )}

              {tab === "accounts" && (
                <div>
                  {detail.accounts.length === 0 ? (
                    <EmptyState>
                      <p>No account holds this position.</p>
                    </EmptyState>
                  ) : (
                    <table className="-mx-3 w-[calc(100%+24px)] border-separate [border-spacing:0_2px]">
                      <thead>
                        <tr>
                          <th scope="col" className="type-caption px-2 pb-1.5 pl-3 text-left font-normal text-ink-muted">
                            Account
                          </th>
                          <th scope="col" className="type-caption px-2 pb-1.5 text-right font-normal text-ink-muted">
                            Quantity
                          </th>
                          <th scope="col" className="type-caption px-2 pb-1.5 text-right font-normal text-ink-muted">
                            Share
                          </th>
                          <th scope="col" className="type-caption px-2 pr-3 pb-1.5 text-right font-normal text-ink-muted max-sm:hidden">
                            {priced ? "Value" : "Invested"}
                            {currency ? ` ${currency}` : ""}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.accounts.map((acc) => (
                          <tr key={acc.accountId} className="group">
                            <td className="px-2 py-2.5 pl-3 first:rounded-l-md transition-colors duration-100 group-hover:bg-bg-subtle">
                              <Link
                                href={`/allocation?account=${acc.accountId}`}
                                onClick={onClose}
                                className="text-ink transition-colors duration-100 group-hover:text-accent-ink"
                              >
                                {acc.accountName}
                              </Link>
                              {acc.platformName && <div className="type-small text-ink-muted">{acc.platformName}</div>}
                            </td>
                            <td className="type-num px-2 py-2.5 text-right text-ink transition-colors duration-100 group-hover:bg-bg-subtle">
                              <Num value={toNum(acc.quantity)} kind={qty} locale={locale} />
                            </td>
                            <td className="type-num px-2 py-2.5 text-right text-ink-muted transition-colors duration-100 group-hover:bg-bg-subtle">
                              <Num value={toNum(acc.weight)} kind="weight" locale={locale} />
                            </td>
                            <td className="type-num px-2 py-2.5 pr-3 text-right text-ink-muted last:rounded-r-md transition-colors duration-100 group-hover:bg-bg-subtle max-sm:hidden">
                              <Num value={toNum(priced ? acc.marketValue : acc.invested)} kind="money" locale={locale} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <Link
            href={`/positions/${asset.assetId}`}
            onClick={onClose}
            className="type-small text-ink-muted transition-colors duration-100 hover:text-ink"
          >
            Open full position →
          </Link>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}
