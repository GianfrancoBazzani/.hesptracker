import Link from "next/link";
import type { ActivityView, Period, Portfolio, ValueSeries } from "@/core";
import { ActivityList } from "../activity-list";
import type { LoadAsset } from "../asset-detail-modal";
import { BlockHeading } from "../block-heading";
import type { Display } from "../display";
import { EmptyState } from "../empty-state";
import { Hero } from "../hero";
import { HoldingsTable } from "../holdings-table";
import { Num, toNum } from "../num";

export function OverviewView({ portfolio, series, period, activity, display, onLoadAsset }: {
  portfolio: Portfolio; series: ValueSeries; period: Period; activity: ActivityView[]; display: Display;
  onLoadAsset?: LoadAsset;   // the server action that reads the detail of one asset, for the asset dialog
}) {
  const t = portfolio.totals;
  const empty = portfolio.positions.length === 0;
  const money = (v: string) => <Num value={toNum(v)} kind="money" locale={display.locale} />;
  return (
    <>
      <Hero label="Net asset value" value={empty ? null : t.marketValue} currency={portfolio.currency}
        dayChange={empty ? null : t.dayChange} dayChangePct={t.dayChangePct} series={series} period={period}
        periodBase="/" display={display}
        note={t.incomplete ? "Some positions have no price. The total is incomplete." : undefined}
        stats={[
          { label: "Invested", value: money(t.invested) },
          { label: "Unrealized P&L", value: <Num value={toNum(t.unrealized)} kind="money" change locale={display.locale} /> },
          { label: "Realized P&L", value: <Num value={toNum(t.realized)} kind="money" change locale={display.locale} /> },
        ]} />
      <div className="flex flex-wrap gap-14">
        <section aria-labelledby="holdings" className="flex-[2_1_520px]">
          <BlockHeading id="holdings" title="Holdings" count={portfolio.positions.length} link={{ href: "/holdings", label: "See all" }} />
          {empty ? (
            <EmptyState>
              <p>No positions yet</p>
              <Link href="/settings#connect" className="text-ink">Connect an agent</Link>
            </EmptyState>
          ) : (
            <HoldingsTable positions={portfolio.positions} max={8} currency={portfolio.currency} display={display} onLoadAsset={onLoadAsset} />
          )}
        </section>
        <section aria-labelledby="activity" className="flex-[1_1_300px]">
          <BlockHeading id="activity" title="Activity" link={{ href: "/activity", label: "See all" }} />
          {activity.length ? <ActivityList items={activity.slice(0, 5)} display={display} /> : <EmptyState><p>No activity yet</p></EmptyState>}
        </section>
      </div>
    </>
  );
}
