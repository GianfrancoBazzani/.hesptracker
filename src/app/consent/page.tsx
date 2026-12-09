import { ConsentButtons } from "./consent-buttons";

// An MCP client asks for access to the portfolio. Plan 2 gives this page its final look.
// Task 7 shows the name of the client in place of its id.
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ client_id?: string }> }) {
  const { client_id: clientId } = await searchParams;
  return (
    <main>
      <h1>Give access to an agent</h1>
      <p>The client {clientId ?? "(unknown)"} asks to read and change your portfolio.</p>
      <ConsentButtons />
    </main>
  );
}
