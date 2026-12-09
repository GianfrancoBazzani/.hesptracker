import { getConsentClient } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { ConsentForm } from "./consent-form";

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ client_id?: string }> }) {
  await requireHumanActor();
  const { client_id } = await searchParams;
  const client = client_id ? await getConsentClient(getDeps(), client_id) : null;
  return (
    <main className="page-column flex min-h-dvh flex-col justify-center">
      <ConsentForm clientName={client?.name ?? null} clientOrigin={client?.origin ?? null} />
    </main>
  );
}
