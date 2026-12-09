import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { ActivityDetail, SyncRunData } from "@/core";
import { ConsentView } from "@/components/views/consent-view";
import { SignInView } from "@/components/views/sign-in-view";
import { ActivityPageView } from "@/components/views/activity-page-view";
import { ActivityItemView } from "@/components/views/activity-item-view";
import { AgentsView } from "@/components/views/agents-view";
import { PositionPageView } from "@/components/views/position-page-view";
import { SettingsView } from "@/components/views/settings-view";
import { HoldingsView } from "@/components/views/holdings-view";
import { OverviewView } from "@/components/views/overview-view";
import { ActivitySentence } from "@/components/activity-sentence";
import { ExchangesBlock } from "@/components/exchanges-block";
import {
  count, emptyPortfolio, emptySeries, noop, noopAction, sampleAgents, sampleDetail, sampleDetailOf, renderView, sampleActivity, sampleDisplay, samplePortfolio,
  samplePortfolioNoPrice, samplePortfolioOf, sampleManualPosition, samplePosition, sampleSettings, sampleOperations, sampleSeries,
  noopSyncAction, sampleConnections, sampleFailedSyncItem, sampleKrakenAccounts, sampleSyncDetail, sampleSyncItem,
} from "../fixtures/views";

test("Sign-in and Consent: one primary button, the client name as plain text", () => {
  for (const el of [<SignInView key="s" onSignIn={noop} />, <ConsentView key="c" clientName="Claude <b>Code</b>" clientOrigin="claude.ai" onAllow={noop} onDeny={noop} />]) {
    const v = renderView(el); expect(v.sections).toBeLessThanOrEqual(4); expect(v.primaries).toBe(1);
  }
  const consent = renderView(<ConsentView clientName="Claude <b>Code</b>" clientOrigin="evil.example<i>" onAllow={noop} onDeny={noop} />).html;
  expect(consent).toContain("Claude &lt;b&gt;Code&lt;/b&gt;");
  // The page also shows where the client comes from, as plain text: the name alone is not an identity.
  expect(consent).toContain("evil.example&lt;i&gt;");
});

test("Overview and Holdings", () => {
  const o = renderView(<OverviewView portfolio={samplePortfolio} series={sampleSeries} period="1M" activity={sampleActivity} display={sampleDisplay} />);
  expect(o.sections).toBe(3); expect(o.primaries).toBe(0);
  expect(o.html).toContain("1,284,330.12");
  expect(o.html).toContain("Bought"); expect(o.html).toContain("Created the account");
  expect(o.html).not.toMatch(/Approve|Ask an agent|Cash|Dividends/);
  const many = renderView(<OverviewView portfolio={samplePortfolioOf(12)} series={sampleSeries} period="1M" activity={[]} display={sampleDisplay} />);
  expect(count(many.html, 'data-row="holding"')).toBe(8); expect(many.html).toContain("See all");
  const e = renderView(<OverviewView portfolio={emptyPortfolio} series={emptySeries} period="1M" activity={[]} display={sampleDisplay} />);
  expect(e.html).toContain("No positions yet"); expect(e.html).toContain('href="/settings#connect"'); expect(e.html).toContain("—");
  const np = renderView(<HoldingsView portfolio={samplePortfolioNoPrice} display={sampleDisplay} />);
  expect(np.html).toContain("—"); expect(np.html).toMatch(/· 4m/);
  expect(renderView(<OverviewView portfolio={samplePortfolioNoPrice} series={sampleSeries} period="1M" activity={[]} display={sampleDisplay} />).html).toContain("The total is incomplete");
  expect(count(renderView(<HoldingsView portfolio={samplePortfolioOf(12)} display={sampleDisplay} />).html, 'data-row="holding"')).toBe(12);
  expect(np.sections).toBe(1); expect(np.primaries).toBe(0);
  expect(np.html).toContain("Changed by an agent. Not reviewed yet.");
});

