// The MCP server of one request: the tools of the spec (7.4) and the instructions (7.1).
import {
  fromJsonSchema,
  McpServer,
  type JsonSchemaType,
  type JsonSchemaValidator,
  type jsonSchemaValidator,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { resolveAgent, type Deps } from "@/core";
import { INSTRUCTIONS } from "./instructions";
import { runTool, toolErrorResult } from "./run-tool";
import { tools } from "./tools";

// The user and the OAuth client of the access token of the request.
export type Claims = { userId: string; clientId: string };

// The SDK validates the arguments of a call against the input schema before the handler runs, and
// a refused call would not reach runTool: no record, and no INVALID_FIELD code. Thus the SDK gets
// the JSON Schema of each tool for tools/list, with a validator that accepts each value, and
// runTool parses the input with the Zod schema of the tool.
const acceptEach: jsonSchemaValidator = {
  getValidator<T>(): JsonSchemaValidator<T> {
    return (input) => ({ valid: true, data: input as T, errorMessage: undefined });
  },
};

// One server for each request, for the user and the client of its token. The handler of each tool
// gets the agent record (the first call of a new client creates it, spec 7.2), then runs the tool.
export function buildServer(deps: Deps, claims: Claims): McpServer {
  const server = new McpServer({ name: "hesptracker", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  for (const tool of tools) {
    const jsonSchema = z.toJSONSchema(tool.inputSchema, { io: "input" }) as JsonSchemaType;
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: fromJsonSchema(jsonSchema, acceptEach),
        annotations: tool.annotations,
      },
      async (args) => {
        try {
          const actor = await resolveAgent(deps, claims);
          return await runTool(deps, actor, tool.name, args);
        } catch (error) {
          // runTool gives each error as a result; an error here is of resolveAgent, before a record exists.
          return toolErrorResult(deps, tool.name, error);
        }
      },
    );
  }
  return server;
}
