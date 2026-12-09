"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "./button";
import { openPalette, pages } from "./command-palette";
import { Logo } from "./logo";

function current(pathname: string, href: string) {
  return href === "/" ? pathname === "/" || pathname.startsWith("/holdings") || pathname.startsWith("/positions") : pathname.startsWith(href);
}

function NavLinks({ pathname }: { pathname: string }) {
  return pages.map((p) => (
    <Link key={p.href} href={p.href} aria-current={current(pathname, p.href) ? "page" : undefined}
      className={`transition-colors duration-100 hover:text-ink ${current(pathname, p.href) ? "text-ink" : "text-ink-muted"}`}>
      {p.label}
    </Link>
  ));
}

// Header (STYLE.md 11.14). Below 1024px the links are in a bottom bar (STYLE.md 7.4). The theme control is in the settings, not here.
export function Header() {
  const pathname = usePathname();
  return (
    <>
      <header className="flex h-[72px] items-center gap-6 border-b border-line">
        <Link href="/" aria-label=".hespTracker"><Logo /></Link>
        <nav aria-label="Main" className="type-body flex gap-6 max-lg:hidden"><NavLinks pathname={pathname} /></nav>
        <Button variant="quiet" onClick={openPalette} className="ml-auto justify-between sm:min-w-[240px]">
          Search
          <kbd className="type-num-sm rounded-xs bg-bg-subtle px-1.5 text-[11px] max-sm:hidden">⌘K</kbd>
        </Button>
      </header>
      <nav aria-label="Main" className="type-body fixed inset-x-0 bottom-0 flex h-14 items-center justify-around border-t border-line bg-bg lg:hidden">
        <NavLinks pathname={pathname} />
      </nav>
    </>
  );
}
