import { CoreError, recordToolCall, type AgentActor, type Deps } from "@/core";
import { tools } from "./tools";

// The result of a tool call, as the MCP SDK sends it. The structured result is a JSON object.
export type ToolCallResult = {
  content: [{ type: "text"; text: string }];
  structuredContent?: Record<string, unknown>;
  isError?: true;
};

// One tool call of an agent: parse the input, run the tool, record the call (spec 7.5), give the
// result. The record holds the parsed input only, thus a field that the tool does not know is
// not stored. A call that fails is also recorded, with the status ERROR.
export async function runTool(deps: Deps, actor: AgentActor, name: string, args: unknown): Promise<ToolCallResult> {
  const started = performance.now();
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    // The input of an unknown tool has no schema, thus no part of it is stored.
    await record(deps, actor, { toolName: name, args: null, status: "ERROR", started });
    return textResult(`INVALID_FIELD: No tool has the name ${name}. The tools are: ${tools.map((t) => t.name).join(", ")}.`, true);
  }

  const parsed = tool.inputSchema.safeParse(args ?? {});
  if (!parsed.success) {
    // Only the paths of the issues: a value of an incorrect field is not stored.
    const invalidFields = [...new Set(parsed.error.issues.map((issue) => issue.path.map(String).join(".") || "(input)"))];
    await record(deps, actor, { toolName: name, args: { invalidFields }, status: "ERROR", started });
    return textResult(
      `INVALID_FIELD: These fields are absent or have an incorrect type: ${invalidFields.join(", ")}. Give each field as the input schema of ${name} says: each amount and each time is a string.`,
      true,
    );
  }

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
  await record(deps, actor, { toolName: name, args: parsed.data, status: result.isError ? "ERROR" : "OK", started, activityId });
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

// The record of the call. A failure to record is logged and does not hide the result of the tool.
async function record(
  deps: Deps,
  actor: AgentActor,
  call: { toolName: string; args: unknown; status: "OK" | "ERROR"; started: number; activityId?: string },
): Promise<void> {
  try {
    await recordToolCall(deps, actor, {
      toolName: call.toolName,
      args: call.args,
      status: call.status,
      durationMs: performance.now() - call.started,
      activityId: call.activityId,
    });
  } catch (error) {
    deps.log.error("The tool call could not be recorded.", { tool: call.toolName, error });
  }
}
