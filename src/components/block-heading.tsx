import Link from "next/link";

// Block heading (STYLE.md 11.6). `id` is the target of `aria-labelledby` of the section.
export function BlockHeading({ id, title, count, link }: {
  id: string; title: string; count?: number; link?: { href: string; label: string };
}) {
  return (
    <div className="flex items-baseline gap-2 pb-2">
      <h2 id={id} className="type-heading text-ink">{title}</h2>
      {count !== undefined && <span className="type-small text-ink-muted">{count}</span>}
      {link && <Link href={link.href} className="type-small ml-auto text-ink-muted transition-colors duration-100 hover:text-ink">{link.label}</Link>}
    </div>
  );
}
