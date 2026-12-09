import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { AssetDetail } from "@/core";
import { AssetDetailModal } from "@/components/asset-detail-modal";
import { AssetPriceChart } from "@/components/asset-price-chart";
import { count, sampleDisplay, sampleManualPosition, sampleOperations, samplePosition } from "../fixtures/views";

// Sample data, not real portfolio data.
const sampleAssetDetail: AssetDetail = {
  position: {
    ...samplePosition,
    asset: { id: "asset-GLD", source: "YAHOO", symbol: "GLD", name: "SPDR Gold <b>Shares</b>", assetClass: "ETF" },
    quantity: "116", averageCost: "288.63", invested: "33481.08", price: "335.26", marketValue: "38890.16",
    unrealized: "5409.08", realized: "0", weight: "22.6",
  },
  currency: "USD",
  period: "ALL",
  performancePct: "16.16",
  totalFees: "30.24",
  firstOperationAt: "2025-03-06T10:00:00.000Z",
  operationsCount: 8,
  priceSeries: {
    currency: "USD",
    incomplete: false,
    points: [
      { date: "2026-01-01", price: "271.13", averageCost: "285.00" },
      { date: "2026-06-01", price: "436.74", averageCost: "285.00" },
      { date: "2026-12-08", price: "335.26", averageCost: "288.63" },
    ],
    summary: { startPrice: "271.13", endPrice: "335.26", change: "64.13", changePct: "23.65", minPrice: "271.13", maxPrice: "436.74" },
  },
  accounts: [
    { accountId: "acc-1", accountName: "Main", platformName: "Swissquote", quantity: "116", invested: "33481.08", marketValue: "38890.16", weight: "100" },
  ],
  recentOperations: sampleOperations,
  hasMoreOperations: true,
};

const preview = { assetId: "asset-GLD", symbol: "GLD", name: "SPDR Gold <b>Shares</b>" };

test("the price chart draws the price and the steps of the average cost, and gives each value as text", () => {
  const html = renderToStaticMarkup(<AssetPriceChart series={sampleAssetDetail.priceSeries} locale="en-US" label="Chart of the price of GLD" />);
  expect(html).toContain('role="img"'); expect(html).toContain('aria-label="Chart of the price of GLD"');
  expect(html).toContain("stroke-slice-1"); expect(html).toContain("fill-slice-1/12");
  expect(html).toContain('stroke-dasharray="5 3"');                    // the line of the average cost
  expect(html).toMatch(/d="M0,[\d.]+ H500 V[\d.]+ H1000 V[\d.]+"/);    // a line of steps: it changes only on the day of an operation
  // With no point under the pointer, the key shows the last point, and the line of text the low, the high, and the change.
  for (const text of ["Price", "Average cost", "335.26", "288.63", "Low", "271.13", "High", "436.74", "Change", "+23.65%"]) expect(html).toContain(text);
  // The base currency shows one time, in the dialog: a value in it has no code (STYLE.md 5.3).
  expect(html).not.toContain("USD");
});

test("the price chart with no price says so, and draws nothing", () => {
  const html = renderToStaticMarkup(
    <AssetPriceChart series={{ currency: "EUR", incomplete: true, points: [{ date: "2026-12-08", price: null, averageCost: "100" }], summary: null }}
      locale="en-US" label="Chart of the price of HOUSE" />,
  );
  expect(html).toContain("No price history for this period"); expect(html).not.toContain("<svg");
});

test("the asset dialog: the value, the chart, eight figures, no link to a position page, and a name as plain text", () => {
  const html = renderToStaticMarkup(<AssetDetailModal asset={preview} onClose={() => {}} initialDetail={sampleAssetDetail} display={sampleDisplay} />);
  expect(html).toContain("SPDR Gold &lt;b&gt;Shares&lt;/b&gt;"); expect(html).not.toContain("<b>Shares</b>");
  expect(html).toContain("38,890.16"); expect(count(html, "USD")).toBe(1);
  expect(html).toContain("+16.16%"); expect(html).toContain("+5,409.08");
  // One block shows a maximum of eight figures, and no figure repeats the line above the chart.
  expect(count(html, "<dt")).toBe(8);
  for (const label of ["Quantity", "Average cost", "Invested", "Price", "Realized P&amp;L", "Fees", "Weight", "First operation"]) expect(html).toContain(`>${label}</dt>`);
  expect(html).toContain("30.24"); expect(html).toContain("Mar 6, 2025");
  // The three tabs. Only the active tab is in the tab sequence, and the panel names its tab.
  expect(count(html, 'role="tab"')).toBe(3); expect(html).toMatch(/aria-selected="true"[^>]*tabindex="0"/); expect(count(html.match(/aria-selected="false"[^>]*tabindex="-1"/g)?.join("") ?? "", "aria-selected")).toBe(2);
  for (const tab of ["Overview", "Operations", "Accounts"]) expect(html).toContain(`>${tab}`);
  expect(html).toContain('role="tabpanel"');
  // The dialog is the one view of an asset: no link goes to a position page.
  expect(html).not.toContain("/positions/"); expect(html).not.toContain("position page");
  // One control closes the dialog, and amber is not decoration (STYLE.md 3.5).
  expect(count(html, 'aria-label="Close"')).toBe(1); expect(html).not.toContain("accent");
});

test("the asset dialog of an asset with no price shows the invested amount, and says so", () => {
  const manualDetail: AssetDetail = {
    ...sampleAssetDetail, position: sampleManualPosition, performancePct: null,
    priceSeries: { currency: "EUR", incomplete: true, points: [], summary: null },
  };
  const { asset } = sampleManualPosition;
  const html = renderToStaticMarkup(
    <AssetDetailModal asset={{ assetId: asset.id, symbol: asset.symbol, name: asset.name }} onClose={() => {}} initialDetail={manualDetail} display={sampleDisplay} />,
  );
  expect(html).toContain("Invested. This asset has no price."); expect(html).toContain("No price history for this period");
  expect(html).not.toContain("unrealized");
});

test("the asset dialog with no detail shows the loading mark and no number", () => {
  const html = renderToStaticMarkup(<AssetDetailModal asset={preview} onClose={() => {}} onLoad={async () => ({ ok: true, data: sampleAssetDetail })} display={sampleDisplay} />);
  expect(html).toContain("···"); expect(html).toContain(">GLD<"); expect(html).not.toContain('role="tab"');
  expect(renderToStaticMarkup(<AssetDetailModal asset={null} onClose={() => {}} display={sampleDisplay} />)).toBe("");
});
