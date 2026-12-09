import type { Portfolio } from "@/core";
import type { LoadAsset } from "../asset-detail-modal";
import { BlockHeading } from "../block-heading";
import type { Display } from "../display";
import { EmptyState } from "../empty-state";
import { HoldingsTable } from "../holdings-table";

export function HoldingsView({ portfolio, display, onLoadAsset }: { portfolio: Portfolio; display: Display; onLoadAsset?: LoadAsset }) {
  return (
    <section aria-labelledby="holdings">
      <BlockHeading id="holdings" title="Holdings" count={portfolio.positions.length} />
      {portfolio.positions.length
        ? <HoldingsTable positions={portfolio.positions} currency={portfolio.currency} display={display} onLoadAsset={onLoadAsset} />
        : <EmptyState><p>No positions yet</p></EmptyState>}
    </section>
  );
}
