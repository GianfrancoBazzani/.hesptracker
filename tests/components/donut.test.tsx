import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Donut, dotClass, sliceFill, type DonutSlice } from "@/components/donut";
import { count } from "../fixtures/views";

const slicesOf = (weights: (string | null)[]): DonutSlice[] => weights.map((weight, i) => ({ key: `k${i}`, label: `L${i}`, weight, value: null }));

// Each slice as [length of the arc, rest of the circle, start], in parts of 100.
function arcs(weights: (string | null)[]): number[][] {
  const html = renderToStaticMarkup(<Donut label="Chart" slices={slicesOf(weights)} />);
  return [...html.matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)].map((m) => m.slice(1).map(Number));
}

test("the donut draws each weight as an arc, from the top, with a gap of 2px", () => {
  const html = renderToStaticMarkup(<Donut label="Chart of the allocation by asset" slices={slicesOf(["50", "30", "20"])} />);
  expect(html).toContain('role="img"'); expect(html).toContain('aria-label="Chart of the allocation by asset"');
  expect(html).toContain("stroke-slice-1"); expect(html).toContain("stroke-slice-2"); expect(html).toContain("stroke-slice-3");
  const drawn = arcs(["50", "30", "20"]);
  expect(drawn.map((s) => s[2])).toEqual([0, -50, -80]);             // each slice starts where the slice before it ends
  // The ring is 176px wide and its active stroke is 28px: the radius of its center line is 74px, and its
  // circumference is 464.96px. Thus 2px are 0.4301 of 100 parts, and the arc of 50 parts has the length 49.5699.
  expect(drawn[0][0]).toBeCloseTo(49.57, 3); expect(drawn[1][0]).toBeCloseTo(29.57, 3); expect(drawn[2][0]).toBeCloseTo(19.57, 3);
  for (const [length, rest] of drawn) expect(length + rest).toBeCloseTo(100, 9);
});

test("the donut has a maximum of eight slices, and no slice for a weight that is absent or 0", () => {
  expect(arcs(["20", "15", "13", "12", "10", "9", "8", "7", "4", "2"])).toHaveLength(8);
  expect(arcs(["60", null, "0", "40"]).map((s) => s[2])).toEqual([0, -60]);
  expect(arcs(["100", "0", null])).toEqual([[100, 0, 0]]);          // one slice is the full ring, with no gap
  expect(arcs(["99.9", "0.1"])[1]).toEqual([0.25, 99.75, -99.9]);   // a slice smaller than the gap is a short line, not a negative length
  const empty = renderToStaticMarkup(<Donut label="Chart" slices={slicesOf([null, "0"])} />);
  expect(count(empty, "data-slice")).toBe(0); expect(empty).toContain("stroke-bg-subtle");   // the empty ring
  expect(renderToStaticMarkup(<Donut label="Chart" slices={slicesOf(["100"])} />)).not.toContain("stroke-bg-subtle");
});

test("the center is empty at rest, and shows the label, the weight, and the full value of the active slice", () => {
  const slices: DonutSlice[] = [
    { key: "asset-VT", label: "VT", weight: "60", value: "600000", mono: true },
    { key: "asset-BTC", label: "BTC", weight: "40", value: "400000", mono: true },
    { key: "asset-GOLD", label: "GOLD", weight: null, value: null, mono: true },
  ];
  // The center is the one element of the donut that is hidden from a screen reader.
  const center = (html: string) => /aria-hidden="true"[^>]*>(.*)<\/div><\/div>$/.exec(html)?.[1];
  const resting = renderToStaticMarkup(<Donut label="Chart" slices={slices} />);
  expect(center(resting)).toBe("");                                   // no number shows two times: the heading has the count
  expect(count(resting, 'stroke-width="22"')).toBe(2);

  const active = renderToStaticMarkup(<Donut label="Chart" slices={slices} active="asset-VT" />);
  expect(active).toContain(">VT<"); expect(active).toContain("60.0%");
  expect(active).toContain("600,000.00");                             // the full number: no abbreviation (STYLE.md 5.4)
  // Only the active slice is thicker. Amber is not a mark of the pointer (STYLE.md 3.5).
  expect(count(active, 'stroke-width="28"')).toBe(1); expect(count(active, 'stroke-width="22"')).toBe(1);
  expect(active).not.toContain("accent");

  // A row with no slice has no active state in the ring: the center stays empty.
  const none = renderToStaticMarkup(<Donut label="Chart" slices={slices} active="asset-GOLD" />);
  expect(center(none)).toBe(""); expect(none).not.toContain('stroke-width="28"');
});

test("the dot and the bar of a row have the fill of its slice, and a row with no slice has no dot", () => {
  expect(dotClass(0, "40")).toBe("bg-slice-1");
  expect(dotClass(7, "1")).toBe("bg-slice-8"); expect(dotClass(11, "1")).toBe("bg-slice-8");   // the rows of the slice Other
  expect(dotClass(0, "0")).toBe("invisible"); expect(dotClass(0, null)).toBe("invisible");
  expect(sliceFill(0)).toBe("bg-slice-1"); expect(sliceFill(9)).toBe("bg-slice-8");
});
