"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "./button";
import { openPalette } from "./command-palette";
import { ThemeSwitch } from "./theme-switch";

export const pages = [
  { href: "/", label: "Overview" },
  { href: "/activity", label: "Activity" },
  { href: "/agents", label: "Agents" },
  { href: "/settings", label: "Settings" },
];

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

// Header (STYLE.md 11.14). On a phone the links go to a bottom bar, and the theme switch is only in the settings.
export function Header() {
  const pathname = usePathname();
  return (
    <>
      <header className="flex h-[72px] items-center gap-6 border-b border-line">
        <Link href="/" className="type-logo text-ink">.hespTracker</Link>
        <nav aria-label="Main" className="type-body flex gap-6 max-sm:hidden"><NavLinks pathname={pathname} /></nav>
        <div className="ml-auto flex items-center gap-3">
          <div className="max-sm:hidden"><ThemeSwitch /></div>
          <Button variant="quiet" onClick={openPalette} className="justify-between sm:min-w-[240px]">
            Search
            <kbd className="type-num-sm rounded-xs bg-bg-subtle px-1.5 text-[11px] max-sm:hidden">⌘K</kbd>
          </Button>
        </div>
      </header>
      <nav aria-label="Main" className="type-body fixed inset-x-0 bottom-0 flex h-14 items-center justify-around border-t border-line bg-bg sm:hidden">
        <NavLinks pathname={pathname} />
      </nav>
    </>
  );
}
