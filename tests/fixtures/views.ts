// Sample data for the tests of the views. It is not real portfolio data.
import type {
  AccountView, ActivityDetail, ActivityView, AgentView, ConnectionView, Settings, OperationSnapshot, OperationView, Portfolio, PositionView, SyncResult, SyncRunData, ValueSeries,
} from "@/core";
import type { ActionResult, Display } from "@/components/display";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export function count(html: string, text: string): number {
  return html.split(text).length - 1;
}

export function renderView(el: ReactElement): { html: string; sections: number; primaries: number } {
  const html = renderToStaticMarkup(el);
  return { html, sections: count(html, "<section"), primaries: count(html, 'data-variant="primary"') };
}

export const noop = () => {};
export const noopAction = async () => ({ ok: true as const, data: undefined });
// A sync action for the views: the result of a run that found no new order.
export const noopSyncAction = async (): Promise<ActionResult<SyncResult>> => ({ ok: true, data: {
  activityId: "act-s0", status: "DONE", written: 0, adopted: 0, skipped: [], skippedOtherCurrency: { count: 0, pairs: [] }, skippedCount: 0, hasMore: false, error: null,
} });

export const NOW = "2026-12-08T14:02:00.000Z";
export const sampleDisplay: Display = { now: NOW, timeZone: "Europe/Madrid", locale: "en-US" };
const minutesAgo = (m: number) => new Date(Date.parse(NOW) - m * 60_000).toISOString();

export function positionOf(symbol: string, partial: Partial<PositionView> = {}): PositionView {
  return {
    asset: { id: `asset-${symbol}`, source: "KRAKEN", symbol, name: `${symbol} sample`, assetClass: "CRYPTO" },
    quantity: "2", averageCost: "100", invested: "200", price: "150", priceAt: minutesAgo(1), priceStale: false,
    marketValue: "300", weight: "10", dayChange: "4", dayChangePct: "1.35", unrealized: "100", realized: "0",
    historyIncomplete: false, unreviewed: false, byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "2" }],
    ...partial,
  };
}

const totals = (marketValue: string, incomplete = false): Portfolio["totals"] => ({
  marketValue, invested: "1000000", unrealized: "284330.12", realized: "1520.5", dayChange: "10712.4", dayChangePct: "0.84", incomplete,
});

export const samplePortfolio: Portfolio = {
  currency: "EUR", asOf: NOW,
  positions: [
    positionOf("BTC", { marketValue: "1000000", weight: "77.86", unreviewed: true }),
    positionOf("ETH", { marketValue: "284330.12", weight: "22.14", dayChangePct: "-0.42" }),
  ],
  totals: totals("1284330.12"),
};

export function samplePortfolioOf(n: number): Portfolio {
  return { ...samplePortfolio, positions: Array.from({ length: n }, (_, i) => positionOf(`S${i + 1}`)) };
}

export const samplePortfolioNoPrice: Portfolio = {
  currency: "EUR", asOf: NOW,
  positions: [
    positionOf("BTC", { priceAt: minutesAgo(4), priceStale: true, unreviewed: true }),
    positionOf("HOUSE", {
      asset: { id: "asset-HOUSE", source: "MANUAL", symbol: "HOUSE", name: "A sample manual asset", assetClass: "OTHER" },
      price: null, priceAt: null, marketValue: null, weight: null, dayChange: null, dayChangePct: null, unrealized: null,
    }),
  ],
  totals: totals("300", true),
};

export const emptyPortfolio: Portfolio = {
  currency: null, asOf: NOW, positions: [],
  totals: { marketValue: "0", invested: "0", unrealized: "0", realized: "0", dayChange: "0", dayChangePct: null, incomplete: false },
};

export const sampleSeries: ValueSeries = {
  currency: "EUR", incomplete: false,
  points: [
    { date: "2026-11-08", value: "1200000", change: "0", changePct: "0" },
    { date: "2026-11-20", value: "1250000", change: "50000", changePct: "4.17" },
    { date: "2026-12-01", value: "1180000", change: "-20000", changePct: "-1.67" },
    { date: "2026-12-08", value: "1284330.12", change: "84330.12", changePct: "7.03" },
  ],
  summary: { start: "1200000", end: "1284330.12", change: "84330.12", changePct: "7.03", high: "1284330.12", low: "1180000" },
};

export const emptySeries: ValueSeries = { currency: null, incomplete: false, points: [], summary: null };

