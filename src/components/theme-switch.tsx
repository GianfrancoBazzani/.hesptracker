"use client";
import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

// The theme lives on <html data-theme>. The switch reads it, so a change by a key or by the settings shows here too.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function useTheme(): Theme | null {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme as Theme, () => null);
}

// "system" removes the saved choice and takes the theme of the device.
// shortcut: it does not listen to a later change of the device theme until the next load; add a matchMedia listener if users ask.
export function applyTheme(next: Theme | "system") {
  if (next === "system") {
    localStorage.removeItem("theme");
    next = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } else {
    localStorage.setItem("theme", next);
  }
  document.documentElement.dataset.theme = next;
}

export function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div role="group" aria-label="Theme" className="inline-flex gap-0.5 rounded-md bg-bg-subtle p-[3px]">
      {(["light", "dark"] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={theme === t}
          onClick={() => applyTheme(t)}
          className={`type-button h-option rounded-sm px-2.5 transition-colors ${
            theme === t ? "bg-raised text-ink" : "text-ink-muted hover:text-ink"
          }`}
        >
          {t === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
