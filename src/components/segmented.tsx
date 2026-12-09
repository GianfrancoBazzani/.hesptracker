import Link from "next/link";

// Segmented control (STYLE.md 11.3). Options with `href` are links. With `name`, it is a form field of radio
// inputs. With `onChange`, the options are buttons that change a state of the page with no navigation.
type Option = { value: string; label: string; href?: string };

const option = "h-option inline-flex items-center rounded-sm px-2.5 transition-colors duration-100";
const active = "bg-raised text-ink";
const inactive = "text-ink-muted hover:text-ink";

export function Segmented({ label, options, value, name, numeric = false, onChange }: {
  label: string; options: Option[]; value: string; name?: string; numeric?: boolean; onChange?: (value: string) => void;
}) {
  const type = numeric ? "type-num" : "type-button";
  return (
    <div role={name ? "radiogroup" : "group"} aria-label={label} className="inline-flex gap-0.5 rounded-md bg-bg-subtle p-[3px]">
      {options.map((o) =>
        name ? (
          <label key={o.value} className={`${type} ${option} cursor-pointer text-ink-muted hover:text-ink has-[:checked]:bg-raised has-[:checked]:text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === value} className="sr-only" />
            {o.label}
          </label>
        ) : onChange ? (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
            className={`${type} ${option} cursor-pointer ${o.value === value ? active : inactive}`}>
            {o.label}
          </button>
        ) : (
          <Link key={o.value} href={o.href ?? "#"} aria-current={o.value === value ? "page" : undefined}
            className={`${type} ${option} ${o.value === value ? active : inactive}`}>
            {o.label}
          </Link>
        ),
      )}
    </div>
  );
}
