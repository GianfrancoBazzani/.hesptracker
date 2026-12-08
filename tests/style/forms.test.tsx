import { expect, test } from "vitest";
import { SettingsView } from "@/components/views/settings-view";
import { noopAction, renderView, sampleDisplay, sampleSettings } from "../fixtures/views";

// React 19 resets a <form action={fn}> after fn returns, which erases a value that the core rejected.
// Thus a form of a view submits with onSubmit, and its markup has no action of a function.
test("the forms of the views keep the input of the user after an error", () => {
  const html = renderView(<SettingsView settings={sampleSettings} mcpUrl="x" onSave={noopAction} onSignOut={noopAction} onDelete={noopAction} display={sampleDisplay} />).html;
  expect(html).toContain("<form");
  expect(html).not.toMatch(/<form[^>]*action=/);
});
