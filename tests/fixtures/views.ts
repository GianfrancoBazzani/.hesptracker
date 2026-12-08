// Sample data for the tests of the views. It is not real portfolio data.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export function count(html: string, text: string): number {
  return html.split(text).length - 1;
}

export function renderView(el: ReactElement): { html: string; sections: number; primaries: number } {
  const html = renderToStaticMarkup(el);
  return { html, sections: count(html, "<section"), primaries: count(html, 'data-variant="primary"') };
}

export const noop = () => {};
export const noopAction = async () => ({ ok: true as const, data: undefined });
