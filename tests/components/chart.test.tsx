import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Chart } from "@/components/chart";
import { count, sampleSeries } from "../fixtures/views";

test("the chart shows each time label once, under its point", () => {
  const html = renderToStaticMarkup(<Chart series={sampleSeries} label="Chart" locale="en-US" />);   // 4 points
  expect(count(html, "Dec 1<")).toBe(1);
  expect(count(html, "absolute top-2")).toBe(4);
  expect(html).toContain("left:33.33");                                                                // the second of 4 points
  const one = renderToStaticMarkup(<Chart series={{ ...sampleSeries, points: sampleSeries.points.slice(0, 1) }} label="Chart" locale="en-US" />);
  expect(count(one, "absolute top-2")).toBe(1);
});
