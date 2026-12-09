"use client";
import Link from "next/link";
import { useState } from "react";
import type { AllocationGroup } from "@/core";
import { Donut, MAX_SLICES, dotClass, sliceBarClass, type DonutSlice } from "./donut";
import { Num, toNum } from "./num";

const cell = "px-2 py-2.5 first:rounded-l-md first:pl-3 last:rounded-r-md last:pr-3";
const head = "type-caption px-2 pb-1.5 font-normal text-ink-muted first:pl-3 last:pr-3";

export type AllocationBlockItem = {
  key: string;
  label: string;
  detail: string | null;
  weight: string | null;
  value: string | null;
  href?: string;
  monoLabel?: boolean;
  inspectable?: boolean;
};

// One list of the allocation with its interactive donut (STYLE.md 13.3, 14.3). Hovering a slice highlights
// its row and updates the donut center readout; hovering a row highlights its slice. Clicking an inspectable
// asset row or slice opens the asset detail modal.
export function AllocationBlock({
  label,
  column,
  valueColumn,
  items,
  other,
  showAll,
  stacked = false,
  locale,
  selectedKey,
  centerCount,
  centerCaption,
  onInspect,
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
  centerCount?: number;
  centerCaption?: string;
  onInspect?: (key: string) => void;                // called when an inspectable asset row or slice is clicked
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  // With the row Other, the donut and the short list show the rows before it.
  const top = other ? items.slice(0, MAX_SLICES - 1) : items;
  const rows = showAll ? items : top;
  const donutSlices: DonutSlice[] = [
    ...top.slice(0, MAX_SLICES).map((r) => ({
      key: r.key,
      label: r.label,
      weight: r.weight,
      value: r.value,
      interactive: Boolean(r.inspectable && onInspect),
    })),
    ...(other ? [{ key: "__other__", label: "Other", weight: other.weight, value: other.value, interactive: false }] : []),
  ];

  const handleSelectSlice = (index: number) => {
    const slice = donutSlices[index];
    if (slice?.interactive && onInspect) onInspect(slice.key);
  };

  const dot = (index: number, weight: string | null) => (
    <span
      aria-hidden="true"
      className={`size-2 shrink-0 rounded-full ${dotClass(index, weight)}`}
    />
  );

  const weightBar = (index: number, weight: string | null) => {
    if (weight === null || Number(weight) <= 0) return null;
    const pct = Math.min(100, Math.max(2, Number(weight)));
    return (
      <span aria-hidden="true" className="mt-1 block h-1 w-14 overflow-hidden rounded-full bg-line ml-auto max-sm:hidden">
        <span className={`block h-full rounded-full ${sliceBarClass(index)}`} style={{ width: `${pct}%` }} />
      </span>
    );
  };

  const numbers = (sliceIdx: number, weight: string | null, value: string | null, tone: string, isActive: boolean) => (
    <>
      <td className={`${cell} ${tone} type-num text-right align-middle ${isActive ? "text-accent-ink" : "text-ink"}`}>
        <Num value={toNum(weight)} kind="weight" locale={locale} />
        {weightBar(sliceIdx, weight)}
      </td>
      <td className={`${cell} ${tone} type-num text-right align-middle text-ink-muted max-sm:hidden`}>
        <Num value={toNum(value)} kind="money" locale={locale} />
      </td>
    </>
  );

  return (
    <div className={stacked ? "flex flex-col gap-6" : "flex flex-wrap items-center gap-8"}>
      <div className={stacked ? "flex justify-center py-2" : "py-1"}>
        <Donut
          label={label}
          slices={donutSlices}
          activeIndex={hovered}
          onHover={setHovered}
          onSelect={onInspect ? handleSelectSlice : undefined}
          centerCount={centerCount}
          centerCaption={centerCaption}
          locale={locale}
        />
      </div>
      <div className="min-w-[260px] flex-1">
        <table className="-mx-3 w-[calc(100%+24px)] border-separate [border-spacing:0_2px]">
          <thead>
            <tr>
              <th scope="col" className={`${head} text-left`}>{column}</th>
              <th scope="col" className={`${head} text-right text-ink`}>Weight</th>
              <th scope="col" className={`${head} text-right max-sm:hidden`}>{valueColumn}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const sliceIdx = Math.min(i, MAX_SLICES - 1);
              const selected = row.key === selectedKey;
              const isHovered = hovered === sliceIdx && (!showAll || i < MAX_SLICES - 1 || !other);
              const tone = selected
                ? "bg-selection"
                : isHovered
                  ? "bg-bg-subtle"
                  : "transition-colors duration-100 group-hover:bg-bg-subtle";
              const clickable = Boolean(row.inspectable && onInspect);
              const labelClass = `${row.monoLabel ? "type-num-strong" : ""} ${clickable && isHovered ? "text-accent-ink" : "text-ink"} transition-colors duration-100`;

              return (
                <tr
                  key={row.key}
                  data-row="allocation"
                  aria-current={selected ? "true" : undefined}
                  onPointerEnter={() => setHovered(row.weight !== null && Number(row.weight) > 0 ? sliceIdx : null)}
                  onPointerLeave={() => setHovered(null)}
                  onClick={clickable ? () => onInspect?.(row.key) : undefined}
                  className={`group ${clickable ? "cursor-pointer" : ""}`}
                >
                  <td className={`${cell} ${tone}`}>
                    <div className="flex items-center gap-2.5">
                      {dot(sliceIdx, row.weight)}
                      {row.href ? (
                        <Link
                          href={row.href}
                          className={labelClass}
                          onClick={
                            clickable
                              ? (e) => {
                                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onInspect?.(row.key);
                                  }
                                }
                              : undefined
                          }
                        >
                          {row.label}
                        </Link>
                      ) : (
                        <span className={labelClass}>{row.label}</span>
                      )}
                    </div>
                    {row.detail !== null && (
                      <div className="type-small max-w-64 truncate pl-[18px] text-ink-muted" title={row.detail}>
                        {row.detail}
                      </div>
                    )}
                  </td>
                  {numbers(sliceIdx, row.weight, row.value, tone, isHovered)}
                </tr>
              );
            })}
            {other && !showAll && (
              <tr
                data-row="allocation"
                onPointerEnter={() => setHovered(MAX_SLICES - 1)}
                onPointerLeave={() => setHovered(null)}
                className="group"
              >
                <td className={`${cell} ${hovered === MAX_SLICES - 1 ? "bg-bg-subtle" : "transition-colors duration-100 group-hover:bg-bg-subtle"}`}>
                  <div className="flex items-center gap-2.5">
                    {dot(MAX_SLICES - 1, other.weight)}
                    <span className="text-ink">Other</span>
                  </div>
                  <div className="type-small pl-[18px] text-ink-muted">{other.count} more</div>
                </td>
                {numbers(
                  MAX_SLICES - 1,
                  other.weight,
                  other.value,
                  hovered === MAX_SLICES - 1 ? "bg-bg-subtle" : "transition-colors duration-100 group-hover:bg-bg-subtle",
                  hovered === MAX_SLICES - 1,
                )}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
