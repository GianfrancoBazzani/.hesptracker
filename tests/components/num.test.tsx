import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ChangePill, Num, toNum } from "@/components/num";
import { RelTime } from "@/components/rel-time";

const html = (el: ReactElement) => renderToStaticMarkup(el);

test("Num, ChangePill, and RelTime format by the rules of STYLE.md section 5", () => {
  expect(html(<Num value={236028} kind="money" />)).toContain("236,028.00");
  expect(html(<Num value={-2.31} kind="pct" change />)).toContain("−2.31%");
  expect(html(<Num value={-2.31} kind="pct" change />)).toContain("text-down");
  expect(html(<Num value={0.84} kind="pct" change />)).toContain("+0.84%");
  expect(html(<Num value={0} kind="pct" change />)).toContain("text-ink-muted");
  expect(html(<Num value={0.04213} kind="price" />)).toContain("0.04213");
  expect(html(<Num value={0.8125} kind="crypto" />)).toContain("0.8125");
  expect(html(<Num value={null} kind="money" />)).toContain("—");
  expect(toNum(null)).toBeNull(); expect(toNum("1284330.12")).toBe(1284330.12);
  expect(html(<ChangePill value={0.84} />)).toMatch(/bg-up-wash.*▲.*\+0\.84%/s);
  expect(html(<ChangePill value={-0.42} />)).toMatch(/bg-down-wash.*▼.*−0\.42%/s);
  expect(html(<ChangePill value={-0.001} />)).not.toMatch(/wash|▼|−/);
  const madrid = { now: "2026-12-09T08:00:00.000Z", timeZone: "Europe/Madrid", locale: "en-US" };
  expect(html(<RelTime at="2026-12-08T23:30:00.000Z" display={madrid} full />)).toContain("2026-12-09 00:30");
  expect(html(<RelTime at="2026-12-09T07:58:00.000Z" display={madrid} />)).toContain("2m");
});
