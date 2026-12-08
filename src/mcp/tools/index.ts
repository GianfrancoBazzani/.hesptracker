import { addOperationsTool } from "./add_operations";
import { createAccountTool } from "./create_account";
import { getContextTool } from "./get_context";
import { getPortfolioTool } from "./get_portfolio";
import { listOperationsTool } from "./list_operations";
import { restoreOperationTool } from "./restore_operation";
import { searchAssetsTool } from "./search_assets";
import type { ToolDef } from "./tool-def";
import { voidOperationTool } from "./void_operation";

export type { ToolDef, ToolOutput } from "./tool-def";

// The tools of the MCP server (spec 7.4), in the sequence of the instructions. Plan 3 adds
// sync_now and get_sync_status.
export const tools: ToolDef<unknown, object>[] = [
  getContextTool,
  searchAssetsTool,
  createAccountTool,
  addOperationsTool,
  listOperationsTool,
  voidOperationTool,
  restoreOperationTool,
  getPortfolioTool,
];