test("Activity page: each Older link keeps the page of the other list", () => {
  const a = renderView(<ActivityPageView filter="ALL" items={sampleActivity} nextCursor="a2" cursor="a1" opsCursor="o1"
    operations={sampleOperations} nextOperationsCursor="o2" display={sampleDisplay} />);
  expect(a.html).toContain("cursor=a2&amp;opsCursor=o1");
  expect(a.html).toContain("cursor=a1&amp;opsCursor=o2#ledger");
});

test("Activity page: the filter, the list, and the ledger with notes as plain text", () => {
  const note = "<script>alert(1)</script> **bold**";
  const a = renderView(<ActivityPageView filter="ALL" items={sampleActivity} nextCursor={null}
    operations={[{ ...sampleOperations[0], note }, ...sampleOperations.slice(1)]} nextOperationsCursor="c2" display={sampleDisplay} />);
  expect(a.sections).toBe(3); expect(a.primaries).toBe(0);
  expect(a.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; **bold**");
  expect(a.html).not.toContain("<script>alert"); expect(a.html).not.toContain("<strong>");
  expect(a.html).toContain("Broker"); expect(a.html).toContain("Manual"); expect(a.html).toContain("◆");
  expect(a.html).toContain("20,000.00");
  expect(a.html).toContain("You"); expect(a.html).toContain("●");
  expect(a.html).toContain('id="ledger"'); expect(a.html).toContain("opsCursor=c2");
});

test("Activity item: the trace, the undo, and a maximum of 8 operations", () => {
  const d = renderView(<ActivityItemView item={sampleDetail} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
  expect(d.sections).toBeLessThanOrEqual(3); expect(d.primaries).toBe(0);
  expect(d.html).toContain("add_operations"); expect(d.html).toContain("12 ms"); expect(d.html).toContain("Undo");
  expect(renderView(<ActivityItemView item={{ ...sampleDetail, canUndo: false }} showAll={false} onUndo={noopAction} display={sampleDisplay} />).html).not.toContain("Undo");
  expect(d.html).not.toMatch(/Ask why|Approve|Reject/);
  const big = renderView(<ActivityItemView item={sampleDetailOf(12)} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
  expect(count(big.html, 'data-row="operation"')).toBe(8); expect(big.html).toContain("all=1");
  expect(count(renderView(<ActivityItemView item={sampleDetailOf(12)} showAll={true} onUndo={noopAction} display={sampleDisplay} />).html, 'data-row="operation"')).toBe(12);
});

// The agent can accept a warning with no stop (spec 7.3): the item shows the human each warning that its write accepted.
test("Activity item: the warnings that the write accepted", () => {
  if (sampleDetail.type !== "OPERATIONS_ADDED") throw new Error("The sample item must be a write of operations.");
  const acceptedWarnings = [
    { index: 0, code: "PRICE_FAR_FROM_MARKET" as const, message: "text for the agent 1" },
    { index: 2, code: "POSSIBLE_DUPLICATE" as const, message: "text for the agent 2" },
  ];
  const item: ActivityDetail = { ...sampleDetail, data: { ...sampleDetail.data, acceptedWarnings } };
  const v = renderView(<ActivityItemView item={item} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
  expect(v.sections).toBeLessThanOrEqual(4);
  expect(v.html).toContain("Accepted warnings");
  // The operation of each warning (the index 0 is the operation 1), then its sentence.
  expect(v.html).toMatch(/Operation 1<.*The unit price is far from the market price.*Operation 3<.*A possible duplicate/);
  expect(v.html).not.toContain("text for the agent"); // the dashboard makes the sentence from the code
  expect(renderView(<ActivityItemView item={sampleDetail} showAll={false} onUndo={noopAction} display={sampleDisplay} />).html).not.toContain("Accepted warnings");
});

test("Agents: one block, edit and remove, no modes and no pause", () => {
  const g = renderView(<AgentsView agents={sampleAgents} onUpdate={noopAction} onRemove={noopAction} display={sampleDisplay} />);
  expect(g.sections).toBe(1); expect(g.primaries).toBe(0);
  expect(g.html).toContain("◆"); expect(g.html).toContain("Edit"); expect(g.html).toContain("Remove");
  expect(g.html).not.toMatch(/\bAuto\b|\bAsk\b|\bOff\b|Pause/);
  expect(renderView(<AgentsView agents={[]} onUpdate={noopAction} onRemove={noopAction} display={sampleDisplay} />).html).toContain('href="/settings#connect"');
});

test("Position: the hero, the operations, the incomplete history, and a MANUAL asset", () => {
  const props = { series: sampleSeries, period: "1M" as const, operations: sampleOperations, hasMoreOperations: true, currency: "EUR", display: sampleDisplay };
  const p = renderView(<PositionPageView position={samplePosition} {...props} />);
  expect(p.sections).toBe(2); expect(p.primaries).toBe(0);
  expect(p.html).toContain("Average cost"); expect(p.html).not.toContain("is incomplete");
  expect(p.html).toContain(`/activity?assetId=${samplePosition.asset.id}#ledger`);
  expect(renderView(<PositionPageView position={{ ...samplePosition, historyIncomplete: true }} {...props} />).html).toContain("Record the missing purchase");
  expect(renderView(<PositionPageView position={sampleManualPosition} {...props} />).html).toContain("—");
});

test("Settings: connect, preferences, account, and the block of plan 3", () => {
  const handlers = { onSave: noopAction, onSignOut: noopAction, onDelete: noopAction };
  const s = renderView(<SettingsView settings={{ ...sampleSettings, baseCurrencyLocked: true }} mcpUrl="https://example.test/api/mcp" {...handlers} display={sampleDisplay} />);
  expect(s.sections).toBe(3); expect(s.primaries).toBe(0);
  expect(s.html).toContain("https://example.test/api/mcp"); expect(s.html).toContain('id="connect"');
  expect(s.html.match(/<input[^>]*name="baseCurrency"[^>]*>/)?.[0]).toMatch(/\sdisabled=""/);   // React 19 writes `name` after `disabled`
  expect(s.html).toContain("Log out"); expect(s.html).toContain("Delete account");
  const withBlock = renderView(<SettingsView settings={sampleSettings} mcpUrl="x" {...handlers} exchanges={<section>Exchanges</section>} display={sampleDisplay} />);
  expect(withBlock.sections).toBe(4);
});

test("Settings: the exchanges block, and the sync items (plan 3)", () => {
  const block = <ExchangesBlock connections={sampleConnections} krakenAccounts={sampleKrakenAccounts} onAdd={noopAction} onSync={noopSyncAction} onRemove={noopAction} display={sampleDisplay} />;
  const s = renderView(<SettingsView settings={sampleSettings} mcpUrl="https://example.test/api/mcp" onSave={noopAction} onSignOut={noopAction} onDelete={noopAction} exchanges={block} display={sampleDisplay} />);
  expect(s.sections).toBe(4); expect(s.primaries).toBe(0);
  expect(count(s.html, 'type="password"')).toBe(2);
  expect(s.html).toContain("The tracker places no order"); expect(s.html).toContain("Sync now");
  expect(s.html).toContain("Running"); expect(s.html).toMatch(/<button[^>]*disabled[^>]*>Sync now/);   // the connection that syncs
  expect(s.html).toContain("CONNECTOR_UNAVAILABLE");                                                    // the last error of the third connection
  expect(s.html).toContain('name="accountId"');                                                         // two Kraken accounts in the fixture
  expect(s.html).not.toMatch(/encrypted|PLAIN/);
  expect(renderView(<ActivitySentence item={sampleSyncItem} display={sampleDisplay} />).html).toMatch(/Synced[\s\S]*skipped/);
  expect(renderView(<ActivitySentence item={sampleFailedSyncItem} display={sampleDisplay} />).html).toContain("failed");
  const d = renderView(<ActivityItemView item={sampleSyncDetail} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
  expect(d.html).toContain("Started by"); expect(d.html).not.toContain("Undo");
  expect(count(d.html, 'data-row="skipped"')).toBe(8); expect(d.html).toContain("all=1");
  expect(d.sections).toBeLessThanOrEqual(4);

  // More exact checks than the plan's: the class of a button holds "disabled:", thus the attribute itself.
  expect(count(s.html, 'disabled="">Sync now')).toBe(1);
  const secretInputs = (s.html.match(/<input[^>]*>/g) ?? []).filter((i) => i.includes('type="password"'));
  for (const input of secretInputs) { expect(input).toContain('autoComplete="off"'); expect(input).not.toMatch(/\svalue=/); }
  expect(s.html).toContain("Give the key only the permission to query closed orders and trades. The tracker places no order.");
  expect(s.html).not.toMatch(/<form[^>]*action=/);                                                       // the form submits with onSubmit
  // A submit before the page is interactive is a submit of the browser. With the default method (GET), the
  // browser puts the key and the secret in the URL: the history and the logs of the host then hold them.
  const secretForms = s.html.split("<form").slice(1).filter((form) => form.split("</form>")[0].includes('type="password"'));
  expect(secretForms).toHaveLength(1);
  expect(secretForms[0].split(">")[0]).toMatch(/method="post"/i);
  const sentence = (item: typeof sampleSyncItem) => renderView(<ActivitySentence item={item} display={sampleDisplay} />).html;
  expect(sentence(sampleSyncItem)).toBe("Synced 3 operations from Kraken, adopted 1, skipped 2");
  expect(sentence({ ...sampleSyncItem, data: { ...(sampleSyncItem.data as SyncRunData), adopted: 0, skippedCount: 0 } } as typeof sampleSyncItem)).toBe("Synced 3 operations from Kraken");
  expect(sentence(sampleFailedSyncItem)).toBe("Sync with Kraken failed");
  const connection = { accountName: "Kraken savings", platformName: "Kraken" };
  expect(sentence({ ...sampleActivity[1], type: "CONNECTION_ADDED", data: connection })).toBe("Connected Kraken to the account Kraken savings");
  expect(sentence({ ...sampleActivity[1], type: "CONNECTION_REMOVED", data: connection })).toBe("Removed the connection to Kraken");
  expect(d.html).not.toContain("Different currency");                                                   // rows 9 and 10 are behind See all
  const all = renderView(<ActivityItemView item={sampleSyncDetail} showAll={true} onUndo={noopAction} display={sampleDisplay} />).html;
  expect(count(all, 'data-row="skipped"')).toBe(10); expect(all).not.toContain("all=1");
  expect(count(all, "Different currency")).toBe(2);
  const failed = renderView(<ActivityItemView item={{ ...sampleSyncDetail, ...sampleFailedSyncItem, canUndo: false, operations: [], toolCalls: [] } as typeof sampleSyncDetail}
    showAll={false} onUndo={noopAction} display={sampleDisplay} />).html;
  expect(failed).toContain("Started by the schedule"); expect(failed).toContain("Kraken did not answer. Try again later.");
  expect(d.html).toContain("Started by You");
  const byAgent = { ...sampleSyncDetail, data: { ...(sampleSyncDetail.data as SyncRunData), startedBy: "CLA" } } as typeof sampleSyncDetail;
  expect(renderView(<ActivityItemView item={byAgent} showAll={false} onUndo={noopAction} display={sampleDisplay} />).html).toMatch(/Started by <span[^>]*text-agent[^>]*><span aria-hidden="true">◆<\/span>CLA<\/span>/);
});

test("no view imports an action", () => {
  const dir = "src/components/views";
  for (const file of readdirSync(dir)) expect(readFileSync(`${dir}/${file}`, "utf8"), file).not.toMatch(/@\/app\/actions/);
});
