type Theme = "light" | "dark";

// The theme lives on <html data-theme>. The settings, the command palette, and the ⇧⌘L key change it with this function.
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
