import { z } from "zod";
import { listConnections, type ConnectionView } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({});

// Read. No call to Kraken: the stored state of the connections only. A connection has no key field.
export const getSyncStatusTool: ToolDef<z.infer<typeof input>, { connections: ConnectionView[] }> = {
  name: "get_sync_status",
  title: "Get the sync status",
  description: "Give the last sync time and the last error of each exchange connection.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: false },
  async run(deps, actor) {
    const connections = await listConnections(deps, actor);
    const lines = connections.length
      ? connections.map(
          (c) =>
            `- ${c.accountName} on ${c.platformName} (connection id ${c.id}): last sync ${c.lastSyncAt ?? "never"}, last error ${c.lastError ?? "none"}${c.syncing ? ", a sync runs now" : ""}`,
        )
      : ["- none: the user adds a read-only exchange key in the Settings page"];
    return { structured: { connections }, text: ["Exchange connections:", ...lines].join("\n") };
  },
};
