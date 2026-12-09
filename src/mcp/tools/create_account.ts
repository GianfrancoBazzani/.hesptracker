import { z } from "zod";
import type { AccountView } from "@/core";
import { createAccountWithItem } from "@/core/accounts";
import type { ToolDef } from "./tool-def";

const input = z.object({
  platformName: z.string().describe("The exchange or the broker, for example Kraken."),
  name: z.string().describe("The name of the account, for example Main."),
});

// Write. It adds an account and its item; it changes nothing that exists, thus it is not destructive.
// A repeated call with the same platform and name gives the account that exists, and writes nothing.
// No call to Kraken: a platform is only a name.
export const createAccountTool: ToolDef<z.infer<typeof input>, AccountView> = {
  name: "create_account",
  title: "Create an account",
  description:
    "Create an account of the user on a platform, for example an exchange or a broker. If the user already has an account with this name on this platform, the tool gives that account and creates nothing.",
  inputSchema: input,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  async run(deps, actor, { platformName, name }) {
    // The id of the ACCOUNT_CREATED item links this call to the item, as its trace (spec 7.5).
    const { account, activityId } = await createAccountWithItem(deps, actor, { platformName, name });
    const where = `${account.name} on ${account.platform.name} (account id ${account.id})`;
    if (activityId === null) return { structured: account, text: `The account ${where} already exists. Nothing was created.` };
    return { structured: account, text: `Created the account ${where}.`, activityId };
  },
};
