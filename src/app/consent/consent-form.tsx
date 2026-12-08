"use client";
import { ConsentView } from "@/components/views/consent-view";
import { authClient } from "@/lib/auth-client";

export function ConsentForm({ clientName }: { clientName: string | null }) {
  return (
    <ConsentView
      clientName={clientName}
      onAllow={() => authClient.oauth2.consent({ accept: true })}
      onDeny={() => authClient.oauth2.consent({ accept: false })}
    />
  );
}
