import { addOperationsTool } from "./add_operations";
import { createAccountTool } from "./create_account";
import { getAllocationTool } from "./get_allocation";
import { getContextTool } from "./get_context";
import { getPortfolioTool } from "./get_portfolio";
import { getSyncStatusTool } from "./get_sync_status";
import { listOperationsTool } from "./list_operations";
import { restoreOperationTool } from "./restore_operation";
import { searchAssetsTool } from "./search_assets";
import { syncNowTool } from "./sync_now";
import type { ToolDef } from "./tool-def";
import { voidOperationTool } from "./void_operation";

export type { ToolDef, ToolOutput } from "./tool-def";

// The tools of the MCP server (spec 7.4), in the sequence of the instructions, then the two tools
// of the sync (plan 3). get_allocation is after get_portfolio.
export const tools: ToolDef<unknown, object>[] = [
  getContextTool,
  searchAssetsTool,
  createAccountTool,
  addOperationsTool,
  listOperationsTool,
  voidOperationTool,
  restoreOperationTool,
  getPortfolioTool,
  getAllocationTool,
  getSyncStatusTool,
  syncNowTool,
];