const snapshot = (partial: Partial<OperationSnapshot> = {}): OperationSnapshot => ({
  id: "op-1", type: "BUY", symbol: "BTC", assetClass: "CRYPTO", quantity: "0.5", unitPrice: "40000", fee: "0",
  amount: "20000", currency: "EUR", accountName: "Main", executedAt: minutesAgo(30), ...partial,
});
const change = (ops: OperationSnapshot[]) => ({ activated: ops.map((o) => o.id), voided: [], operations: ops });
const base = (id: string, m: number) => ({ id, status: "DONE" as const, reviewedAt: null, createdAt: minutesAgo(m) });

// One item of each type of plan 1, the most recent first.
export const sampleActivity: ActivityView[] = [
  { ...base("act-1", 2), actor: "AGENT", agentCallsign: "CLA", type: "OPERATIONS_ADDED", data: change([snapshot()]) },
  { ...base("act-2", 10), actor: "HUMAN", agentCallsign: null, type: "ACCOUNT_CREATED", data: { accountName: "Main", platformName: "Kraken" } },
  { ...base("act-3", 60), actor: "AGENT", agentCallsign: "CLA", type: "OPERATION_VOIDED", data: { activated: [], voided: ["op-2"], operations: [snapshot({ id: "op-2", type: "SELL" })] } },
  { ...base("act-4", 120), actor: "HUMAN", agentCallsign: null, type: "UNDO", data: { ...change([snapshot({ id: "op-3" })]), undoes: "act-9" } },
  { ...base("act-5", 200), actor: "HUMAN", agentCallsign: null, type: "OPERATION_RESTORED", data: change([snapshot({ id: "op-4" })]) },
  { ...base("act-6", 3000), actor: "AGENT", agentCallsign: "CLA", type: "AGENT_ADDED", data: { callsign: "CLA", name: "Claude" } },
  { ...base("act-7", 20000), actor: "HUMAN", agentCallsign: null, status: "FAILED", type: "AGENT_REMOVED", data: { callsign: "OLD", name: "Old" } },
];

const operation = (partial: Partial<OperationView>): OperationView => ({
  id: "op-1", accountId: "acc-1", accountName: "Main",
  asset: { id: "asset-BTC", source: "KRAKEN", symbol: "BTC", name: "Bitcoin", assetClass: "CRYPTO" },
  type: "BUY", quantity: "0.5", unitPrice: "40000", fee: "0", amount: "20000", currency: "EUR",
  executedAt: minutesAgo(30), origin: "AGENT", agentCallsign: "CLA", activityId: "act-1", note: null, voidedAt: null,
  ...partial,
});

// One operation of each origin.
export const sampleOperations: OperationView[] = [
  operation({}),
  operation({ id: "op-2", type: "SELL", quantity: "0.1", amount: "4100", origin: "SYNC", agentCallsign: null, voidedAt: minutesAgo(5) }),
  operation({ id: "op-3", quantity: "1.25", amount: "3000", origin: "MANUAL", agentCallsign: null, activityId: null,
    asset: { id: "asset-ETH", source: "KRAKEN", symbol: "ETH", name: "Ethereum", assetClass: "CRYPTO" } }),
];

export const sampleDetail: ActivityDetail = {
  ...(sampleActivity[0] as ActivityDetail), canUndo: true, operations: [sampleOperations[0]],
  toolCalls: [{ toolName: "add_operations", args: { requestId: "r-1", operations: [{ symbol: "BTC", quantity: "0.5" }] }, status: "OK", durationMs: 12, createdAt: minutesAgo(2) }],
};

export function sampleDetailOf(n: number): ActivityDetail {
  return { ...sampleDetail, operations: Array.from({ length: n }, (_, i) => operation({ id: `op-${i + 1}`, quantity: `${i + 1}` })) };
}

export const sampleAgents: AgentView[] = [
  { id: "agent-1", callsign: "CLA", name: "Claude", lastSeenAt: minutesAgo(2), removedAt: null },
  { id: "agent-2", callsign: "CUR", name: "Cursor <i>x</i>", lastSeenAt: minutesAgo(4000), removedAt: null },
];

export const samplePosition: PositionView = positionOf("BTC", {
  quantity: "1.5", byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "1" }, { accountId: "acc-2", accountName: "Kraken", quantity: "0.5" }],
});

export const sampleManualPosition: PositionView = samplePortfolioNoPrice.positions[1];

export const sampleSettings: Settings = { baseCurrency: "EUR", baseCurrencyLocked: false, timeZone: "Europe/Madrid", locale: "en-US" };

// Plan 3: sample exchange connections and sync items. Sample data, not real portfolio data.
export const sampleKrakenAccounts: AccountView[] = [
  { id: "acc-k1", name: "Kraken", platform: { id: "plat-kraken", name: "Kraken", slug: "kraken" } },
  { id: "acc-k2", name: "Kraken savings", platform: { id: "plat-kraken", name: "Kraken", slug: "kraken" } },
];

