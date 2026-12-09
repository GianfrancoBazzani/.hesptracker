// The public names of the core (plan 1, "Contract for parts 2 and 3"), for the pages, the MCP layer, and
// plans 2 and 3. Another layer can also import a submodule of the core directly.
export type { Actor, AgentActor } from "./actor";
export { roundAmount, type Amount } from "./decimal";
export type { Deps, Logger, LogFields } from "./deps";
export { CoreError, type ErrorCode } from "./errors";
export {
  addActivity,
  getActivityItem,
  listActivity,
  markActivityReviewed,
  type ActivityDetail,
  type ActivityFilter,
  type ActivityPayload,
  type ActivityType,
  type ActivityView,
  type OperationChange,
  type OperationSnapshot,
  type SyncRunData,
} from "./activity";
export type { OperationView } from "./operations/read";
export { recordToolCall } from "./trace";
export { getSettings, initTimeZone, updateSettings, type Settings } from "./settings";
export { createAccount, createAccountInTx, listAccounts, type AccountView } from "./accounts";
export { ASSET_CLASS_HINT, searchAssets, type AssetMatch } from "./assets";
export {
  checkAgentAccess,
  getConsentClient,
  listAgents,
  removeAgent,
  resolveAgent,
  updateAgent,
  type AgentView,
} from "./agents";
export {
  addOperations,
  type AddOperationsResult,
  type Issue,
  type OperationInput,
} from "./operations/write";
export { listOperations, type OperationFilter } from "./operations/read";
export { restoreOperation, voidOperation } from "./operations/void";
export { undoActivity } from "./operations/undo";
export { checkRateLimit } from "./rate-limit";
export { refreshPrices } from "./prices";
export { getPortfolio, getPosition, type Portfolio, type PositionView } from "./portfolio";
export { computeValueSeries, getValueSeries, type Period, type ValueSeries } from "./series";
export { getContext, type Context } from "./context";
export { deleteUserAccount } from "./delete-user";
export {
  addConnection,
  detectBaseCurrency,
  listConnections,
  removeConnection,
  type ConnectionView,
} from "./connections";
export { runSync, syncAllConnections, syncNow, type SyncResult } from "./sync";
export {
  computeAllocation,
  getAllocation,
  type Allocation,
  type AllocationBasis,
  type AllocationGroup,
  type AllocationInput,
  type AllocationRow,
} from "./allocation";
export {
  computeAssetPriceSeries,
  getAssetDetail,
  type AssetAccountBreakdown,
  type AssetDetail,
  type AssetPricePoint,
  type AssetPriceSeries,
} from "./asset-detail";
