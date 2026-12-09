import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { AssetDetail } from "@/core";
import { AssetDetailModal } from "@/components/asset-detail-modal";
import { AssetPriceChart } from "@/components/asset-price-chart";
import { sampleDisplay, sampleManualPosition, sampleOperations, samplePosition } from "../fixtures/views";

const sampleAssetDetail: AssetDetail = {
  position: {
    ...samplePosition,
    asset: { id: "asset-GLD", source: "YAHOO", symbol: "GLD", name: "SPDR Gold <b>Shares</b>", assetClass: "ETF" },
    quantity: "116",
    averageCost: "288.63",
    invested: "33481.08",
    price: "335.26",
    marketValue: "38890.16",
    unrealized: "5409.08",
    realized: "0",
    weight: "22.6",
  },
  currency: "USD",
  period: "ALL",
  performancePct: "16.16",
  totalFees: "30.24",
  firstActivityAt: "2025-03-06T10:00:00.000Z",
  operationsCount: 8,
  priceSeries: {
    currency: "USD",
    incomplete: false,
    points: [
      { date: "2026-01-01", price: "271.13", averageUnitPrice: "285.00" },
      { date: "2026-06-01", price: "436.74", averageUnitPrice: "285.00" },
      { date: "2026-12-08", price: "335.26", averageUnitPrice: "288.63" },
    ],
    summary: {
      startPrice: "271.13",
      endPrice: "335.26",
      change: "64.13",
      changePct: "23.65",
      minPrice: "271.13",
      maxPrice: "436.74",
    },
  },
  accounts: [
    { accountId: "acc-1", accountName: "Main", platformName: "Swissquote", quantity: "116", invested: "33481.08", marketValue: "38890.16", weight: "100" },
  ],
  recentOperations: sampleOperations,
  hasMoreOperations: true,
};

test("AssetPriceChart renders the warm gold market price curve and dashed average unit price step line", () => {
  const html = renderToStaticMarkup(
    <AssetPriceChart series={sampleAssetDetail.priceSeries} currency="USD" locale="en-US" label="Price evolution of GLD" />,
  );
  expect(html).toContain('role="img"');
  expect(html).toContain('aria-label="Price evolution of GLD"');
  expect(html).toContain("stroke-slice-1");
  expect(html).toContain("fill-slice-1/12");
  expect(html).toContain('stroke-dasharray="5 3"');
  expect(html).toContain("Market price");
  expect(html).toContain("Average unit price");
  expect(html).toContain("271.13");
  expect(html).toContain("436.74");
  expect(html).toContain("288.63");
});

test("AssetPriceChart shows a calm empty state when market price history is absent", () => {
  const html = renderToStaticMarkup(
    <AssetPriceChart
      series={{ currency: "EUR", incomplete: true, points: [{ date: "2026-12-08", price: null, averageUnitPrice: "100" }], summary: null }}
      currency="EUR"
      locale="en-US"
      label="Price evolution of HOUSE"
    />,
  );
  expect(html).toContain("No market price history for this period.");
  expect(html).not.toContain("<svg");
});

test("AssetDetailModal displays asset evolution, average unit price, overview metrics, tabs, and escapes names", () => {
  const html = renderToStaticMarkup(
    <AssetDetailModal
      asset={{ assetId: "asset-GLD", symbol: "GLD", name: "SPDR Gold <b>Shares</b>" }}
      onClose={() => {}}
      initialDetail={sampleAssetDetail}
      display={sampleDisplay}
    />,
  );
  expect(html).toContain("SPDR Gold &lt;b&gt;Shares&lt;/b&gt;");
  expect(html).not.toContain("<b>Shares</b>");
  expect(html).toContain("38,890.16");
  expect(html).toContain("+16.16%");
  expect(html).toContain("288.63");
  expect(html).toContain("335.26");
  expect(html).toContain("271.13");
  expect(html).toContain("436.74");
  expect(html).toContain("30.24");
  expect(html).toContain("Average unit price");
  expect(html).toContain("Overview");
  expect(html).toContain("Activities");
  expect(html).toContain("Accounts");
  expect(html).toContain('href="/positions/asset-GLD"');
});

test("AssetDetailModal renders cleanly for a MANUAL asset with no market price", () => {
  const manualDetail: AssetDetail = {
    ...sampleAssetDetail,
    position: sampleManualPosition,
    performancePct: null,
    priceSeries: { currency: "EUR", incomplete: true, points: [], summary: null },
  };
  const html = renderToStaticMarkup(
    <AssetDetailModal
      asset={{ assetId: sampleManualPosition.asset.id, symbol: sampleManualPosition.asset.symbol, name: sampleManualPosition.asset.name }}
      onClose={() => {}}
      initialDetail={manualDetail}
      display={sampleDisplay}
    />,
  );
  expect(html).toContain("Invested capital · no current market price");
  expect(html).toContain("No market price history for this period.");
});
