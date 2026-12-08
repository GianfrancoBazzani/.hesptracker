import Link from "next/link";
import type { ReactNode } from "react";

// List (STYLE.md 11.7): two-line rows of 64px, no hairlines, a rounded hover. The list overhangs 12px (7.1 rule 4).
export function List({ children, label }: { children: ReactNode; label: string }) {
  return <ul aria-label={label} className="-mx-3 flex flex-col gap-0.5">{children}</ul>;
}

export function Row({ href, prefetch, first, second, right, ...rest }: React.LiHTMLAttributes<HTMLLIElement> & {
  href?: string; prefetch?: boolean; first: ReactNode; second?: ReactNode; right?: ReactNode;
}) {
  const body = (
    <>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">{first}</div>
        {second && <div className="type-small flex min-w-0 items-center gap-2 text-ink-muted">{second}</div>}
      </div>
      {right && <div className="type-num shrink-0 text-right">{right}</div>}
    </>
  );
  const row = "flex min-h-16 items-center gap-4 rounded-md px-3 py-2.5 transition-colors duration-100";
  return (
    <li {...rest}>
      {href
        ? <Link href={href} prefetch={prefetch} className={`${row} hover:bg-bg-subtle`}>{body}</Link>
        : <div className={row}>{body}</div>}
    </li>
  );
}
