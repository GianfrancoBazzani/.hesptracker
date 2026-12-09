import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Chart } from "@/components/chart";
import { count, emptySeries, sampleSeries } from "../fixtures/views";

test("the chart shows each time label once, under its point", () => {
  const html = renderToStaticMarkup(<Chart series={sampleSeries} label="Chart" locale="en-US" />);   // 4 points
  expect(count(html, "Dec 1<")).toBe(1);
  expect(count(html, "absolute top-2")).toBe(4);
  expect(html).toContain("left:33.33");                                                                // the second of 4 points
  const one = renderToStaticMarkup(<Chart series={{ ...sampleSeries, points: sampleSeries.points.slice(0, 1) }} label="Chart" locale="en-US" />);
  expect(count(one, "absolute top-2")).toBe(1);
});

test("the chart shows the low, the high, and the change of the period that the core gives", () => {
  const html = renderToStaticMarkup(<Chart series={sampleSeries} label="Chart" locale="en-US" />);
  expect(html).toMatch(/Low <span[^>]*>1,180,000\.00</);
  expect(html).toMatch(/High <span[^>]*>1,284,330\.12</);
  expect(html).toMatch(/Change <span[^>]*text-up[^>]*>\+7\.03%</);
  // A series of one day has no line: a dot shows its value.
  const one = renderToStaticMarkup(<Chart series={{ ...sampleSeries, points: sampleSeries.points.slice(0, 1) }} label="Chart" locale="en-US" />);
  expect(count(one, "<path")).toBe(0);
  expect(count(one, "rounded-full bg-slice-1")).toBe(1);
  // With no point, the chart shows no figure of a period.
  const none = renderToStaticMarkup(<Chart series={emptySeries} label="Chart" locale="en-US" />);
  expect(none).not.toContain("Low");
  expect(none).toContain("No data for this period");
});
