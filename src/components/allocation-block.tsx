import type { ReactNode } from "react";
import type { AllocationGroup, AllocationRow } from "@/core";
import { Donut, MAX_SLICES, dotClass } from "./donut";
import { Num, toNum } from "./num";

const cell = "px-2 py-2.5 first:rounded-l-md first:pl-3 last:rounded-r-md last:pr-3";
const hover = "transition-colors duration-100 group-hover:bg-bg-subtle";
const head = "type-caption px-2 pb-1.5 font-normal text-ink-muted first:pl-3 last:pr-3";

// One list of the allocation with its donut (STYLE.md 14.3). The rows are in the sequence of the core: the
// largest value first. The list is the text alternative of the donut.
export function AllocationBlock({ label, column, valueColumn, group, showAll, stacked = false, locale, first, second, selectedKey }: {
  label: string;                                    // the accessible name of the donut
  column: string;                                   // the header of the first column
  valueColumn: string;                              // the header of the value column, with the currency
  group: AllocationGroup;
  showAll: boolean;                                 // each row, not seven rows and the row Other
  stacked?: boolean;                                // the donut above the list, for two blocks side by side
  locale: string;
  first: (row: AllocationRow) => ReactNode;         // the first line of a row
  second: (row: AllocationRow) => string | null;    // the second line of a row, as plain text
  selectedKey?: string;                             // the key of the row that is selected
}) {
  const other = group.other;
  // With the row Other, the donut and the short list show the rows before it.
  const top = other ? group.rows.slice(0, MAX_SLICES - 1) : group.rows;
  const rows = showAll ? group.rows : top;
  const weights = [...top.map((r) => r.weight), ...(other ? [other.weight] : [])];
  const dot = (index: number, weight: string | null) => <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dotClass(index, weight)}`} />;
  const numbers = (weight: string | null, value: string | null, tone: string) => (
    <>
      <td className={`${cell} ${tone} type-num text-right text-ink`}><Num value={toNum(weight)} kind="weight" locale={locale} /></td>
      <td className={`${cell} ${tone} type-num text-right text-ink-muted max-sm:hidden`}><Num value={toNum(value)} kind="money" locale={locale} /></td>
    </>
  );
  return (
    <div className={stacked ? "flex flex-col gap-6" : "flex flex-wrap items-start gap-6"}>
      <Donut label={label} weights={weights} />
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
              const selected = row.key === selectedKey;
              const tone = selected ? "bg-selection" : hover;
              const text = second(row);
              return (
                <tr key={row.key} data-row="allocation" aria-current={selected ? "true" : undefined} className="group">
                  <td className={`${cell} ${tone}`}>
                    <div className="flex items-center gap-2">{dot(i, row.weight)}{first(row)}</div>
                    {text !== null && <div className="type-small max-w-64 truncate text-ink-muted" title={text}>{text}</div>}
                  </td>
                  {numbers(row.weight, row.value, tone)}
                </tr>
              );
            })}
            {other && !showAll && (
              <tr data-row="allocation" className="group">
                <td className={`${cell} ${hover}`}>
                  <div className="flex items-center gap-2">{dot(MAX_SLICES - 1, other.weight)}<span className="text-ink">Other</span></div>
                  <div className="type-small text-ink-muted">{other.count} more</div>
                </td>
                {numbers(other.weight, other.value, hover)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
