import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { expect, test } from "vitest";
import { Hero } from "@/components/hero";
import { OverviewView } from "@/components/views/overview-view";
import { sampleDisplay, samplePortfolio, sampleSeries } from "../fixtures/views";

// A server view cannot give a function to a client component: Next.js stops the page with an error.
function heroProps(node: ReactNode): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(heroProps);
  if (!isValidElement(node)) return [];
  const el = node as ReactElement<Record<string, unknown>>;
  return [...(el.type === Hero ? [el.props] : []), ...heroProps(el.props.children as ReactNode)];
}

test("the server view gives the client Hero no function", () => {
  const props = heroProps(OverviewView({ portfolio: samplePortfolio, series: sampleSeries, period: "1M", activity: [], display: sampleDisplay }));
  expect(props).toHaveLength(1);
  for (const [key, value] of Object.entries(props[0])) expect(typeof value, key).not.toBe("function");
});

// AllocationView passes interactive callbacks to AllocationBlock and Donut; keeping AllocationView as a
// client component ensures no non-action callback crosses the server/client boundary. The holdings table and
// the command palette hold the state of the asset dialog that they open, thus they are client components too.
test("the components that open the asset dialog are client components", () => {
  for (const file of [
    "src/components/views/allocation-view.tsx",
    "src/components/holdings-table.tsx",
    "src/components/command-palette.tsx",
    "src/components/allocation-block.tsx",
    "src/components/donut.tsx",
    "src/components/asset-detail-modal.tsx",
    "src/components/asset-price-chart.tsx",
  ]) {
    expect(readFileSync(file, "utf8"), file).toMatch(/^\s*["']use client["']/);
  }
});
