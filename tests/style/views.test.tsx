import { expect, test } from "vitest";
import { ConsentView } from "@/components/views/consent-view";
import { SignInView } from "@/components/views/sign-in-view";
import { noop, renderView } from "../fixtures/views";

test("Sign-in and Consent: one primary button, the client name as plain text", () => {
  for (const el of [<SignInView key="s" onSignIn={noop} />, <ConsentView key="c" clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />]) {
    const v = renderView(el); expect(v.sections).toBeLessThanOrEqual(4); expect(v.primaries).toBe(1);
  }
  expect(renderView(<ConsentView clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />).html).toContain("Claude &lt;b&gt;Code&lt;/b&gt;");
});
