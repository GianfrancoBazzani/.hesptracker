"use client";
import { useState } from "react";
import { REQUEST_FAILED } from "@/components/display";
import { Notice } from "@/components/notice";
import { ConsentView } from "@/components/views/consent-view";
import { authClient } from "@/lib/auth-client";

export function ConsentForm({ clientName, clientOrigin }: { clientName: string | null; clientOrigin: string | null }) {
  const [failure, setFailure] = useState<{ n: number; message: string } | null>(null);

  // On success the auth client moves the browser to the agent; a failure stays on this page.
  async function answer(accept: boolean) {
    const r = await authClient.oauth2.consent({ accept }).catch(() => null);
    if (r && !r.error) return;
    setFailure((f) => ({ n: (f?.n ?? 0) + 1, message: r?.error?.message || REQUEST_FAILED }));
  }

  return (
    <>
      <ConsentView clientName={clientName} clientOrigin={clientOrigin} onAllow={() => answer(true)} onDeny={() => answer(false)} />
      {failure && <Notice key={failure.n} tone="down" pill="✕ Failed">{failure.message}</Notice>}
    </>
  );
}
