import { Pill } from "./pill";

type NumKind = "money" | "price" | "qty" | "crypto" | "pct" | "weight";

type NumProps = {
  value: number | null | undefined;
  kind: NumKind;
  change?: boolean;     // sign and up/down color
  compact?: boolean;    // abbreviate ≥ 100,000. Phone only. Never for the hero or a proposal
  currency?: string;    // ISO code, only when it is not the base currency
  locale?: string;
  className?: string;
};

const MINUS = "−";

// A decimal string of the core to a number. Use it only in the call of <Num> or <ChangePill>.
export function toNum(value: string | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

export function qtyKind(assetClass: string): "crypto" | "qty" {
  return assetClass === "CRYPTO" ? "crypto" : "qty";
}

function options(kind: NumKind, abs: number): Intl.NumberFormatOptions {
  switch (kind) {
    case "money":  return { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    case "price":  return abs >= 1 || abs === 0
      ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : { minimumSignificantDigits: 4, maximumSignificantDigits: 4 };
    case "qty":    return { maximumFractionDigits: 4 };
    case "crypto": return { maximumFractionDigits: 8 };
    case "pct":    return { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    case "weight": return { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  }
}

function format(value: number, kind: NumKind, locale: string, compact: boolean): string {
  const abs = Math.abs(value);
  if (compact && abs >= 100_000 && (kind === "money" || kind === "qty")) {
    const units: [number, string, number][] = [[1e12, "T", 2], [1e9, "B", 2], [1e6, "M", 2], [1e3, "K", 1]];
    const [div, suffix, digits] = units.find(([d]) => abs >= d)!;
    return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
      .format(abs / div) + suffix;
  }
  return new Intl.NumberFormat(locale, options(kind, abs)).format(abs);
}

// The one place of the sign and zero logic (section 5.2). A value that rounds to zero has no sign.
function signed(value: number, kind: NumKind, locale: string, compact: boolean, change: boolean) {
  const body = format(value, kind, locale, compact);
  // The zero check reads the en-US form: a locale with its own digits (fa-IR, ar-EG) has no ASCII digit.
  const isZero = Number(format(value, kind, "en-US", compact).replace(/[^\d]/g, "")) === 0;
  const negative = value < 0 && !isZero;
  const sign = change ? (isZero ? "" : negative ? MINUS : "+") : negative ? MINUS : "";
  const direction: "up" | "down" | "zero" = isZero ? "zero" : negative ? "down" : "up";
  const unit = kind === "pct" || kind === "weight" ? "%" : "";
  return { body, sign, unit, direction };
}

export function Num({
  value, kind, change, compact = false, currency, locale = "en-US", className = "",
}: NumProps) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className={`text-ink-muted ${className}`}>—</span>;
  }
  const { body, sign, unit, direction } = signed(value, kind, locale, compact, !!change);
  const color = change ? { zero: "text-ink-muted", down: "text-down", up: "text-up" }[direction] : "";
  const full = format(value, kind, locale, false);

  return (
    <span
      className={`whitespace-nowrap [font-variant-numeric:tabular-nums] ${color} ${className}`}
      title={compact && full !== body ? `${sign}${full}${unit}` : undefined}
    >
      {sign}{body}{unit}
      {currency && <span className="text-ink-muted"> {currency}</span>}
    </span>
  );
}

// The main change of a page (section 5.2, rule 4): `▲ +0.84%` in an up pill, `▼ −0.42%` in a down pill.
export function ChangePill({ value, locale = "en-US" }: { value: number | null; locale?: string }) {
  if (value === null || Number.isNaN(value)) return <span className="text-ink-muted">—</span>;
  const { body, sign, unit, direction } = signed(value, "pct", locale, false, true);
  if (direction === "zero") return <span className="type-num text-ink-muted">{body}{unit}</span>;
  return (
    <Pill tone={direction}>
      <span aria-hidden="true">{direction === "up" ? "▲" : "▼"}</span>
      <span className="type-num text-[13px]">{sign}{body}{unit}</span>
    </Pill>
  );
}
