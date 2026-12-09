// Writes evals/mocks/hesptracker/_tools.json: the tools/list answer of the MCP server for the tools that
// the evals mock, so that the model of an eval run sees the real names, descriptions, and input schemas.
// The input schema comes from the same conversion as src/mcp/server.ts. Run it again when a tool changes:
//   pnpm tsx scripts/record-eval-tools.ts
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { tools } from "../src/mcp/tools";

const dir = join(import.meta.dirname, "..", "evals", "mocks", "hesptracker");
const mocked = new Set(readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_")).map((f) => f.slice(0, -3)));

const list = tools
  .filter((tool) => mocked.has(tool.name))
  .map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.inputSchema, { io: "input" }),
    annotations: tool.annotations,
  }));

const missing = [...mocked].filter((name) => !list.some((tool) => tool.name === name));
if (missing.length) throw new Error(`A mock has no tool of src/mcp/tools: ${missing.join(", ")}`);

writeFileSync(join(dir, "_tools.json"), `${JSON.stringify({ tools: list }, null, 2)}\n`);
console.log(`Wrote ${list.length} tools to ${join(dir, "_tools.json")}`);
