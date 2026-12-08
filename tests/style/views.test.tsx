import { expect, test } from "vitest";
import { ConsentView } from "@/components/views/consent-view";
import { SignInView } from "@/components/views/sign-in-view";
import { HoldingsView } from "@/components/views/holdings-view";
import { OverviewView } from "@/components/views/overview-view";
import {
  count, emptyPortfolio, emptySeries, noop, renderView, sampleActivity, sampleDisplay, samplePortfolio,
  samplePortfolioNoPrice, samplePortfolioOf, sampleSeries,
} from "../fixtures/views";

test("Sign-in and Consent: one primary button, the client name as plain text", () => {
  for (const el of [<SignInView key="s" onSignIn={noop} />, <ConsentView key="c" clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />]) {
    const v = renderView(el); expect(v.sections).toBeLessThanOrEqual(4); expect(v.primaries).toBe(1);
  }
  expect(renderView(<ConsentView clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />).html).toContain("Claude &lt;b&gt;Code&lt;/b&gt;");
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
  expect(np.html).toContain("Changed by an agent. Not reviewed yet.");
});
