import { getClientName } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { ConsentForm } from "./consent-form";

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ client_id?: string }> }) {
  await requireHumanActor();
  const { client_id } = await searchParams;
  const clientName = client_id ? await getClientName(getDeps(), client_id) : null;
  return (
    <main className="page-column flex min-h-dvh flex-col justify-center">
      <ConsentForm clientName={clientName} />
    </main>
  );
}
