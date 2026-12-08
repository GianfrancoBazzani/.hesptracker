import type { z } from "zod";
import type { AgentActor, Deps } from "@/core";

// One MCP tool. `run` calls one core function and gives its result in two forms: the structured
// result (a JSON object with raw decimal strings) and a short plain text. A tool holds no rule
// and imports no query: the core validates each value, so that the agent gets all the issues
// with their codes. The input schema gives the shape only.
export type ToolDef<I, O extends object> = {
  name: string;
  title: string;
  description: string;
  inputSchema: z.ZodType<I>;
  // The standard MCP annotations. openWorldHint is true only if the tool can call Kraken.
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean };
  run(deps: Deps, actor: AgentActor, input: I): Promise<ToolOutput<O>>;
};

// activityId: the activity item that the call added or gave, for the trace of the item.
// isError: the call wrote nothing, and the structured result gives the issues.
export type ToolOutput<O extends object> = { structured: O; text: string; activityId?: string; isError?: boolean };

// The description of an amount and of a time, for the input schemas.
export const AMOUNT_HINT = 'A decimal string, for example "0.5". Not a number.';
export const TIME_HINT = "An ISO 8601 time with its offset, for example 2026-12-08T14:02:00+01:00.";
