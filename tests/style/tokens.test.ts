import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The body of the first CSS block whose selector is exactly `selector`.
function block(css: string, selector: string): string {
  const start = css.indexOf(selector + " {");
  if (start < 0) return "";
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
}

function customProperties(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The WCAG 2 contrast ratio of two hex colors.
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("the two themes define the same tokens and meet the contrast rules", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const dark = customProperties(block(css, ':root,\n[data-theme="dark"]'));
  const light = customProperties(block(css, '[data-theme="light"]'));
  expect(Object.keys(dark).length).toBeGreaterThan(0);
  expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
  const text = ["ink", "ink-muted", "accent-ink", "agent", "up", "down"];
  const surfaces = ["bg", "bg-subtle", "raised", "hover", "agent-wash", "accent-wash"];
  for (const theme of [dark, light]) {
    for (const fg of text) for (const s of surfaces) expect(contrast(theme[fg], theme[s]), `${fg} on ${s}`).toBeGreaterThanOrEqual(4.5);
    for (const s of surfaces) expect(contrast(theme["control"], theme[s]), `control on ${s}`).toBeGreaterThanOrEqual(3);
    for (const [fg, bg] of [["on-accent", "accent"], ["on-accent", "accent-hover"], ["up", "up-wash"], ["down", "down-wash"],
      ["ink", "selection"], ["ink-muted", "selection"], ["ink", "up-flash"], ["ink", "down-flash"]]) expect(contrast(theme[fg], theme[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(dark["ink"], dark["bg"])).toBeCloseTo(16.27, 1);
});
