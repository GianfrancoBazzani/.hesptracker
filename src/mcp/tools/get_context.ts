import { z } from "zod";
import { getContext, type Context } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({});

// Read. No call to Kraken: the settings, the accounts, and the clock only.
export const getContextTool: ToolDef<z.infer<typeof input>, Context> = {
  name: "get_context",
  title: "Get the context",
  description:
    "Call this first. Gives the current date and time, the time zone and the base currency of the user, the accounts, and your callsign.",
  inputSchema: input,
  annotations: { readOnlyHint: true, openWorldHint: false },
  async run(deps, actor) {
    const context = await getContext(deps, actor);
    const accounts = context.accounts.length
      ? context.accounts.map((a) => `- ${a.name} on ${a.platform.name} (account id ${a.id})`)
      : ["- none: create one with create_account"];
    const text = [
      `Now: ${context.now}`,
      `Time zone: ${context.timeZone ?? "not set"}`,
      `Base currency: ${context.baseCurrency ?? "not set: the first write sets it"}`,
      `Your callsign: ${context.callsign ?? "none"}`,
      "Accounts:",
      ...accounts,
    ].join("\n");
    return { structured: context, text };
  },
};
