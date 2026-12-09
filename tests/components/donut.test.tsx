import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Donut, dotClass } from "@/components/donut";
import { count } from "../fixtures/views";

// Each slice as [length of the arc, rest of the circle, start], in parts of 100.
function slices(weights: (string | null)[]): number[][] {
  const html = renderToStaticMarkup(<Donut label="Chart" weights={weights} />);
  return [...html.matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)].map((m) => m.slice(1).map(Number));
}

test("the donut draws each weight as an arc, from the top, with a gap of 2px", () => {
  const html = renderToStaticMarkup(<Donut label="Chart of the allocation by asset" weights={["50", "30", "20"]} />);
  expect(html).toContain('role="img"'); expect(html).toContain('aria-label="Chart of the allocation by asset"');
  const drawn = slices(["50", "30", "20"]);
  expect(drawn.map((s) => s[2])).toEqual([0, -50, -80]);             // each slice starts where the slice before it ends
  // The ring is 160px wide and 24px thick: the radius of its center line is 68px, and its length is 427.26px.
  // Thus 2px are 0.468 of the 100 parts of the circle, and the arc of 50 parts has the length 49.532.
  expect(drawn[0][0]).toBeCloseTo(49.532, 3); expect(drawn[1][0]).toBeCloseTo(29.532, 3); expect(drawn[2][0]).toBeCloseTo(19.532, 3);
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

test("the dot of a row has the tint of its slice, and a row with no slice has no dot", () => {
  expect(dotClass(0, "40")).toBe("bg-ink");
  expect(dotClass(7, "1")).toBe("bg-ink/28"); expect(dotClass(11, "1")).toBe("bg-ink/28");   // the rows of the slice Other
  expect(dotClass(0, "0")).toBe("invisible"); expect(dotClass(0, null)).toBe("invisible");
});
