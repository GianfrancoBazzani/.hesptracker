import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { computeAllocation, type ActivityDetail, type AllocationInput, type Portfolio, type SyncRunData } from "@/core";
import { ConsentView } from "@/components/views/consent-view";
import { SignInView } from "@/components/views/sign-in-view";
import { ActivityPageView } from "@/components/views/activity-page-view";
import { ActivityItemView } from "@/components/views/activity-item-view";
import { AllocationView } from "@/components/views/allocation-view";
import { AgentsView } from "@/components/views/agents-view";
import { SettingsView } from "@/components/views/settings-view";
import { HoldingsView } from "@/components/views/holdings-view";
import { OverviewView } from "@/components/views/overview-view";
import { ActivitySentence } from "@/components/activity-sentence";
import { ExchangesBlock } from "@/components/exchanges-block";
import {
  count, emptyPortfolio, emptySeries, noop, noopAction, sampleAgents, sampleDetail, sampleDetailOf, renderView, sampleActivity, sampleDisplay, samplePortfolio,
  samplePortfolioNoPrice, samplePortfolioOf, sampleSettings, sampleOperations, sampleSeries,
  noopSyncAction, sampleConnections, sampleFailedSyncItem, sampleKrakenAccounts, sampleSyncDetail, sampleSyncItem,
  positionOf, sampleAllocationAccounts, sampleAllocationPortfolio,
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

test("Overview and Holdings: the symbol of a holding opens the asset dialog, and is not a link to a page", () => {
  const symbol = /<button[^>]*aria-haspopup="dialog"[^>]*>BTC<\/button>/;
  const o = renderView(<OverviewView portfolio={samplePortfolio} series={sampleSeries} period="1M" activity={[]} display={sampleDisplay} />);
  expect(o.html).toMatch(symbol); expect(o.html).not.toContain("/positions/");
  const many = renderView(<HoldingsView portfolio={samplePortfolioOf(12)} display={sampleDisplay} />);
  expect(count(many.html, 'aria-haspopup="dialog"')).toBe(12); expect(many.html).not.toContain("/positions/");
  // The dialog is closed until the human selects a holding: it adds no block and no element to the page.
  expect(o.sections).toBe(3); expect(o.html).not.toContain("<dialog");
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

// The Allocation page (allocation design, sections 6 and 8). The core makes each sample result.
function allocationView(portfolio: Portfolio, input: AllocationInput = {}, showAll = false) {
  return renderView(<AllocationView allocation={computeAllocation(portfolio, sampleAllocationAccounts, input)} showAll={showAll} display={sampleDisplay} />);
}
// The HTML of one block of the page, by the id of its heading.
const blockOf = (html: string, id: string) => html.split("<section").find((part) => part.includes(`aria-labelledby="${id}"`)) ?? "";

test("Allocation: four blocks, the basis, each list, and a name from a model as plain text", () => {
  const v = allocationView(sampleAllocationPortfolio, { basis: "INVESTED" });
  expect(v.sections).toBe(4); expect(v.primaries).toBe(0);
  expect(count(v.html, "<svg")).toBe(3);
  expect(v.html).toMatch(/aria-current="page"[^>]*>Invested</);
  expect(v.html).toContain("This view shows the invested amount of each position, not its market value.");
  expect(v.html).toContain("1 position has no price: GOLD.");
  expect(v.html).toContain("An account shows its part, by quantity, of the invested amount of each asset. It is not the amount that you paid in that account.");
  expect(v.html).not.toContain("This account shows its part");
  expect(v.html).toContain("600.00");                                             // the total: three positions of 200
  expect(v.html).toContain(">Invested EUR<"); expect(v.html).not.toContain(">Value EUR<");   // the header says what the amount is
  expect(v.html).not.toContain(">No price<");
  expect(blockOf(v.html, "by-class")).toMatch(/Crypto[\s\S]*2 positions: BTC, ETH[\s\S]*66\.7%[\s\S]*400\.00[\s\S]*ETF[\s\S]*1 position: GOLD[\s\S]*33\.3%/);
  expect(v.html).not.toContain("CRYPTO");                                         // a class shows in sentence case
  expect(v.html).not.toContain("Etf");                                            // but ETF stays an abbreviation
  // The ticker of an asset row is a button that opens the asset dialog. An asset has no page of its own.
  expect(blockOf(v.html, "by-asset")).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>BTC<\/button>/);
  expect(count(blockOf(v.html, "by-asset"), 'aria-haspopup="dialog"')).toBe(3);
  expect(v.html).not.toContain("/positions/"); expect(blockOf(v.html, "by-class")).not.toContain("aria-haspopup");
  // Main: BTC 200 and half of ETH 100. Vault: GOLD 200. The broker account: half of ETH 100. Empty: 0.
  expect(blockOf(v.html, "by-account")).toMatch(/Main[\s\S]*50\.0%[\s\S]*300\.00[\s\S]*Vault[\s\S]*33\.3%[\s\S]*Broker[\s\S]*16\.7%[\s\S]*Empty[\s\S]*0\.0%[\s\S]*0\.00/);
  expect(v.html).toContain('href="/allocation?basis=INVESTED&amp;account=acc-2"');
  expect(v.html).toContain("Broker &lt;b&gt;x&lt;/b&gt;"); expect(v.html).toContain("Gold &lt;i&gt;fund&lt;/i&gt;");
  expect(v.html).not.toContain("<b>x</b>"); expect(v.html).not.toContain("<i>fund</i>");
  expect(v.html).not.toContain("See all");
});

test("Allocation by market value: a position with no price is in a sentence with a link, and in no chart", () => {
  const { html } = allocationView(sampleAllocationPortfolio, { basis: "MARKET" });
  expect(html).toMatch(/aria-current="page"[^>]*>Market value</);
  expect(html).toContain(">Value EUR<");
  expect(html).toMatch(/>No price<\/dt><dd[^>]*>1<\/dd>/);                         // the gap shows next to the total
  expect(html).toMatch(/1 position has no price and is not in this view: GOLD \(<span[^>]*>200\.00<\/span> EUR invested\)\./);
  expect(html).toMatch(/<a[^>]*href="\/allocation\?basis=INVESTED"[^>]*>See the allocation by invested amount<\/a>/);
  expect(html).not.toContain("This view shows the invested amount"); expect(html).not.toContain("It is not the amount that you paid");
  expect(blockOf(html, "by-asset")).not.toContain("GOLD");
  // Vault holds only GOLD: its weight and its value are unknown, not 0.
  expect(blockOf(html, "by-account")).toMatch(/Main[\s\S]*75\.0%[\s\S]*450\.00[\s\S]*Broker[\s\S]*25\.0%[\s\S]*150\.00[\s\S]*Empty[\s\S]*0\.0%[\s\S]*Vault/);
  expect(count(html, "—")).toBe(2);
  const stale = allocationView({ ...sampleAllocationPortfolio, positions: [positionOf("BTC", { priceStale: true })] }, { basis: "MARKET" });
  expect(stale.html).toContain("Some prices of this view are not current.");
});

test("Allocation of one account: the scope, the mark of the account, and links that keep the query", () => {
  const { html, sections } = allocationView(sampleAllocationPortfolio, { basis: "MARKET", accountId: "acc-1" }, true);
  expect(sections).toBe(4);
  expect(html).toMatch(/<a[^>]*href="\/allocation\?basis=MARKET&amp;all=1"[^>]*>See all accounts<\/a>/);
  expect(html).toContain("450.00");                                               // BTC 300 and half of ETH 150
  expect(count(html, 'aria-current="true"')).toBe(1);
  expect(html).toMatch(/aria-current="true"[^>]*>(?:(?!<\/tr>)[\s\S])*Main/);   // the mark is on the row of Main
  expect(html).toContain('href="/allocation?basis=INVESTED&amp;account=acc-1&amp;all=1"');
  expect(html).toContain('href="/allocation?basis=MARKET&amp;account=acc-3&amp;all=1"');
  // By invested amount, the note about the part of an account is next to the total of the account, one time.
  const invested = allocationView(sampleAllocationPortfolio, { basis: "INVESTED", accountId: "acc-1" }).html;
  expect(invested).toContain("This account shows its part, by quantity, of the invested amount of each asset. It is not the amount that you paid in this account.");
  expect(invested).not.toContain("An account shows its part");
  // An account with no holding, and an account that holds only a position with no price.
  expect(count(allocationView(sampleAllocationPortfolio, { basis: "INVESTED", accountId: "acc-4" }).html, "This account holds no position.")).toBe(2);
  const vault = allocationView(sampleAllocationPortfolio, { basis: "MARKET", accountId: "acc-3" });
  expect(count(vault.html, "No position of this view has a price.")).toBe(2);
  expect(vault.sections).toBe(4); expect(count(vault.html, "<svg")).toBe(1);
});

test("Allocation: a list shows seven rows and the row Other, and See all shows each row", () => {
  const twelve = allocationView(samplePortfolioOf(12), { basis: "MARKET" });
  const assets = blockOf(twelve.html, "by-asset");
  expect(count(assets, 'data-row="allocation"')).toBe(8); expect(count(assets, "data-slice")).toBe(8);
  expect(assets).toMatch(/Other[\s\S]*5 more[\s\S]*41\.7%[\s\S]*1,500\.00/);     // 5 of 12 equal positions of 300
  expect(assets).toMatch(/<a[^>]*href="\/allocation\?basis=MARKET&amp;all=1#by-asset"[^>]*>See all<\/a>/);
  const all = blockOf(allocationView(samplePortfolioOf(12), { basis: "MARKET" }, true).html, "by-asset");
  expect(count(all, 'data-row="allocation"')).toBe(12); expect(count(all, "data-slice")).toBe(8);
  expect(all).not.toContain("5 more"); expect(all).not.toContain("See all");
  const eight = blockOf(allocationView(samplePortfolioOf(8), { basis: "MARKET" }).html, "by-asset");
  expect(count(eight, 'data-row="allocation"')).toBe(8); expect(eight).not.toContain("Other");
  // Nine positions with no price: the sentence gives the count, not a list of nine symbols.
  const nine = samplePortfolioOf(9);
  const noPrice = allocationView({ ...nine, positions: nine.positions.map((p) => ({ ...p, price: null, marketValue: null })) }, { basis: "INVESTED" });
  expect(noPrice.html).toContain("9 positions have no price. "); expect(noPrice.html).not.toContain("no price:");
});

test("Allocation: no position, and a position that no account holds", () => {
  const empty = renderView(<AllocationView allocation={computeAllocation(emptyPortfolio, [], {})} showAll={false} display={sampleDisplay} />);
  expect(empty.sections).toBe(1);
  expect(empty.html).toContain("No positions yet"); expect(empty.html).toContain('href="/settings#connect"');
  expect(empty.html).not.toContain("<svg"); expect(empty.html).not.toContain("Market value");
  // A sale in an account that does not hold the asset: the position is in no account.
  const oversold = positionOf("BTC", { byAccount: [{ accountId: "acc-1", accountName: "Main", quantity: "2.5" }, { accountId: "acc-2", accountName: "Broker", quantity: "-0.5" }] });
  const { html } = allocationView({ ...samplePortfolio, positions: [oversold] }, { basis: "MARKET" });
  expect(html).toContain("The tracker cannot say which account holds BTC: an account sold more than it bought.");
  expect(html).toContain("If you moved the asset between accounts, this version cannot record that. The totals stay correct.");
  expect(blockOf(html, "by-account")).toMatch(/Not assigned[\s\S]*100\.0%/);
  expect(count(blockOf(html, "by-account"), "—")).toBe(4);                        // Main and the broker account: unknown, not 0
  const ofMain = allocationView({ ...samplePortfolio, positions: [oversold] }, { basis: "MARKET", accountId: "acc-1" });
  expect(count(ofMain.html, "No position is assigned to this account.")).toBe(2);
  // An empty account has the value 0, not unknown: it holds no position, even if a position is unassigned.
  const ofEmpty = allocationView({ ...samplePortfolio, positions: [oversold] }, { basis: "MARKET", accountId: "acc-4" });
  expect(count(ofEmpty.html, "This account holds no position.")).toBe(2);
  expect(ofEmpty.html).not.toContain("No position is assigned to this account.");
  expect(html).not.toContain("account=UNASSIGNED");
});

// The position page does not exist: the asset dialog shows one asset. A link to the old route gives a not-found page.
test("no page and no component links to the position route", () => {
  expect(existsSync("src/app/(app)/positions")).toBe(false);
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? files(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
  for (const file of [...files("src/app"), ...files("src/components")]) expect(readFileSync(file, "utf8"), file).not.toContain("/positions");
});

test("no view imports an action", () => {
  const dir = "src/components/views";
  for (const file of readdirSync(dir)) expect(readFileSync(`${dir}/${file}`, "utf8"), file).not.toMatch(/@\/app\/actions/);
});
