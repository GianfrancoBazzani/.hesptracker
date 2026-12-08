// stub: plan 1 replaces this file. It holds the contract of plan 1 ("Contract for parts 2 and 3") so that plan 2
// compiles and its view tests run. Each function throws until plan 1 is merged.

export type Amount = string;
export type Period = "1W" | "1M" | "YTD" | "1Y" | "ALL";
export type Actor =
  | { kind: "human"; userId: string }
  | { kind: "agent"; userId: string; agentId: string; callsign: string }
  | { kind: "sync"; userId: string; startedBy: string };
export type AgentActor = Extract<Actor, { kind: "agent" }>;
export type Logger = { info(message: string, fields?: Record<string, unknown>): void; error(message: string, fields?: Record<string, unknown>): void };
export type Db = unknown;
export type PriceProvider = unknown;
export type Deps = { db: Db; prices: PriceProvider; now: () => Date; log: Logger };

export type ErrorCode =
  | "INVALID_FIELD" | "ACCOUNT_NOT_FOUND" | "UNKNOWN_SYMBOL" | "ASSET_DETAILS_REQUIRED" | "CURRENCY_MISMATCH"
  | "SELL_EXCEEDS_HOLDING" | "DATE_IN_FUTURE" | "TOO_MANY_OPERATIONS" | "POSSIBLE_DUPLICATE" | "PRICE_FAR_FROM_MARKET"
  | "NOT_FOUND" | "ALREADY_VOIDED" | "NOT_VOIDED" | "NOT_UNDOABLE" | "NOTHING_TO_UNDO" | "CALLSIGN_INVALID"
  | "CALLSIGN_TAKEN" | "BASE_CURRENCY_LOCKED" | "AGENT_REMOVED" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE"
  | "NOT_ALLOWED" | "INTERNAL" | "CONNECTOR_AUTH" | "CONNECTOR_UNAVAILABLE" | "SYNC_ALREADY_RUNNING"
  | "CONNECTION_EXISTS" | "ACCOUNT_CHOICE_REQUIRED";

export class CoreError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message);
    this.name = "CoreError";
  }
}

export type Settings = { baseCurrency: string | null; baseCurrencyLocked: boolean; timeZone: string | null; locale: string };
export type AccountView = { id: string; name: string; platform: { id: string; name: string; slug: string } };
export type AgentView = { id: string; callsign: string; name: string; lastSeenAt: string; removedAt: string | null };
export type OperationView = {
  id: string; accountId: string; accountName: string;
  asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  type: "BUY" | "SELL"; quantity: Amount; unitPrice: Amount; fee: Amount; amount: Amount; currency: string;
  executedAt: string; origin: "AGENT" | "SYNC" | "MANUAL"; agentCallsign: string | null; activityId: string | null;
  note: string | null; voidedAt: string | null;
};
export type OperationSnapshot = {
  id: string; type: "BUY" | "SELL"; symbol: string; assetClass: string; quantity: Amount;
  unitPrice: Amount; fee: Amount; amount: Amount; currency: string; accountName: string; executedAt: string;
};
export type PositionView = {
  asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  quantity: Amount; averageCost: Amount; invested: Amount;
  price: Amount | null; priceAt: string | null; priceStale: boolean; marketValue: Amount | null; weight: Amount | null;
  dayChange: Amount | null; dayChangePct: Amount | null; unrealized: Amount | null; realized: Amount;
  historyIncomplete: boolean; unreviewed: boolean; byAccount: { accountId: string; accountName: string; quantity: Amount }[];
};
export type Portfolio = {
  currency: string | null; asOf: string; positions: PositionView[];
  totals: { marketValue: Amount; invested: Amount; unrealized: Amount; realized: Amount; dayChange: Amount; dayChangePct: Amount | null; incomplete: boolean };
};
export type ValueSeries = {
  currency: string | null; incomplete: boolean;
  points: { date: string; value: Amount; change: Amount; changePct: Amount | null }[];
  summary: { start: Amount; end: Amount; change: Amount; changePct: Amount | null; high: Amount; low: Amount } | null;
};
export type OperationChange = { activated: string[]; voided: string[]; operations: OperationSnapshot[] };
export type SyncRunData = {
  startedBy: string; connectionId: string; platformName: string; written: number; adopted: number; adoptedIds: string[];
  skipped: { externalId: string; pair: string; reason: string }[]; skippedOtherCurrency: { count: number; pairs: string[] };
  skippedCount: number; error?: { code: string; message: string };
};
export type ActivityPayload =
  | { type: "OPERATIONS_ADDED" | "OPERATION_VOIDED" | "OPERATION_RESTORED"; data: OperationChange }
  | { type: "UNDO"; data: OperationChange & { undoes: string } }
  | { type: "ACCOUNT_CREATED" | "CONNECTION_ADDED" | "CONNECTION_REMOVED"; data: { accountName: string; platformName: string } }
  | { type: "AGENT_ADDED" | "AGENT_REMOVED"; data: { callsign: string; name: string } }
  | { type: "SYNC_RUN"; data: SyncRunData };
