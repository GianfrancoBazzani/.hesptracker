import { Button } from "../button";

// The name of the client comes from its registration: it is plain text, and the client chooses it.
// The origin is the host of the metadata document of the client, which the client cannot choose:
// the page shows it, so that a client with the name of a known agent does not look like that agent.
export function ConsentView({
  clientName,
  clientOrigin,
  onAllow,
  onDeny,
}: {
  clientName: string | null;
  clientOrigin: string | null;
  onAllow: () => void;
  onDeny: () => void;
}) {
  return (
    <section aria-labelledby="consent" className="flex flex-col items-start gap-6">
      <span className="type-logo text-ink">.hespTracker</span>
      <h1 id="consent" className="type-title text-ink">Connect an agent</h1>
      <p className="max-w-[68ch] text-ink-muted">
        <span className="text-ink">{clientName ?? "An unknown agent"}</span> asks for access to your portfolio.
        It can read your portfolio and record operations. Each change shows its author, and you can undo it.
      </p>
      <p className="max-w-[68ch] text-ink-muted">
        The agent gives its own name. It connects from <span className="text-ink">{clientOrigin ?? "an unknown address"}</span>.
        Allow the access only if you started this connection and you know this address.
      </p>
      <div className="flex gap-3">
        <Button variant="primary" onClick={onAllow}>Allow</Button>
        <Button onClick={onDeny}>Deny</Button>
      </div>
    </section>
  );
}
