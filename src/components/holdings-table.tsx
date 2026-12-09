"use client";
import { useState } from "react";
import type { PositionView } from "@/core";
import { AssetDetailModal, type AssetPreview, type LoadAsset } from "./asset-detail-modal";
import type { Display } from "./display";
import { Num, toNum } from "./num";
import { fullTime, relTime } from "./rel-time";

const MARK = "Changed by an agent. Not reviewed yet.";
const cell = "px-2 py-2.5 transition-colors duration-100 group-hover:bg-bg-subtle first:rounded-l-md first:pl-3 last:rounded-r-md last:pr-3";

// Holdings (STYLE.md 13.2). The rows are in the sequence of the core: by market value. A click on a row
// opens the asset dialog (STYLE.md 11.12), as on the Allocation page.
export function HoldingsTable({ positions, max, currency, display, onLoadAsset }: {
  positions: PositionView[]; max?: number; currency: string | null; display: Display; onLoadAsset?: LoadAsset;
}) {
  const [inspected, setInspected] = useState<AssetPreview | null>(null);
  const rows = max === undefined ? positions : positions.slice(0, max);
  const head = "type-caption px-2 pb-1.5 font-normal text-ink-muted first:pl-3 last:pr-3";
  return (
    <>
    <table className="-mx-3 w-[calc(100%+24px)] border-separate [border-spacing:0_2px]">
      <thead>
        <tr>
          <th scope="col" className={`${head} text-left`}>Asset</th>
          <th scope="col" className={`${head} text-right text-ink`}>Value{currency ? ` ${currency}` : ""}</th>
          <th scope="col" className={`${head} text-right max-sm:hidden`}>Weight</th>
          <th scope="col" className={`${head} text-right`}>Today</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.asset.id} data-row="holding" className="group cursor-pointer"
            onClick={() => setInspected({ assetId: p.asset.id, symbol: p.asset.symbol, name: p.asset.name })}>
            <td className={cell}>
              <div className="flex items-center gap-2">
                {/* The button gives the row to the keyboard. Its click goes up to the row, which opens the dialog. */}
                <button type="button" aria-haspopup="dialog" className="type-num-strong cursor-pointer text-ink">{p.asset.symbol}</button>
                {p.unreviewed && <span role="img" aria-label={MARK} title={MARK} className="text-[11px] text-agent">◆</span>}
              </div>
              <div className="type-small max-w-48 truncate text-ink-muted" title={p.asset.name}>{p.asset.name}</div>
            </td>
            <td className={`${cell} type-num text-right`}>
              {p.priceStale && p.priceAt ? (
                <span className="text-ink-muted" title={`Price at ${fullTime(p.priceAt, display)}`}>
                  <Num value={toNum(p.marketValue)} kind="money" locale={display.locale} /> · {relTime(p.priceAt, display)}
                </span>
              ) : (
                <Num value={toNum(p.marketValue)} kind="money" locale={display.locale} className="text-ink" />
              )}
            </td>
            <td className={`${cell} type-num text-right text-ink-muted max-sm:hidden`}>
              <Num value={toNum(p.weight)} kind="weight" locale={display.locale} />
            </td>
            <td className={`${cell} type-num text-right`}>
              <Num value={toNum(p.dayChangePct)} kind="pct" change locale={display.locale} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    <AssetDetailModal key={inspected?.assetId ?? "closed"} asset={inspected} onClose={() => setInspected(null)} onLoad={onLoadAsset} display={display} />
    </>
  );
}
