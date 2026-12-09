import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { expect, test } from "vitest";
import { Hero } from "@/components/hero";
import { OverviewView } from "@/components/views/overview-view";
import { PositionPageView } from "@/components/views/position-page-view";
import { sampleDisplay, sampleOperations, samplePortfolio, samplePosition, sampleSeries } from "../fixtures/views";

// A server view cannot give a function to a client component: Next.js stops the page with an error.
function heroProps(node: ReactNode): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(heroProps);
  if (!isValidElement(node)) return [];
  const el = node as ReactElement<Record<string, unknown>>;
  return [...(el.type === Hero ? [el.props] : []), ...heroProps(el.props.children as ReactNode)];
}

test("the server views give the client Hero no function", () => {
  const trees = [
    OverviewView({ portfolio: samplePortfolio, series: sampleSeries, period: "1M", activity: [], display: sampleDisplay }),
    PositionPageView({ position: samplePosition, series: sampleSeries, period: "1M", operations: sampleOperations, hasMoreOperations: false, currency: "EUR", display: sampleDisplay }),
  ];
  for (const tree of trees) {
    const props = heroProps(tree);
    expect(props).toHaveLength(1);
    for (const [key, value] of Object.entries(props[0])) expect(typeof value, key).not.toBe("function");
  }
});

// AllocationView passes interactive callbacks to AllocationBlock and Donut; keeping AllocationView as a
// client component ensures no non-action callback crosses the server/client boundary.
test("the interactive allocation components share the client boundary", () => {
  for (const file of [
    "src/components/views/allocation-view.tsx",
    "src/components/allocation-block.tsx",
    "src/components/donut.tsx",
    "src/components/asset-detail-modal.tsx",
    "src/components/asset-price-chart.tsx",
  ]) {
    expect(readFileSync(file, "utf8"), file).toMatch(/^\s*["']use client["']/);
  }
});
