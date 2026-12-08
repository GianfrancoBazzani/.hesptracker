import type { OperationView, Period, PositionView, ValueSeries } from "@/core";
import { BlockHeading } from "../block-heading";
import type { Display } from "../display";
import { EmptyState } from "../empty-state";
import { Hero } from "../hero";
import { Ledger } from "../ledger";
import { Num, qtyKind, toNum } from "../num";
import { relTime } from "../rel-time";

export function PositionPageView({ position: p, series, period, operations, hasMoreOperations, currency, display }: {
  position: PositionView; series: ValueSeries; period: Period; operations: OperationView[];
  hasMoreOperations: boolean; currency: string | null; display: Display;
}) {
  const locale = display.locale;
  const qty = qtyKind(p.asset.assetClass);
  const manual = p.asset.source === "MANUAL";
  const stats = [
    { label: "Quantity", value: <Num value={toNum(p.quantity)} kind={qty} locale={locale} /> },
    { label: "Average cost", value: <Num value={toNum(p.averageCost)} kind="price" locale={locale} /> },
    { label: "Invested", value: <Num value={toNum(p.invested)} kind="money" locale={locale} /> },
    { label: "Price", value: <><Num value={toNum(p.price)} kind="price" locale={locale} />{p.priceAt && <span className="type-num-sm text-ink-muted"> · {relTime(p.priceAt, display)}</span>}</> },
    { label: "Unrealized P&L", value: <Num value={toNum(p.unrealized)} kind="money" change locale={locale} /> },
    { label: "Realized P&L", value: <Num value={toNum(p.realized)} kind="money" change locale={locale} /> },
    { label: "Weight", value: <Num value={toNum(p.weight)} kind="weight" locale={locale} /> },
  ];
  if (p.byAccount.length > 1) {
    stats.push({ label: "By account", value: <span className="type-num flex flex-wrap gap-x-3">{p.byAccount.map((a) => (
      <span key={a.accountId}><span className="type-body text-ink-muted">{a.accountName}</span> <Num value={toNum(a.quantity)} kind={qty} locale={locale} /></span>
    ))}</span> });
  }
  return (
    <>
      <Hero label={`${p.asset.symbol} · ${p.asset.name}`} value={p.marketValue} currency={currency}
        dayChange={p.dayChange} dayChangePct={p.dayChangePct} period={period} display={display} stats={stats}
        series={manual ? { ...series, points: [], summary: null } : series}
        periodHref={(x) => `/positions/${p.asset.id}?period=${x}`}
        note={p.historyIncomplete ? "The history of this position is incomplete. Record the missing purchase with your agent." : undefined}
        noteTone="accent" />
      <section aria-labelledby="operations" className="flex flex-col gap-2">
        <BlockHeading id="operations" title="Operations"
          link={hasMoreOperations ? { href: `/activity?assetId=${p.asset.id}#ledger`, label: "See all" } : undefined} />
        {operations.length ? <Ledger operations={operations} display={display} /> : <EmptyState><p>No operations</p></EmptyState>}
      </section>
    </>
  );
}
