import { z } from "zod";
import { createAccount, type AccountView } from "@/core";
import type { ToolDef } from "./tool-def";

const input = z.object({
  platformName: z.string().describe("The exchange or the broker, for example Kraken."),
  name: z.string().describe("The name of the account, for example Main."),
});

// Write. It adds an account and its item; it changes nothing that exists, thus it is not destructive.
// No call to Kraken: a platform is only a name.
export const createAccountTool: ToolDef<z.infer<typeof input>, AccountView> = {
  name: "create_account",
  title: "Create an account",
  description: "Create an account of the user on a platform, for example an exchange or a broker.",
  inputSchema: input,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  async run(deps, actor, { platformName, name }) {
    const account = await createAccount(deps, actor, { platformName, name });
    return { structured: account, text: `Created the account ${account.name} on ${account.platform.name} (account id ${account.id}).` };
  },
};
