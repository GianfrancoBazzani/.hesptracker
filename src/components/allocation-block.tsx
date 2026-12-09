"use client";
import Link from "next/link";
import { useState } from "react";
import type { AllocationGroup } from "@/core";
import { Donut, MAX_SLICES, dotClass, sliceFill, type DonutSlice } from "./donut";
import { Num, toNum } from "./num";

const cell = "px-2 py-2.5 align-middle transition-colors duration-100 first:rounded-l-md first:pl-3 last:rounded-r-md last:pr-3";
const head = "type-caption px-2 pb-1.5 font-normal text-ink-muted first:pl-3 last:pr-3";

const OTHER = "__other__";   // the key of the row Other and of its slice

export type AllocationBlockItem = {
  key: string;
  label: string;
  detail: string | null;
  weight: string | null;
  value: string | null;
  href?: string;
  monoLabel?: boolean;         // the label is a ticker symbol
  inspectable?: boolean;       // a click on the row or on its slice calls onInspect
};

// The width of the fill of a weight bar. The exception of the chart line (STYLE.md 14.1): this number is
// geometry, and it does not show as text.
function barWidth(weight: string): string {
  return `${Math.min(100, Math.max(2, Number(weight)))}%`;
}

// One list of the allocation with its donut (STYLE.md 13.3, 14.3). The pointer or the focus on a row makes
// its slice active, and the pointer on a slice marks its row. One state holds the key of that row, so the
// ring, its center, and the list always agree.
export function AllocationBlock({
  label, column, valueColumn, items, other, showAll, stacked = false, locale, selectedKey, rest, onInspect,
}: {
  label: string;                                    // the accessible name of the donut
  column: string;                                   // the header of the first column
  valueColumn: string;                              // the header of the value column, with the currency
  items: AllocationBlockItem[];
  other: AllocationGroup["other"];
  showAll: boolean;                                 // each row, not seven rows and the row Other
  stacked?: boolean;                                // the donut above the list, for two blocks side by side
  locale: string;
  selectedKey?: string;                             // the key of the row that is selected
  rest?: { count: number; caption: string };        // the center of the donut with no active slice
  onInspect?: (key: string) => void;
}) {
  const [active, setActive] = useState<string | null>(null);

  // With the row Other, the donut and the short list show the rows before it.
  const top = items.slice(0, other ? MAX_SLICES - 1 : MAX_SLICES);
  const slices: DonutSlice[] = top.map((item) => ({
    key: item.key, label: item.label, weight: item.weight, value: item.value, mono: item.monoLabel, selectable: item.inspectable,
  }));
  if (other) slices.push({ key: OTHER, label: "Other", weight: other.weight, value: other.value });
  const rows: AllocationBlockItem[] = showAll || !other
    ? items
    : [...top, { key: OTHER, label: "Other", detail: `${other.count} more`, weight: other.weight, value: other.value }];

  // A row after the rows of the donut is a part of the slice Other.
  const inOther = (index: number) => other !== null && index >= top.length;
  const activeIndex = rows.findIndex((row) => row.key === active);
  const activeSlice = activeIndex === -1 ? active : inOther(activeIndex) ? OTHER : active;

  return (
    <div className={stacked ? "flex flex-col gap-6" : "flex flex-wrap items-center gap-8"}>
      <div className={stacked ? "flex justify-center py-2" : "py-1"}>
        <Donut label={label} slices={slices} active={activeSlice} onActive={setActive} onSelect={onInspect} rest={rest} locale={locale} />
      </div>
      <div className="min-w-[260px] flex-1">
        <table className="-mx-3 w-[calc(100%+24px)] border-separate [border-spacing:0_2px]">
          <thead>
            <tr>
              <th scope="col" className={`${head} w-full text-left`}>{column}</th>
              <th scope="col" className={`${head} text-right text-ink`}>Weight</th>
              <th scope="col" className={`${head} text-right max-sm:hidden`}>{valueColumn}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const slice = Math.min(i, MAX_SLICES - 1);
              const selected = row.key === selectedKey;
              // The pointer on the slice Other marks each row that is a part of it.
              const marked = row.key === active || (active === OTHER && inOther(i));
              const tone = selected ? "bg-selection" : marked ? "bg-bg-subtle" : "";
              const inspect = row.inspectable && onInspect ? () => onInspect(row.key) : undefined;
              const labelClass = `${row.monoLabel ? "type-num-strong" : ""} text-ink`;
              return (
                <tr
                  key={row.key}
                  data-row="allocation"
                  aria-current={selected ? "true" : undefined}
                  onPointerEnter={() => setActive(row.key)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(row.key)}
                  onBlur={() => setActive(null)}
                  onClick={inspect}
                  className={inspect ? "cursor-pointer" : undefined}
                >
                  <td className={`${cell} ${tone}`}>
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dotClass(slice, row.weight)}`} />
                      {row.href ? (
                        <Link
                          href={row.href}
                          className={labelClass}
                          aria-haspopup={inspect ? "dialog" : undefined}
                          // A plain click opens the dialog. A click with a modifier key follows the link, for a new tab.
                          onClick={inspect && ((e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return e.stopPropagation();
                            e.preventDefault();
                          })}
                        >
                          {row.label}
                        </Link>
                      ) : (
                        <span className={labelClass}>{row.label}</span>
                      )}
                    </div>
                    {row.detail !== null && (
                      <div className="type-small max-w-64 truncate pl-[18px] text-ink-muted" title={row.detail}>{row.detail}</div>
                    )}
                  </td>
                  <td className={`${cell} ${tone} type-num text-right text-ink`}>
                    <span className="inline-flex items-center gap-3">
                      {row.weight !== null && Number(row.weight) > 0 && (
                        <span aria-hidden="true" className="block h-1 w-14 overflow-hidden rounded-full bg-line max-sm:hidden">
                          <span className={`block h-full rounded-full ${sliceFill(slice)}`} style={{ width: barWidth(row.weight) }} />
                        </span>
                      )}
                      <span className="min-w-[6ch] text-right"><Num value={toNum(row.weight)} kind="weight" locale={locale} /></span>
                    </span>
                  </td>
                  <td className={`${cell} ${tone} type-num text-right text-ink-muted max-sm:hidden`}>
                    <Num value={toNum(row.value)} kind="money" locale={locale} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
