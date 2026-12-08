import { getClientName } from "@/core";
import { getDeps } from "@/lib/deps";
import { ConsentButtons } from "./consent-buttons";

// An MCP client asks for access to the portfolio. Plan 2 gives this page its final look.
// The name comes from the client: React shows it as plain text, never as HTML. A client with no
// name is shown by its id.
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ client_id?: string }> }) {
  const { client_id: clientId } = await searchParams;
  const name = typeof clientId === "string" ? await getClientName(getDeps(), clientId) : null;
  return (
    <main>
      <h1>Give access to an agent</h1>
      <p>{name ?? (typeof clientId === "string" ? clientId : "An unknown client")} asks to read and change your portfolio.</p>
      <ConsentButtons />
    </main>
  );
}
