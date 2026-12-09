import { Button } from "../button";

export function SignInView({ onSignIn }: { onSignIn: () => void }) {
  return (
    <section aria-labelledby="sign-in" className="flex flex-col items-start gap-6">
      <span className="type-logo text-ink">.hespTracker</span>
      <h1 id="sign-in" className="type-title text-ink">Log in to your portfolio</h1>
      <p className="max-w-[68ch] text-ink-muted">Your agents record your operations. You see each change and its author here.</p>
      <Button variant="primary" onClick={onSignIn}>Log in with GitHub</Button>
    </section>
  );
}
