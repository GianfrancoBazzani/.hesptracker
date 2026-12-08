import { Button } from "../button";

// The name of the client comes from its registration: it is plain text.
export function ConsentView({ clientName, onAllow, onDeny }: { clientName: string | null; onAllow: () => void; onDeny: () => void }) {
  return (
    <section aria-labelledby="consent" className="flex flex-col items-start gap-6">
      <span className="type-logo text-ink">.hespTracker</span>
      <h1 id="consent" className="type-title text-ink">Connect an agent</h1>
      <p className="max-w-[68ch] text-ink-muted">
        <span className="text-ink">{clientName ?? "An unknown agent"}</span> asks for access to your portfolio.
        It can read your portfolio and record operations. Each change shows its author, and you can undo it.
      </p>
      <div className="flex gap-3">
        <Button variant="primary" onClick={onAllow}>Allow</Button>
        <Button onClick={onDeny}>Deny</Button>
      </div>
    </section>
  );
}