// One idle connection, one with a run in progress, and one whose last run failed.
export const sampleConnections: ConnectionView[] = [
  { id: "conn-1", accountId: "acc-k1", accountName: "Kraken", platformName: "Kraken", lastSyncAt: minutesAgo(90), lastError: null, syncing: false },
  { id: "conn-2", accountId: "acc-k2", accountName: "Kraken savings", platformName: "Kraken", lastSyncAt: minutesAgo(3000), lastError: null, syncing: true },
  { id: "conn-3", accountId: "acc-k3", accountName: "Kraken old", platformName: "Kraken", lastSyncAt: null,
    lastError: "CONNECTOR_UNAVAILABLE: Kraken did not answer. Try again later.", syncing: false },
];

const syncData = (partial: Partial<SyncRunData> = {}): SyncRunData => ({
  startedBy: "schedule", connectionId: "conn-1", platformName: "Kraken", written: 3, adopted: 1, adoptedIds: ["op-9"],
  skipped: [{ externalId: "K-1", pair: "BTC/EUR", reason: "fcib" }], skippedOtherCurrency: { count: 1, pairs: ["ETH/USD"] }, skippedCount: 2,
  ...partial,
});
const syncItem = (id: string, m: number, status: "DONE" | "FAILED", data: SyncRunData): ActivityView =>
  ({ ...base(id, m), actor: "SYNC", agentCallsign: null, status, type: "SYNC_RUN", data });

export const sampleSyncItem: ActivityView = syncItem("act-s1", 5, "DONE", syncData());

export const sampleFailedSyncItem: ActivityView = syncItem("act-s2", 15, "FAILED", syncData({
  written: 0, adopted: 0, adoptedIds: [], skipped: [], skippedOtherCurrency: { count: 0, pairs: [] }, skippedCount: 0,
  error: { code: "CONNECTOR_UNAVAILABLE", message: "Kraken did not answer. Try again later." },
}));

// A run with 10 skipped orders: 8 that the tracker cannot record, and 2 pairs in a different currency.
export const sampleSyncDetail: ActivityDetail = {
  ...syncItem("act-s3", 20, "DONE", syncData({
    startedBy: "human", written: 2, adopted: 0, adoptedIds: [],
    skipped: Array.from({ length: 8 }, (_, i) => ({ externalId: `K-${i + 1}`, pair: `S${i + 1}/EUR`, reason: i % 2 ? "UNKNOWN_SYMBOL" : "fcib" })),
    skippedOtherCurrency: { count: 2, pairs: ["ETH/USD", "SOL/USD"] }, skippedCount: 10,
  })),
  canUndo: false, toolCalls: [],
  operations: [
    operation({ id: "op-s1", origin: "SYNC", agentCallsign: null, activityId: "act-s3" }),
    operation({ id: "op-s2", type: "SELL", quantity: "0.1", amount: "4000", origin: "SYNC", agentCallsign: null, activityId: "act-s3" }),
  ],
};

// The Allocation page: three accounts with holdings and one empty account. Sample data, not real portfolio data.
const platform = (name: string) => ({ id: `plat-${name}`, name, slug: name.toLowerCase() });
export const sampleAllocationAccounts: AccountView[] = [
  { id: "acc-1", name: "Main", platform: platform("Kraken") },
  { id: "acc-2", name: "Broker <b>x</b>", platform: platform("Broker one") },
  { id: "acc-3", name: "Vault", platform: platform("Swissquote") },
  { id: "acc-4", name: "Empty", platform: platform("Swissquote") },
];

// BTC is in Main, ETH is half in Main and half in the broker account, and GOLD (no price) is in Vault.
// Each position has 2 units, the invested amount 200, and, with a price, the market value 300.
export const sampleAllocationPortfolio: Portfolio = {
  currency: "EUR", asOf: NOW,
  positions: [
    positionOf("BTC"),
    positionOf("ETH", { byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "1" }, { accountId: "acc-2", accountName: "Broker <b>x</b>", quantity: "1" }] }),
    positionOf("GOLD", {
      asset: { id: "asset-GOLD", source: "MANUAL", symbol: "GOLD", name: "Gold <i>fund</i>", assetClass: "ETF" },
      price: null, priceAt: null, marketValue: null, weight: null, dayChange: null, dayChangePct: null, unrealized: null,
      byAccount: [{ accountId: "acc-3", accountName: "Vault", quantity: "2" }],
    }),
  ],
  totals: totals("600", true),
};