export type ActivityType = ActivityPayload["type"];
export type ActivityView = {
  id: string; actor: "HUMAN" | "AGENT" | "SYNC"; agentCallsign: string | null;
  status: "DONE" | "FAILED"; reviewedAt: string | null; createdAt: string;
} & ActivityPayload;
export type ActivityDetail = ActivityView & {
  canUndo: boolean; operations: OperationView[];
  toolCalls: { toolName: string; args: unknown; status: "OK" | "ERROR"; durationMs: number; createdAt: string }[];
};

const notBuilt = (): never => {
  throw new CoreError("INTERNAL", "Plan 1 is not merged.");
};

/* eslint-disable @typescript-eslint/no-unused-vars */
export async function getSettings(deps: Deps, actor: Actor): Promise<Settings> { return notBuilt(); }
export async function updateSettings(deps: Deps, actor: Actor, patch: Partial<{ baseCurrency: string; timeZone: string; locale: string }>): Promise<Settings> { return notBuilt(); }
export async function initTimeZone(deps: Deps, actor: Actor, timeZone: string): Promise<void> { return notBuilt(); }
export async function getClientName(deps: Deps, clientId: string): Promise<string | null> { return notBuilt(); }
export async function listAgents(deps: Deps, actor: Actor, opts?: { includeRemoved?: boolean }): Promise<AgentView[]> { return notBuilt(); }
export async function updateAgent(deps: Deps, actor: Actor, agentId: string, patch: { callsign?: string; name?: string }): Promise<AgentView> { return notBuilt(); }
export async function removeAgent(deps: Deps, actor: Actor, agentId: string): Promise<void> { return notBuilt(); }
export async function listOperations(deps: Deps, actor: Actor, filter: { accountId?: string; assetId?: string; from?: string; to?: string; includeVoided?: boolean; cursor?: string; limit?: number }): Promise<{ operations: OperationView[]; nextCursor: string | null }> { return notBuilt(); }
export async function getPortfolio(deps: Deps, actor: Actor): Promise<Portfolio> { return notBuilt(); }
export async function getPosition(deps: Deps, actor: Actor, assetId: string): Promise<PositionView> { return notBuilt(); }
export async function getValueSeries(deps: Deps, actor: Actor, input: { period: Period; assetId?: string }): Promise<ValueSeries> { return notBuilt(); }
export async function listActivity(deps: Deps, actor: Actor, opts: { filter?: "ALL" | "AGENTS" | "YOU"; limit?: number; cursor?: string }): Promise<{ items: ActivityView[]; nextCursor: string | null }> { return notBuilt(); }
export async function getActivityItem(deps: Deps, actor: Actor, activityId: string): Promise<ActivityDetail> { return notBuilt(); }
export async function markActivityReviewed(deps: Deps, actor: Actor, activityId: string): Promise<void> { return notBuilt(); }
export async function undoActivity(deps: Deps, actor: Actor, activityId: string): Promise<{ activityId: string }> { return notBuilt(); }
