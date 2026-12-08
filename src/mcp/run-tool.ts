import { CoreError, type AgentActor, type Deps } from "@/core";
import { completeToolCallRecord, startToolCall } from "@/core/trace";
import { tools } from "./tools";

// The result of a tool call, as the MCP SDK sends it. The structured result is a JSON object.
export type ToolCallResult = {
  content: [{ type: "text"; text: string }];
  structuredContent?: Record<string, unknown>;
  isError?: true;
};

// One tool call of an agent: parse the input, record the call, run the tool, complete the record,
// give the result (spec 7.5). The record holds the parsed input only, thus a field that the tool
// does not know is not stored. A call that fails is also recorded, with the status ERROR.
// The record is made before the tool runs, in one transaction with the count of the rate limit
// (R32): above the limit the call gives RATE_LIMITED, records nothing, and does not run.
export async function runTool(deps: Deps, actor: AgentActor, name: string, args: unknown): Promise<ToolCallResult> {
  const started = performance.now();
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    // The input of an unknown tool has no schema, thus no part of it is stored.
    const recorded = await start(deps, actor, { toolName: name, args: null, started });
    if ("refused" in recorded) return recorded.refused;
    return textResult(`INVALID_FIELD: No tool has the name ${name}. The tools are: ${tools.map((t) => t.name).join(", ")}.`, true);
  }

  const parsed = tool.inputSchema.safeParse(args ?? {});
  if (!parsed.success) {
    // Only the paths of the issues: a value of an incorrect field is not stored.
    const invalidFields = [...new Set(parsed.error.issues.map((issue) => issue.path.map(String).join(".") || "(input)"))];
    const recorded = await start(deps, actor, { toolName: name, args: { invalidFields }, started });
    if ("refused" in recorded) return recorded.refused;
    return textResult(
      `INVALID_FIELD: These fields are absent or have an incorrect type: ${invalidFields.join(", ")}. Give each field as the input schema of ${name} says: each amount and each time is a string.`,
      true,
    );
  }

  // The row of a call that runs has the status ERROR until its end is recorded.
  const recorded = await start(deps, actor, { toolName: name, args: parsed.data, started });
  if ("refused" in recorded) return recorded.refused;

  let result: ToolCallResult;
  let activityId: string | undefined;
  try {
    const output = await tool.run(deps, actor, parsed.data);
    activityId = output.activityId;
    result = {
      content: [{ type: "text", text: output.text }],
      structuredContent: output.structured as Record<string, unknown>,
      ...(output.isError ? { isError: true as const } : {}),
    };
  } catch (error) {
    result = toolErrorResult(deps, name, error);
  }
  try {
    await completeToolCallRecord(deps, actor, recorded.id, {
      status: result.isError ? "ERROR" : "OK",
      durationMs: performance.now() - started,
      activityId,
    });
  } catch (error) {
    // A failure to complete the record is logged and does not hide the result of the tool.
    deps.log.error("The end of the tool call could not be recorded.", { tool: name, error });
  }
  return result;
}

// An error of a tool call. A CoreError gives its code and its message, which tell the agent the
// next step. Any other error gives a general message to the agent and the full detail to the log.
export function toolErrorResult(deps: Deps, toolName: string, error: unknown): ToolCallResult {
  if (error instanceof CoreError) return textResult(`${error.code}: ${error.message}`, true);
  deps.log.error("A tool call failed with an error that is not a CoreError.", { tool: toolName, error });
  return textResult("INTERNAL: Something went wrong.", true);
}

function textResult(text: string, isError: true): ToolCallResult {
  return { content: [{ type: "text", text }], isError };
}

// Records the start of the call, with the check of the rate limit. Gives the id of the record, or
// the result that refuses the call: RATE_LIMITED above the limit, or INTERNAL if the record fails
// (with no record the limit cannot hold, thus the tool does not run).
async function start(
  deps: Deps,
  actor: AgentActor,
  call: { toolName: string; args: unknown; started: number },
): Promise<{ id: string } | { refused: ToolCallResult }> {
  try {
    const id = await startToolCall(deps, actor, {
      toolName: call.toolName,
      args: call.args,
      status: "ERROR",
      durationMs: performance.now() - call.started,
    });
    return { id };
  } catch (error) {
    return { refused: toolErrorResult(deps, call.toolName, error) };
  }
}
