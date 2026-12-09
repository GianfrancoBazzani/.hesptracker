import { useId } from "react";

// Field (STYLE.md 11.5): the label above, the unit inside on the right, the error below.
export function Field({ label, name, error, unit, numeric = false, className = "", ...props }:
  React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; error?: string; unit?: string; numeric?: boolean }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="type-small text-ink-muted">{label}</label>
      <div className={`h-control flex items-center gap-2 rounded-md border bg-raised px-3 focus-within:border-accent focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent-wash has-[:disabled]:opacity-40 ${error ? "border-down" : "border-control"}`}>
        <input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
          className={`min-w-0 flex-1 bg-transparent text-ink outline-none disabled:cursor-not-allowed ${numeric ? "type-num text-right" : "type-body"}`} {...props} />
        {unit && <span className="type-num text-ink-muted">{unit}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} className="type-caption text-down"><span aria-hidden="true">✕</span> {error}</p>
      )}
    </div>
  );
}
