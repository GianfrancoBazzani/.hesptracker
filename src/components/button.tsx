type Variant = "primary" | "secondary" | "quiet" | "text" | "agent";

const styles: Record<Variant, string> = {
  primary:   "px-4 bg-accent text-on-accent border border-accent hover:bg-accent-hover hover:border-accent-hover",
  secondary: "px-4 border border-control hover:bg-hover",
  quiet:     "px-4 text-ink-muted border border-line-strong hover:bg-hover",
  text:      "px-2.5 hover:text-ink",
  agent:     "px-2.5 text-agent hover:bg-hover",
};

// Destructive (section 11.1): the text is `down`. Only for the secondary and the text variants.
const ink: Partial<Record<Variant, string>> = { secondary: "text-ink", text: "text-ink-muted" };

export function Button({
  variant = "secondary",
  destructive = false,
  className = "",
  ...props
}: React.ComponentProps<"button"> & { variant?: Variant; destructive?: boolean }) {
  return (
    <button
      type="button"
      data-variant={variant}
      className={`type-button h-control inline-flex items-center gap-2 rounded-md transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40 ${styles[variant]} ${destructive ? "text-down" : ink[variant] ?? ""} ${className}`}
      {...props}
    />
  );
}
