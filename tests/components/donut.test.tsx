import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Donut, dotClass, sliceBarClass } from "@/components/donut";
import { count } from "../fixtures/views";

// Each slice as [length of the arc, rest of the circle, start], in parts of 100.
function slices(weights: (string | null)[]): number[][] {
  const html = renderToStaticMarkup(<Donut label="Chart" weights={weights} />);
  return [...html.matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)].map((m) => m.slice(1).map(Number));
}

test("the donut draws each weight as an arc, from the top, with a gap of 2px", () => {
  const html = renderToStaticMarkup(<Donut label="Chart of the allocation by asset" weights={["50", "30", "20"]} />);
  expect(html).toContain('role="img"'); expect(html).toContain('aria-label="Chart of the allocation by asset"');
  expect(html).toContain("stroke-slice-1");
  expect(html).toContain("stroke-slice-2");
  expect(html).toContain("stroke-slice-3");
  const drawn = slices(["50", "30", "20"]);
  expect(drawn.map((s) => s[2])).toEqual([0, -50, -80]);             // each slice starts where the slice before it ends
  // The ring is 176px wide with a hover stroke of 26px: the radius of its center line is 75px, and its
  // circumference is 471.24px. Thus 2px are 0.4244 of 100 parts, and the arc of 50 parts has length 49.5756.
  expect(drawn[0][0]).toBeCloseTo(49.576, 3); expect(drawn[1][0]).toBeCloseTo(29.576, 3); expect(drawn[2][0]).toBeCloseTo(19.576, 3);
  for (const [length, rest] of drawn) expect(length + rest).toBeCloseTo(100, 9);
});

test("the donut has a maximum of eight slices, and no slice for a weight that is absent or 0", () => {
  expect(slices(["20", "15", "13", "12", "10", "9", "8", "7", "4", "2"])).toHaveLength(8);
  expect(slices(["60", null, "0", "40"]).map((s) => s[2])).toEqual([0, -60]);
  expect(slices(["100", "0", null])).toEqual([[100, 0, 0]]);          // one slice is the full ring, with no gap
  expect(slices(["99.9", "0.1"])[1]).toEqual([0.25, 99.75, -99.9]);   // a slice smaller than the gap is a short line, not a negative length
  const empty = renderToStaticMarkup(<Donut label="Chart" weights={[null, "0"]} />);
  expect(count(empty, "data-slice")).toBe(0); expect(empty).toContain("stroke-bg-subtle");   // the empty ring
  expect(renderToStaticMarkup(<Donut label="Chart" weights={["100"]} />)).not.toContain("stroke-bg-subtle");
});

test("the donut center shows the resting count and switches to the active slice when hovered", () => {
  const items = [
    { key: "asset-VT", label: "VT", weight: "60", value: "600000", interactive: true },
    { key: "asset-BTC", label: "BTC", weight: "40", value: "400000", interactive: true },
  ];
  const resting = renderToStaticMarkup(<Donut label="Chart" slices={items} centerCount={2} centerCaption="assets" />);
  expect(resting).toContain(">2<");
  expect(resting).toContain(">assets<");
  expect(resting).not.toContain(">VT<");

  const hovered = renderToStaticMarkup(<Donut label="Chart" slices={items} activeIndex={0} centerCount={2} centerCaption="assets" />);
  expect(hovered).toContain(">VT<");
  expect(hovered).toContain("60.0%");
  expect(hovered).toContain("600.0K");
  expect(hovered).toContain("opacity-30"); // non-active slice dims softly
});

test("the dot and bar of a row use the warm gold slice token, and a row with no slice has no dot", () => {
  expect(dotClass(0, "40")).toBe("bg-slice-1");
  expect(dotClass(7, "1")).toBe("bg-slice-8"); expect(dotClass(11, "1")).toBe("bg-slice-8");   // the rows of the slice Other
  expect(dotClass(0, "0")).toBe("invisible"); expect(dotClass(0, null)).toBe("invisible");
  expect(sliceBarClass(0)).toBe("bg-slice-1");
  expect(sliceBarClass(9)).toBe("bg-slice-8");
});
