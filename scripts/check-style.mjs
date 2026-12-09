// The search checks of STYLE.md section 16.7. Reads src/app and src/components, but not globals.css.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const step = "(xs|sm|md|lg|xl|full)";
const checks = [
  ["raw color", /#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/],
  ["dark: variant", /dark:/],
  ["default shadow", /shadow-/],
  ["default text size", /text-(xs|sm|base|lg|xl)\b/],
  ["default color", /bg-(gray|zinc|slate|neutral|red|green|blue)-/],
  ["radius off the scale", new RegExp(`rounded-(?!${step}(?![\\w-])|[lrtb]-${step}(?![\\w-]))`)],
  ["uppercase", /\buppercase\b/],
  ["emoji", /\p{Emoji_Presentation}|️/u],
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const matches = [];
for (const file of [...files("src/app"), ...files("src/components")]) {
  if (file.endsWith("globals.css")) continue;
  // The favicon is the one emoji of the application (STYLE.md 9, rule 4).
  if (file === join("src", "app", "icon.svg")) continue;
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    // The recipe of STYLE.md 16.2 holds the two theme colors of the browser.
    if (file.endsWith(join("app", "layout.tsx")) && /prefers-color-scheme: (dark|light)\)", color: "#/.test(line)) return;
    for (const [name, re] of checks) if (re.test(line)) matches.push(`${file}:${i + 1}: ${name}: ${line.trim()}`);
  });
}

if (matches.length) {
  console.error(matches.join("\n"));
  process.exit(1);
}
console.log("check:style: no match");
