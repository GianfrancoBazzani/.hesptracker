# Style guide

This file is the base for all frontend styles of the app. It defines the tokens, the components, and the rules.

| | |
| --- | --- |
| Product | A portfolio tracker. AI agents manage the portfolio through an MCP server. A human watches, approves, and corrects |
| Screens | Desktop first. Then tablet and phone |
| Themes | Light and dark. The device setting picks the first one. The user can change it |
| Stack | Next.js 16, React 19, Tailwind CSS 4, TypeScript |
| Version | 0.3 (2026-12-08) |

This file defines the look of the app. It does not define the pages, the routes, the data, the agents, or the MCP tools. The names of agents, symbols, and pages in this file are examples.

## How to use this file

1. Read this file before you write or change UI code.
2. Use the tokens and the classes of this file. Do not write a color value, a radius value, or a size value in a component.
3. The default Tailwind classes for color, radius, shadow, and text size do not exist in this project. Classes such as `bg-zinc-900`, `rounded-lg`, `shadow-md`, and `text-sm` give no style. Section 16 removes them.
4. A component never knows the theme. It uses semantic tokens (`bg-raised`, `text-ink`), and the tokens change with the theme. Do not use the `dark:` variant.
5. If you need a token or a component that this file does not have, add it to this file first, with a value for **both** themes. Then add it to the code.
6. `src/app/globals.css` holds the token values. This file holds the rules. If you change one file, change the other file in the same commit.
7. If a recipe and a rule of this file disagree, the rule is correct. Correct the recipe in this file.
8. Agents that write UI code read this file too. Rules here are values, tokens, counts, or yes and no, so a machine can check them.
9. When in doubt, remove. A screen that follows this file has fewer elements than you expect.

## Contents

1. [Design direction](#1-design-direction)
2. [Principles](#2-principles)
3. [Color](#3-color)
4. [Typography](#4-typography)
5. [Numbers and formats](#5-numbers-and-formats)
6. [Shape](#6-shape)
7. [Space and layout](#7-space-and-layout)
8. [Motion](#8-motion)
9. [Glyphs](#9-glyphs)
10. [Keyboard](#10-keyboard)
11. [Components](#11-components)
12. [Agent patterns](#12-agent-patterns)
13. [Portfolio patterns](#13-portfolio-patterns)
14. [Charts](#14-charts)
15. [Accessibility](#15-accessibility)
16. [Implementation](#16-implementation)
17. [Do and do not](#17-do-and-do-not)
18. [Decision log](#18-decision-log)

---

## 1. Design direction

The look is a **quiet terminal**: the precision of a market terminal with the calm of a reading app. It has four ideas:

- **One column, a lot of air.** A page is a short stack of blocks in one centered column. No grid of panels, no sidebars, no dashboard of widgets.
- **Exact numbers.** Every number is monospaced, aligned, and has a sign when it is a change. Numbers are the only thing that is dense.
- **Soft controls, sharp data.** Buttons, fields, pills, and blocks have round corners. Lists and numbers stay straight and aligned.
- **Two authors.** A human and the agents both change the portfolio. The UI always shows who did what and asks the human when a decision is theirs.

### What this style keeps from the reference apps

| Reference | What this style keeps |
| --- | --- |
| Market terminals (Godel Terminal, Bloomberg) | Monospaced numbers. A command surface on one key (`⌘K`) |
| Fey | One very large number at the top of a page. A clean line chart with no grid. Restraint |
| Wealthfolio | A calm list of holdings with two lines per row. Generous spacing |
| OpenBB | Agent output sits next to the data it changes, not in a chat window |

### What this style does not copy

| Element | Why not | What this style uses |
| --- | --- | --- |
| Tiled panels, panel codes, function keys, status lines | Too much chrome | One column of blocks. `⌘K` for power use |
| Amber or green text for all data, CRT effects | Tiring, and every value looks equally important | Neutral ink. Color only for meaning |
| Uppercase labels everywhere | Shouting. Hard to scan | Sentence case |
| Cards with borders and shadows around every block | Noise | Blocks separated by space. A fill only where the block needs attention |
| Logos, names, layouts, and colors of the reference apps | The app must have its own identity | The tokens of this file |
| A chat window as the main way to talk to agents | Agents act on the portfolio | Proposals and the activity list (section 12) |

---

## 2. Principles

1. **Less, then less again.** A page has at most four blocks. A block shows at most eight rows. The rest is behind a link: `See all`.
2. **Space separates, lines rarely.** Use space between blocks. Use a hairline only below the header, above the chart labels, and above the footer.
3. **Hue is meaning.** Each hue has one job. Amber asks the human to decide. Violet shows an agent. Green and red show up and down. Everything else is neutral.
4. **Who did it is always visible.** Every change made by an agent carries its callsign. Nothing changes in silence.
5. **The human decides.** An agent proposes. The human approves or rejects. The approve button is the only amber fill on a page.
6. **Round and flat.** Controls and blocks have round corners from one radius scale. No shadow, no gradient, no blur, no glass.
7. **One design, two themes.** The light and the dark theme have the same layout, the same components, and the same meaning for each color. Only the values change.
8. **Simple by default, fast for experts.** Every action is a visible button or link. `⌘K` and a few keys make the same actions faster.
9. **Motion only reports a change.** Nothing moves unless a value or a state changed.

---

## 3. Color

### 3.1 Theme architecture

The colors have three layers.

| Layer | What it is | Example | Who uses it |
| --- | --- | --- | --- |
| 1. Palette | The raw values of one theme | `#FFB547`, `#7A4900` | Only `globals.css` |
| 2. Semantic tokens | A name for a job, with one value per theme | `--accent`, `--accent-ink`, `--raised` | Only `globals.css` and this file |
| 3. Classes | Tailwind classes made from the semantic tokens | `bg-accent`, `text-accent-ink`, `bg-raised` | All components |

Rules:

1. `<html>` has `data-theme="light"` or `data-theme="dark"`. The semantic tokens take their values from it.
2. At the first visit, the theme follows `prefers-color-scheme`. The user can pick `Light`, `Dark`, or `System` in settings. The `⇧⌘L` key switches between light and dark. The header has no theme control. The choice is saved and set before the first paint.
3. A part of a page can use the other theme: put `data-theme` on its container. Use this only for previews, never for decoration.
4. A component never reads the theme. If a component needs a different value in one theme, add a semantic token.
5. Do not use pure black (`#000000`). Pure white (`#FFFFFF`) is allowed only as `--raised` in the light theme.

### 3.2 Surfaces

| Token | Class | Dark | Light | Use |
| --- | --- | --- | --- | --- |
| `bg` | `bg-bg` | `#0B0C0E` | `#F4F5F6` | Background of every page |
| `bg-subtle` | `bg-bg-subtle` | `#131518` | `#EBECEE` | A row under the pointer. The track of a segmented control. A resolved proposal. Key hint chips. The summary of the Allocation page (section 13.3) |
| `raised` | `bg-raised` | `#181A1F` | `#FFFFFF` | Fields. Menus, the command palette, dialogs, tooltips, notices. The active option of a segmented control. The change list inside a proposal |
| `hover` | `bg-hover` | `#1F2228` | `#E3E4E7` | A secondary, quiet, or agent button under the pointer |
| `selection` | `bg-selection` | `#322717` | `#F7E3C5` | Selected text. The active item of a menu or the palette. The row of the selected account in an allocation list (section 13.3) |
| `scrim` | `bg-scrim` | `#0B0C0E` at 72% | `#17181B` at 32% | Layer below a dialog |

### 3.3 Ink

| Token | Class | Dark | Light | Use |
| --- | --- | --- | --- | --- |
| `ink` | `text-ink` | `#ECEAE4` | `#17181B` | Numbers, titles, body text |
| `ink-muted` | `text-ink-muted` | `#9D9B94` | `#55575E` | Labels, names below a symbol, units, timestamps, inactive links, placeholders |
| `on-accent` | `text-on-accent` | `#1A1204` | `#1A1204` | Text on an `accent` fill |

The app has no third ink. Do not lower the opacity of text.

### 3.4 Lines

| Token | Class | Dark | Light | Use |
| --- | --- | --- | --- | --- |
| `line` | `border-line` | `#1E2126` | `#E2E3E6` | Below the header. Above the chart labels. Above the footer |
| `line-strong` | `border-line-strong` | `#2B2F36` | `#D1D3D7` | Border of a menu, a dialog, a tooltip, a notice, the quiet button, a swatch |
| `control` | `border-control` | `#6E747E` | `#787A83` | Border of a field and of a secondary button. Meets 3:1 on `bg`, `bg-subtle`, and `raised` |

`line` and `line-strong` are below 3:1 by design: they are structure, not information. Never use them as the only sign of a control.

### 3.5 Signal colors

Each signal has a strong value for text and a light value (a wash) for the background of a pill or a block.

| Token | Class | Dark | Light | Job |
| --- | --- | --- | --- | --- |
| `accent` | `bg-accent` | `#FFB547` | `#FFB547` | Fill of the primary button. Focus ring |
| `accent-hover` | `bg-accent-hover` | `#FFC76E` | `#F5A623` | Fill of the primary button under the pointer |
| `accent-ink` | `text-accent-ink` | `#FFB547` | `#7A4900` | Amber text: `◐ Needs you`, a weight outside its band |
| `accent-wash` | `bg-accent-wash` | `#2B2215` | `#F6E7D0` | Background of an amber pill |
| `agent` | `text-agent` | `#B49CFF` | `#5631CF` | Violet text: `◆ REB`, `Ask why`, the provenance mark, `Running` |
| `agent-wash` | `bg-agent-wash` | `#1C1A26` | `#E9E7F3` | Background of a proposal and of a `Running` pill |
| `up` | `text-up` | `#3FD08A` | `#076A3D` | Positive: a gain, `✓ Done`, `Buy` |
| `up-wash` | `bg-up-wash` | `#12251E` | `#DCE7E4` | Background of a positive pill |
| `down` | `text-down` | `#FF6A5C` | `#AE2E22` | Negative: a loss, `✕ Failed`, `Sell` |
| `down-wash` | `bg-down-wash` | `#2B1818` | `#EEE3E3` | Background of a negative pill |
| `up-flash` | `bg-up-flash` | `#142F24` | `#C9DCD5` | Background flash of a value that rises |
| `down-flash` | `bg-down-flash` | `#371D1C` | `#E7D1D0` | Background flash of a value that falls |

How the values are made:

- Amber is the same fill in both themes, so the approve button looks the same. On light backgrounds amber text fails contrast, so `accent-ink` is a dark amber there.
- In the light theme `agent`, `up`, and `down` are darker than in the dark theme, so they keep 4.5:1 on every light surface.
- A wash is the signal color mixed into `bg`: in the dark theme 10% (agent) or 13% (others); in the light theme 7% (agent), 9 to 10% (up, down), and 22% (accent). Do not mix other washes.

Rules:

1. Fills: only `accent` on the primary button, the washes on pills and on the proposal, and the warm gold-to-stone categorical scale (`slice-1` to `slice-8`) on the Allocation page, and `slice-1` in a chart (section 14). Every other signal use is text.
2. Outside the Allocation categorical scale (section 3.7), a hue never shows a category.
3. Amber is the human's, violet is the agents'. Never swap them.
4. An error is red. A warning is amber. There is no info color.
5. Links are `ink` or `ink-muted` with no underline.
6. On a wash, the text is the strong value of the same signal: `text-up` on `bg-up-wash`.
7. A signal color is never a hover state or a selection state. The pointer changes a background (`bg-subtle`, `hover`, `selection`), not a hue. Amber text always means that the human must look.

### 3.6 Contrast

Measured WCAG 2 ratios. Text must be 4.5:1 or more. Control borders must be 3:1 or more.

**Dark theme**

| Foreground | `bg` | `bg-subtle` | `raised` | `hover` | `agent-wash` | `accent-wash` |
| --- | --- | --- | --- | --- | --- | --- |
| `ink` | 16.27 | 15.20 | 14.47 | 13.25 | 14.25 | 13.00 |
| `ink-muted` | 7.04 | 6.58 | 6.26 | 5.73 | 6.16 | 5.62 |
| `accent-ink` | 11.14 | 10.41 | 9.91 | 9.07 | 9.76 | 8.90 |
| `agent` | 8.52 | 7.96 | 7.58 | 6.94 | 7.46 | 6.81 |
| `up` | 9.88 | 9.23 | 8.79 | 8.04 | 8.65 | 7.90 |
| `down` | 6.96 | 6.50 | 6.19 | 5.67 | 6.10 | 5.56 |
| `control` (border) | 4.16 | 3.89 | 3.70 | 3.39 | 3.64 | 3.32 |

**Light theme**

| Foreground | `bg` | `bg-subtle` | `raised` | `hover` | `agent-wash` | `accent-wash` |
| --- | --- | --- | --- | --- | --- | --- |
| `ink` | 16.26 | 15.02 | 17.75 | 13.96 | 14.53 | 14.59 |
| `ink-muted` | 6.61 | 6.10 | 7.21 | 5.67 | 5.90 | 5.93 |
| `accent-ink` | 6.92 | 6.39 | 7.55 | 5.94 | 6.18 | 6.21 |
| `agent` | 7.03 | 6.49 | 7.68 | 6.04 | 6.28 | 6.31 |
| `up` | 6.13 | 5.66 | 6.69 | 5.26 | 5.48 | 5.50 |
| `down` | 5.99 | 5.53 | 6.53 | 5.14 | 5.35 | 5.37 |
| `control` (border) | 3.92 | 3.62 | 4.28 | 3.36 | 3.50 | 3.52 |

**Pairs**

| Pair | Dark | Light |
| --- | --- | --- |
| `on-accent` on `accent` | 10.56 | 10.56 |
| `on-accent` on `accent-hover` | 12.05 | 9.15 |
| `up` on `up-wash` | 8.10 | 5.29 |
| `down` on `down-wash` | 5.99 | 5.21 |
| `ink` on `selection` | 12.14 | 14.16 |
| `ink-muted` on `selection` | 5.25 | 5.75 |
| `ink` on `up-flash` | 11.94 | 12.41 |
| `ink` on `down-flash` | 12.88 | 12.20 |

The `accent` fill on the light `bg` is 1.62:1. That is allowed because a button is known by its text, which is 10.56:1. Do not use `accent` alone, with no text, on a light surface.

Some users can not tell green from red. Never show up or down with color alone: add a sign (`+`, `−`) or an arrow (`▲`, `▼`).

### 3.7 Allocation palette

A restrained 8-step warm gold-to-stone categorical scale derived from the app's amber accent. Used only for slices, dots, inline weight bars on the Allocation page, and the line (`slice-1`) of a chart: the main chart and the price line of the asset dialog (section 14). Steps alternate lightness and saturation so neighboring slices stay distinct in both themes without introducing clashing hues.

| Token | Class | Dark | Light | Use |
| --- | --- | --- | --- | --- |
| `slice-1` | `bg-slice-1` / `stroke-slice-1` | `#FFB547` | `#D98916` | Slice 1, the largest weight. The line of the main chart, and the price line of the asset dialog |
| `slice-2` | `bg-slice-2` / `stroke-slice-2` | `#C78A2C` | `#EBB93E` | Slice 2 |
| `slice-3` | `bg-slice-3` / `stroke-slice-3` | `#E8D382` | `#9E6310` | Slice 3 |
| `slice-4` | `bg-slice-4` / `stroke-slice-4` | `#8F7339` | `#C9A44E` | Slice 4 |
| `slice-5` | `bg-slice-5` / `stroke-slice-5` | `#C2B389` | `#7A6332` | Slice 5 |
| `slice-6` | `bg-slice-6` / `stroke-slice-6` | `#787162` | `#A69B7E` | Slice 6 |
| `slice-7` | `bg-slice-7` / `stroke-slice-7` | `#9C978B` | `#6E6B64` | Slice 7 |
| `slice-8` | `bg-slice-8` / `stroke-slice-8` | `#4E4C46` | `#B8B5AD` | Slice 8 and `Other` |

These tokens are graphics only, never text colors. Every slice has a matching text row in the list with its label, weight, and value.

Measured on `bg`, the scale goes from 2.28:1 (`slice-8`) to 13.11:1 (`slice-3`) in the dark theme, and from 1.67:1 (`slice-2`) to 5.26:1 (`slice-5`) in the light theme. Some steps are below 3:1. That is allowed because the list gives each group as text, and a gap of 2px separates two slices. Never use a slice color as the only sign of a value.

As the line of a chart, `slice-1` is 11.14:1 on `bg` in the dark theme and 2.55:1 in the light theme (2.79:1 on `raised`, in the asset dialog). That is allowed because the hero, the line of text above the plot, and the text alternative give each value of the chart as text.

---

## 4. Typography

### 4.1 Fonts

| Role | Family | Weights | Source |
| --- | --- | --- | --- |
| Text: headings, labels, body, buttons, links | **IBM Plex Sans** | 400, 500 | Google Fonts |
| Numbers and symbols: every number, ticker, callsign, key | **IBM Plex Mono** | 400, 600 | Google Fonts |
| Hero number and logotype only | **Martian Mono** | Variable: weight 300 to 500, width 100 to 112.5 | Google Fonts |

Fallbacks: `system-ui, sans-serif` for Plex Sans. `ui-monospace, 'SF Mono', Menlo, Consolas, monospace` for both monos.

Rules:

1. Every number is Plex Mono: in a table, a stat, a pill, a button, a tooltip. A number inside a sentence of prose stays in Plex Sans.
2. Martian Mono appears twice per page at most: the logotype and the hero number.
3. Load only the weights of this table.
4. Fonts are the same in both themes. In the light theme do not make text bolder.

### 4.2 Text styles

| Class | Family | Size / line height | Weight | Tracking | Use |
| --- | --- | --- | --- | --- | --- |
| `type-hero` | Martian Mono, width 100 | `clamp(40px, 6vw, 64px)` / 1 | 300 | -0.03em | The net asset value. One per page |
| `type-title` | Plex Sans | 20px / 28px | 500 | 0 | Title of a proposal, a dialog, a page |
| `type-heading` | Plex Sans | 16px / 24px | 500 | 0 | Title of a block: `Holdings`, `Agent activity` |
| `type-body` | Plex Sans | 14px / 22px | 400 | 0 | Default text. Activity items. Reasons |
| `type-small` | Plex Sans | 13px / 20px | 400 | 0 | Labels, names below a symbol, links in a block header |
| `type-caption` | Plex Sans | 12px / 16px | 400 | 0 | Column headers, meta lines, the footer |
| `type-button` | Plex Sans | 13px / 16px | 500 | 0 | Buttons, segmented options |
| `type-pill` | Plex Sans | 12px / 16px | 500 | 0 | Pills |
| `type-num` | Plex Mono | 14px / 22px | 400 | 0 | Numbers in rows |
| `type-num-strong` | Plex Mono | 14px / 22px | 600 | 0 | Ticker symbols, callsigns |
| `type-num-lg` | Plex Mono | 18px / 26px | 400 | 0 | Figures in the stat row |
| `type-num-xl` | Plex Mono | 28px / 34px | 400 | -0.02em | The total of the summary of the Allocation page, and the value of the asset dialog |
| `type-num-sm` | Plex Mono | 12px / 16px | 400 | 0 | Axis labels, key hints, times |
| `type-logo` | Martian Mono, width 112.5 | 12px / 16px | 500 | 0.08em | The logotype, uppercase |

### 4.3 Rules

1. Text styles have no color. Set it with `text-ink`, `text-ink-muted`, or a signal class.
2. Sentence case everywhere: `Net asset value`, `Agent activity`, `Approve`. Uppercase only for the logotype, ticker symbols, callsigns, and currency codes.
3. Prose is 68 characters wide at most: `max-w-[68ch]`.
4. Text is left aligned. Numbers in a column are right aligned. Center nothing except an empty state.
5. No italic, no underline, no all caps headings.
6. Remove the default margins of `h1` to `h6`, `p`, `dl`, and `dd`. Set the space with `gap` on the parent.
7. Do not truncate a number. Truncate a name with an ellipsis and show the full name on hover and focus.

---

## 5. Numbers and formats

Numbers are the product. Use the `<Num>` component (section 16.5). Do not format a number by hand.

### 5.1 Decimals

| Kind | Decimals | Example |
| --- | --- | --- |
| Money | 2 | `236,028.00` |
| Price ≥ 1 | 2 | `231.40` |
| Price < 1 | 4 significant digits | `0.04213` |
| Share quantity | Up to 4, trailing zeros removed | `100`, `3.5` |
| Crypto quantity | Up to 8, trailing zeros removed | `0.8125` |
| Percent change | 2 | `+0.84%` |
| Weight | 1 | `18.4%` |

### 5.2 Signs and direction

1. A change always has a sign: `+0.84%`, `−2.31%`. Use the minus sign `−` (U+2212), not the hyphen `-`.
2. A change is `up` or `down`. A zero change is `0.00%` in `ink-muted`, with no sign.
3. A level (a value, a price, a weight) has no sign and is `ink`, or `ink-muted` when it is secondary.
4. The main change of a page sits in an up or down pill next to the hero: `▲ +0.84%`, then the money change as text.
5. A negative level (a debt) has a minus sign and is `ink`. Red means "worse than before", not "below zero".

### 5.3 Units and currency

1. The base currency appears once, after the hero number: `USD`. Values in it have no code.
2. A column of money has the code in its header: `Value USD`.
3. A value in another currency has the ISO code after it in `ink-muted`: `1,240.00 EUR`.
4. Use codes, not symbols: `USD`, not `$`.

### 5.4 Large numbers

1. Show the full number where it fits: `1,284,330.12`.
2. Abbreviate only on a phone, in a cell that does not fit: `128.4K`, `1.28M`. One decimal for K, two for M, B, T.
3. An abbreviated number has the full number in its tooltip and accessible name.
4. Never abbreviate the hero number or a number in a proposal.

### 5.5 Missing and stale values

| Case | Show |
| --- | --- |
| No value | `—` in `ink-muted` |
| Loading | `···` in `ink-muted` |
| Stale | The value in `ink-muted`, then `· 4m` |
| Error | `—` in `ink-muted`, and the reason in the tooltip |

### 5.6 Time and dates

1. In lists, use relative time: `now`, `2m`, `3h`, `2d`. After 7 days use the date: `Nov 28`. Show the year only when it is not this year.
2. In tooltips and detail pages, use the full form: `2026-12-08 14:02`.
3. Times use 24 hours.

### 5.7 Locale

The default locale is `en-US`. A user setting can change it. All numbers on a page use one locale. `<Num>` formats with `Intl.NumberFormat`.

---

## 6. Shape

### 6.1 Radius scale

| Token | Class | Value | Use |
| --- | --- | --- | --- |
| `radius-xs` | `rounded-xs` | 4px | Key hint chip (`⌘K`). Bars of a bar chart (top corners only) |
| `radius-sm` | `rounded-sm` | 7px | The option inside a segmented control. A menu item. A swatch. A tooltip |
| `radius-md` | `rounded-md` | 10px | Buttons. Fields. The track of a segmented control. A hovered row. Notices |
| `radius-lg` | `rounded-lg` | 16px | A proposal and its resolved line. Menus |
| `radius-xl` | `rounded-xl` | 20px | Dialogs. The command palette |
| `radius-full` | `rounded-full` | 999px | Pills. Dots. Avatars |

Rules:

1. Use only these values.
2. **Nested radius**: when an element sits close to the edge of a rounded container (padding smaller than the container's radius), its radius is the container's radius minus the padding. A track of 10px with 3px padding holds options of 7px. With more padding, the inner element takes its own step of the scale, one step or more below the container: a proposal (16px, padding 28px) holds a change list of 10px. Never put a larger radius inside a smaller one.
3. Text containers that span the page (the header, the hero, a list) have no radius and no fill. Only their hover state is rounded.
4. The chart line, its area, and table cells have square ends.

### 6.2 Lines

| Use | Line |
| --- | --- |
| Below the header | `1px solid line` |
| Above the axis labels of a chart | `1px solid line` |
| Above the footer | `1px solid line` |
| Menu, dialog, tooltip, notice, palette | `1px solid line-strong` |
| Field, secondary button | `1px solid control` |
| Quiet button (`Ask an agent`) | `1px solid line-strong` |

Lists have no hairlines between rows. Rows are separated by 2px of space and a rounded hover. Do not put a border around a block.

### 6.3 Elevation

No shadow, no blur, no glass, in either theme. A menu or a dialog is above the page because it is `raised`, it has a `line-strong` border, and, for a dialog, a scrim below it. That is all.

---

## 7. Space and layout

### 7.1 Spacing

The base unit is 4px. Tailwind's `--spacing` is `4px`, so `gap-2` is 8px.

| Token | Value | Use |
| --- | --- | --- |
| 0.5 | 2px | Between rows of a list. Between options of a segmented control |
| 1 | 4px | Label to value in a stat. Padding of the change list in a proposal |
| 2 | 8px | Glyph to text. Between pills |
| 3 | 12px | Between buttons. Horizontal padding of a row and of a field |
| 4 | 16px | Horizontal padding of a button. Between columns of a table |
| 5 | 20px | Between the parts of a proposal |
| 6 | 24px | Between the parts of the hero. Between stats |
| 7 | 28px | Padding of a proposal and of a dialog |
| 12 | 48px | Between the header and the hero. Between the hero and the proposal |
| 14 | 56px | Between other blocks. Before the footer |

Rules:

1. Use `gap` on the parent. Do not put margins between siblings.
2. Use only the values of this table.
3. When two blocks feel close, add space. Do not add a line.
4. A list whose rows have a hover fill has `margin-inline: -12px` and its rows have `padding-inline: 12px`, so the text aligns with the column and the hover fill extends past it.

### 7.2 Page

```
┌──────────────────────────────────────────────────────────────────────┐
│ PORTFOLIO  Overview Activity Agents                (◆ Ask an agent ⌘K) │ header 72px
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │ 48px
│ Net asset value                                  (1W 1M YTD 1Y All)  │
│ 1,284,330.12 USD                                                     │ hero
│ (▲ +0.84%) +10,712.40 today                                          │
│ ╱╲__╱‾‾╲___╱‾‾‾‾╲__╱‾‾‾‾‾‾                                           │ chart 220px
│ Dec  Feb  Apr  Jun  Aug  Oct  Dec                                    │
│ Cash         Invested        Unrealized P&L    Dividends this year   │ stats
│                                                                      │ 48px
│ ╭ proposal on agent-wash, radius 16 ──────────────────────────────╮ │
│ ╰─────────────────────────────────────────────────────────────────╯ │
│                                                                      │ 56px
│ Holdings                              │ Agent activity               │ 2 : 1
│                                                                      │ 56px
│ ● MCP connected · 3 agents                               14:02 CET   │ footer
└──────────────────────────────────────────────────────────────────────┘
```

| Part | Rule |
| --- | --- |
| Column | `max-width: 1120px`, centered. Side padding `clamp(20px, 4vw, 40px)` |
| Header | Height 72px. Logotype, main links, spacer, ask button. Bottom hairline. Not sticky |
| Blocks | A vertical stack. 48px after the header and after the hero, 56px between other blocks |
| Width in a block | Fields, a row of fields, and a line of code use the full width of the column. Only prose has the limit of 68 characters (section 4.3) |
| Two blocks side by side | A `flex-wrap` row, gap 56px. Main block `flex: 2 1 520px`, side block `flex: 1 1 300px` |
| Footer | Top hairline, padding-top 16px, `type-caption`, `ink-muted` |

The page scrolls. Nothing is sticky, except a dialog and the command palette.

### 7.3 Pages

| Page | Blocks, in order |
| --- | --- |
| Overview | Hero with chart and stats. Pending proposal. Holdings and agent activity |
| Allocation | Title with the basis control, the total, and the notes. By asset class and by asset, side by side. By account |
| Activity | Filters. The full activity list. The ledger |
| Agents | The agent list. The detail of one agent opens in its own page |

An asset has no page of its own: the asset dialog (section 11.12) shows one asset on the page where the human is.

A new page uses the same column and at most four blocks.

### 7.4 Breakpoints

| Width | Changes |
| --- | --- |
| 1024px or more | Two blocks side by side where the page has them. The main links are in the header |
| 640px to 1023px | Blocks stack. The stat row has 2 columns. The main links are in a bottom bar |
| Less than 640px | The header keeps the logotype and the ask button as `◆ Ask`. The main links are in a bottom bar. Tables hide the weight column. An allocation list keeps the weight column and hides the value column |

### 7.5 Sizes of controls

| Element | Height | Touch device |
| --- | --- | --- |
| Button | 36px | 44px |
| Field | 36px | 44px |
| Segmented control track | 34px (option 28px + 3px padding) | 44px |
| Pill | 24px (20px in a list meta line) | same |
| List row (two lines) | 64px | 64px |

---

## 8. Motion

| Motion | Rule |
| --- | --- |
| Hover | Background, border, and text colors change in 100ms |
| Theme change | Instant. No cross fade |
| Value flash | A live number that changes gets `up-flash` or `down-flash` behind it with `radius-xs`, fading in 600ms. At most once per second per value |
| Running agent | A `Running` pill. No spinner on the Overview |

Rules:

1. Nothing slides, scales, fades in, or bounces. Menus, dialogs, and pages appear at once.
2. A proposal does not flash or move. A number in a proposal does not update live.
3. With `prefers-reduced-motion: reduce`: no flash, no transitions.

---

## 9. Glyphs

The app has no icon set. It uses a small set of Unicode glyphs. They take the color and size of the text around them.

| Glyph | Use |
| --- | --- |
| `▲` `▼` | The main change of the hero |
| `◆` | An agent: before a callsign, and as the provenance mark |
| `●` | The human. A connection that is on |
| `○` | A connection that is off |
| `◐` | Waiting for the human |
| `✓` | Done, approved |
| `✕` | Failed, rejected, error. Close |
| `·` | Separator inside a line |
| `→` | From → to, in a proposal detail |
| `⌘` `⏎` `⎋` | Key hints |
| `—` `···` | Missing, loading |

Rules:

1. Do not add a glyph without adding it here.
2. A glyph next to a word has `aria-hidden="true"`. A glyph alone needs an `aria-label`.
3. No emoji. No icon font. No SVG icon set. The theme control uses the words `Light`, `Dark`, and `System`, not a sun and a moon.
4. The favicon is the one exception to rule 3: `src/app/icon.svg` shows the emoji `📈` (a chart that goes up). The tab of a browser is not a part of a page. Do not use this emoji, or a different one, in a page.

---

## 10. Keyboard

| Key | Action |
| --- | --- |
| `⌘K` / `⌃K` | Open the command palette |
| `a` / `r` | Approve / reject the proposal that has the focus |
| `j` / `k` | Next and previous row in a list that has the focus |
| `⏎` | Open the row that has the focus |
| `⎋` | Close the palette, a menu, a dialog |
| `⌃.` | Pause all agents. Press again to resume |
| `⇧⌘L` | Switch between light and dark |

Rules:

1. Show a key hint only in the ask button (`⌘K`) and in the command palette.
2. Single keys work only when the focus is not in a field.
3. Focus: `outline: 2px solid accent; outline-offset: 2px` on `:focus-visible`. The outline follows the radius of the element. Never remove it without a replacement.

---

## 11. Components

Every component below uses only semantic tokens, so it needs no change between themes. The board "Colors and components" of the design canvas shows each one in both themes.

### 11.1 Button

| Variant | Fill | Border | Text | Hover | Use |
| --- | --- | --- | --- | --- | --- |
| Primary | `accent` | `accent` | `on-accent` | Fill and border `accent-hover` | Approve. At most one per page |
| Secondary | none | `1px control` | `ink` | Fill `hover` | Reject, Cancel, all other actions |
| Quiet | none | `1px line-strong` | `ink-muted` | Fill `hover` | The ask button in the header |
| Text | none | none | `ink-muted` | Text `ink` | Undo, See all |
| Agent | none | none | `agent` | Fill `hover` | `◆ Ask why`, `◆ Ask REB` |

- `type-button`, height 36px, `radius-md`, gap 8px.
- Padding `0 16px`. Text and agent buttons: `0 10px`, so their hover fill has room.
- Labels are one or two words in sentence case.
- Disabled: `opacity: .4`, no hover, `cursor: not-allowed`.
- Destructive: a secondary button with `down` text, and a confirm dialog.

### 11.2 Ask button

- Quiet variant, `min-width: 240px`, `justify-content: space-between`.
- Left: `◆` in `agent`, then `Ask an agent`.
- Right: a key hint chip: `⌘K` in `type-num-sm` at 11px, `bg-bg-subtle`, `radius-xs`, padding `0 6px`.
- On a phone: `◆ Ask` only.

### 11.3 Segmented control

Used for periods, filters, and the theme control of the settings. An option is a link, a radio input of a form, or a button that changes a state of the page with no navigation (the period of the asset dialog).

| Part | Rule |
| --- | --- |
| Track | `bg-bg-subtle`, `radius-md`, padding 3px, gap 2px |
| Option | `type-button` (`type-num` for periods), height 28px, padding `0 10px`, `radius-sm`, no border |
| Inactive | Text `ink-muted`. Hover: text `ink` |
| Active | Fill `raised`, text `ink` |

The active option is a lighter tile in the dark theme and a white tile in the light theme. Do not use amber for the active option.

### 11.4 Pill

A short status or label in a rounded tint.

- `type-pill`, height 24px, padding `0 10px`, `radius-full`, gap 6px.
- Fill: a wash. Text: the strong value of the same signal.

| Pill | Fill | Text |
| --- | --- | --- |
| `◐ Needs you`, `◐ Needs your approval` | `accent-wash` | `accent-ink` |
| `Running` | `agent-wash` | `agent` |
| `✓ Done`, `✓ Approved`, `Buy`, `▲ +0.84%` | `up-wash` | `up` |
| `✕ Failed`, `✕ Rejected`, `Sell`, `▼ −0.42%` | `down-wash` | `down` |

Rules: a pill always has a word or a number. No neutral pills: a neutral label is plain `ink-muted` text.

### 11.5 Field

- Height 36px, `bg-raised`, border `1px control`, `radius-md`, padding `0 12px`.
- Text `type-body`, or `type-num` right aligned for numbers, with the unit inside on the right in `ink-muted`.
- Label above in `type-small`, `ink-muted`, gap 4px.
- Focus: border `accent` and the focus outline in `accent-wash`, 2px, offset 1px.
- Error: border `down`, and one line below in `type-caption`, `down`, starting with `✕`.

### 11.6 Block heading

- `type-heading` in `ink`, then a count in `type-small`, `ink-muted`, then on the right a text link (`See all`).
- `align-items: baseline`, padding below 8px.

### 11.7 List

| Part | Rule |
| --- | --- |
| Row | Padding `10px 12px`. 2px gap between rows. No hairlines |
| Hover | `bg-bg-subtle`, `radius-md` |
| First line | A symbol in `type-num-strong` or a sentence in `type-body` |
| Second line | `type-small`, `ink-muted` |
| Numbers | Right aligned columns, `type-num` |
| Header row | Optional. `type-caption`, `ink-muted`, padding below 6px |

In a `<table>`, use `border-collapse: separate; border-spacing: 0 2px` and round the first and last cell of the hovered row.

Rules: no zebra stripes. Eight rows at most on the Overview. One sort; the sorted header is `ink`.

### 11.8 Stat row

- `<dl>`, `grid-template-columns: repeat(auto-fit, minmax(180px, 1fr))`, gap 24px.
- Label `type-small`, `ink-muted`. Value `type-num-lg`, `ink` or a signal color for a change.
- No fill, no border.

### 11.9 Command palette

- Opens with `⌘K` or the ask button. Width `min(640px, 100vw - 32px)`, 15% from the top, centered.
- `bg-raised`, border `1px line-strong`, `radius-xl`, padding 8px.
- Field on top: no border, height 48px, placeholder `Ask an agent, find a symbol, or run a command`.
- Groups with `type-caption` headers: `Agents`, `Symbols`, `Pages`, `Commands`.
- A symbol opens the asset dialog (section 11.12) on the page where the human is. It does not change the page.
- Item: height 40px, padding `0 12px`, `radius-md` (the palette is 20px with 8px padding, so items may be 12px at most). Active item: `bg-selection`.
- `@reb …` goes to that agent. Other free text goes to the default agent.

### 11.10 Menu and tooltip

- Menu: `bg-raised`, border `1px line-strong`, `radius-lg`, padding 4px. Items: height 36px, padding `0 12px`, `radius-md`. Hover `bg-hover`. Active `bg-selection`.
- Tooltip: `bg-raised`, border `1px line-strong`, `radius-sm`, padding `6px 10px`, `type-small`, max width 320px. After 400ms of hover, at once on focus.

### 11.11 Notice

- Bottom right, 24px from the edges, width `min(400px, 100vw - 48px)`.
- `bg-raised`, border `1px line-strong`, `radius-md`, padding `12px 16px`.
- A pill first (`✓ Approved`), then one sentence in `ink-muted`, then an optional text button. Closes after 5s.

### 11.12 Dialog

- Confirmation dialog: to confirm a destructive action. Width `min(480px, 100vw - 32px)`, centered, `bg-raised`, border `1px line-strong`, `radius-xl`, padding 28px, gap 20px, scrim `bg-scrim`. `type-title`, one or two sentences in `ink-muted`, then the buttons on the right.
- Asset dialog: one asset, with no change of page. It is the one view of an asset: there is no position page. A row of the holdings (the Overview page and the Holdings page), an asset of the Allocation page, and a symbol of the command palette open it. Width `min(740px, 100vw - 32px)`, max height `90dvh` with its own scroll, centered, `bg-raised`, border `1px line-strong`, `radius-xl`, padding 28px (20px on a phone), gap 24px, scrim `bg-scrim`.
  - In sequence: the name in `type-title`, then the ticker (`type-num-strong`, `ink`), the class, and the price source in `ink-muted`. The value in `type-num-xl` with the currency one time, the change pill, and the period control. The chart (section 14.2). The tabs.
  - One `✕` button closes it. `⎋` and a click on the scrim close it too. There is no second close button. When the dialog opens, the focus is on the name. When it closes, the focus goes back to the control that opened it.
  - The control that opens it from a row is a button with the ticker, not a link: the dialog has no address. A click on the other parts of the row opens it too.
  - Tabs: `type-button`, a `line` hairline below, and a `2px ink` line below the active tab. `←` and `→` change the tab. Do not use amber for the active tab (section 11.3).
  - The `Overview` tab is a stat row (section 11.8) with a maximum of eight figures. It does not repeat a figure that is above the chart. Values in the base currency have no code (section 5.3).
  - A change of the period keeps the last chart on the screen until the new chart loads.

### 11.13 Empty state and loading

- Empty: centered in the block, padding `32px 0`. One sentence in `ink-muted`, one agent button: `◆ Ask IMP to import from your broker`.
- Loading: numbers show `···` in `ink-muted`. A chart shows its labels and no line. No shimmer, no spinner.

### 11.14 Header and footer

- Header: 72px, bottom hairline. Logotype `type-logo`. Links `type-body`, gap 24px, current `ink`, others `ink-muted`. Then the ask button. No theme control: it is in settings. Below 1024px the links are in a bottom bar: 56px, top hairline, `bg`, the links spread with `justify-content: space-around`. The footer and a notice stay above it.
- Footer: top hairline, `type-caption`, `ink-muted`. `●` in `up` and `MCP connected · 3 agents`, or `○` in `down` and `MCP offline`. The time on the right in `type-num-sm`.

---

## 12. Agent patterns

### 12.1 Agent identity

| Property | Rule | Example |
| --- | --- | --- |
| Callsign | 3 or 4 uppercase letters, unique | `REB`, `RISK`, `NEWS`, `IMP` |
| Name | One word | Rebalancer |
| Mark | `◆` and a space before the callsign, `agent`, `type-num-strong` | `◆ REB` |

- The human is `● You` in `ink`.
- All agents use the same violet. The callsign tells them apart.
- Agents have no faces, avatars, or personal names.

### 12.2 Proposal

The only place where the app asks the human for a decision.

```
╭──────────────────────────────────────────────────────────────╮
│ ◆ REB  Rebalancer · 2 min ago       (◐ Needs your approval)  │
│                                                              │
│ Rebalance to bring tech under your 40% limit                 │
│ Tech is 42.4% of the portfolio and bonds are 3 points under  │
│ target. I sell part of AAPL and MSFT and buy BND.            │
│ ╭──────────────────────────────────────────────────────────╮ │
│ │ (Sell)  AAPL 100 shares                      −23,140.00  │ │
│ │ (Sell)  MSFT 41 shares                       −17,800.15  │ │
│ │ (Buy)   BND 559 shares                       +40,941.16  │ │
│ ╰──────────────────────────────────────────────────────────╯ │
│ (Approve)  (Reject)  ◆ Ask why                               │
╰──────────────────────────────────────────────────────────────╯
```

| Part | Rule |
| --- | --- |
| Block | `bg-agent-wash`, `radius-lg`, padding 28px, gap 20px. No border |
| Meta line | `◆ REB` in `agent`, the agent name and age in `type-small`, `ink-muted`. On the right an amber pill: `◐ Needs your approval` |
| Title | `type-title`. What will happen and why, in one line |
| Reason | `type-body`, `ink-muted`, max 68ch, three sentences at most: trigger, action, cost |
| Changes | `bg-raised`, `radius-md`, padding 4px, rows 44px with padding `0 12px`. Side as a pill (`Sell` down, `Buy` up), symbol and quantity, money on the right with a sign, in the side's color |
| Actions | Primary `Approve`, secondary `Reject`, agent `◆ Ask why` |

States:

| State | Look |
| --- | --- |
| Needs you | As above |
| Approved | One line on `bg-bg-subtle`, `radius-lg`, padding `12px 12px 12px 20px`: a `✓ Approved` pill, `Rebalance approved. REB is placing 3 orders.` in `ink-muted`, a text button `Undo` |
| Rejected | Same, with a `✕ Rejected` pill |
| Expired | Same, with `○ Expired` in `ink-muted` and no pill |

Rules:

1. Show every number of a proposal in full.
2. A proposal always names the money that moves and the cost.
3. The Overview shows at most one proposal, then a text link `2 more proposals`.
4. Approving more than a limit the human sets opens a confirm dialog.

### 12.3 Activity list

Newest first. Each item is a two-line row (section 11.7):

| Line | Content |
| --- | --- |
| First | Actor (`◆ REB` in `agent` or `● You` in `ink`), relative time in `ink-muted`, and on the right a small pill (height 20px, 11px) with the status. `type-caption` size |
| Second | What happened, one sentence, `type-body` |

Rules:

1. Past tense when done (`Imported a VWCE dividend of 1,214.36`), present when running (`Reading filings for NVDA and ASML`).
2. The Overview shows five items. The Activity page shows all, with a filter: `All`, `Agents`, `You`.
3. An item opens its detail page: reason, trace of MCP tool calls, changes.
4. Items are never deleted. An undo is a new item.

### 12.4 Provenance mark

A value or a row that an agent changed and the human has not reviewed has a `◆` in `agent` at 11px, 8px after the symbol. Tooltip: `IMP imported a dividend of 1,214.36 at 13:41. Not reviewed yet.` In the first version, the tooltip and the accessible name are `Changed by an agent. Not reviewed yet.`, because a position does not know which item changed it. The mark goes away when the human opens the item. Market prices never get it.

### 12.5 Agent detail, autonomy, and pause

- Detail page: title, status pill, time, duration, the reason, and the trace as a list of steps (tool name in `type-num`, arguments in `ink-muted`, status and duration on the right; nested steps indent 16px).
- Each agent has `Auto`, `Ask`, or `Off`, set with a segmented control on the Agents page.
- `⌃.` pauses all agents. The footer then shows `‖ Agents paused` in `accent-ink`.

### 12.6 Writing rules for agents

1. A proposal title says the action and the reason in one line, sentence case, no period.
2. A reason is in the first person, present tense, three sentences at most.
3. An activity sentence is one line, no period.
4. Numbers follow section 5. Structured fields carry raw numbers; the UI formats them.
5. No emoji, no exclamation marks, no markdown.
6. No certainty about the future: `estimated`, `expected`, or a range.

---

## 13. Portfolio patterns

### 13.1 Hero

| Part | Rule |
| --- | --- |
| Label | `Net asset value`, `type-body`, `ink-muted` |
| Number | `type-hero`, `ink`. `USD` after it in `type-num` 14px, `ink-muted`, 10px gap |
| Change | An up or down pill with the arrow and the percent (`type-num` 13px), the money change in `type-num` in the same color, then `today` in `ink-muted` |
| Period | Segmented control on the right, aligned to the bottom of the number |
| Chart | Section 14.1, 24px below |
| Stats | Section 11.8, 24px below the chart |

When the pointer moves over the chart, the hero number shows the value at that point and the change shows the change since the start of the period. The line of text above the plot shows the date of the point (section 14.1, rule 8). Moving off restores today.

### 13.2 Holdings

| Column | Content | Align |
| --- | --- | --- |
| Asset | Symbol (`type-num-strong`) with the provenance mark if any; the name below in `type-small`, `ink-muted` | Left |
| Value USD | `type-num`, `ink` | Right |
| Weight | `type-num`, `ink-muted`; `accent-ink` when outside its target band, with the target in the tooltip | Right |
| Today | `type-num`, signed, `up` or `down` | Right |

P&L, quantity, price, and cost are in the asset dialog (section 11.12). A click on a row opens it.

### 13.3 Allocation and ledger

- Allocation lives on the rebalancer's page: a list of class, actual weight, target in `ink-muted`, drift signed; drift outside the band in `accent-ink`. A donut and the warm gold allocation palette are permitted only on the Allocation page (section 14.3).
- The Allocation page shows the parts of the portfolio, with no target. Its top summary sits on `bg-bg-subtle` (`radius-lg`) and holds the stat row only: the donuts below it show the composition. Each breakdown block has an interactive donut (section 14.3) and a synchronized list (section 11.7): the group with a dot in its slice token, the weight in `type-num` `ink`, with a bar before it on the same line (56px by 4px, track `line`, fill in the slice token, hidden on a phone), and the value in `type-num` `ink-muted`. The first column takes the free width, so the two number columns stay together on the right. The rows are in the sequence of the value, the largest first, and the header `Weight` is `ink`. The header of the value column names the basis: `Value USD`, or `Invested USD`. The row of the selected account has `bg-selection`. A click on an asset row or on its slice opens the asset dialog (section 11.12).
- Ledger (Activity page): first line a pill for the type (`Buy` up, `Sell` down; other types as plain `ink-muted` text: `Dividend`, `Fee`, `Deposit`), the symbol, the quantity. Second line the date and the source (`Broker`, `Manual`, `◆ IMP`). The amount on the right.

---

## 14. Charts

### 14.1 Main chart

1. One line, `slice-1`, 1.5px, `vector-effect: non-scaling-stroke`.
2. Below the line, a flat area of `slice-1` at 12%. No gradient. The same rule in both themes.
3. No grid, no value axis, no legend, no benchmark by default.
4. Time labels below, after a `line` hairline, `type-num-sm`, `ink-muted`, spread with `justify-content: space-between`.
5. Height 220px on desktop, 160px on a phone.
6. Hover or arrow keys: a vertical `1px line-strong` at the point and a 6px dot in the color of the line. The values show in the hero, not in a tooltip.
7. The line is never green or red.
8. A line of text above the plot, `type-caption`, `ink-muted`, 12px above it: `Low`, `High`, and `Change` of the period, each number in `type-num-sm`. It is on the right, below the period control; on a phone it is on the left. With the pointer or the arrow keys on the plot, the date of the point replaces these figures. They keep their space, so the plot does not move. There is no value label on the plot.
9. A series of one day has no line: a 6px dot in the color of the line shows its value.

### 14.2 Other charts

- A comparison is a second line in `ink-muted`, 1px, dashed `4 3`. Never more than two lines.
- Asset price (asset dialog): the price line and its area follow section 14.1, rules 1 and 2. The average cost is a second line on the same value axis: `ink-muted`, 1.5px, dashed `5 3`. It is a line of steps, because the average cost changes only on the day of an operation. A line of text above the plot is the key and holds each value: the price and the average cost of the last point, then `Low`, `High`, and `Change` of the period. With the pointer or the arrow keys on the plot, the key shows the values of that point, and the date replaces the low, the high, and the change. There is no value label on the plot and no tooltip. The time labels and the point marks follow section 14.1.
- Bars (P&L by month) use `up` and `down` fills, 2px gap, `radius-xs` on the top corners. Only on detail pages.
- Every chart has a text alternative: start, end, change, high, and low. The text alternative of a donut is its list.

### 14.3 Donut

Only the Allocation page has a donut (section 13.3). It shows the parts of one total.

1. One ring, 176px wide, with a stroke of 22px. No label on the ring, and no legend block. At rest, the center is empty: the heading of the block gives the count. With an active slice, it shows the label of the slice (`type-num-strong` for a ticker), its weight (`type-num-lg`, `ink`), and its full value (`type-num-sm`, `ink-muted`). The center is `aria-hidden`: the list gives the same text.
2. A maximum of eight slices, in the sequence of the list: the largest first, from the top, clockwise. If the list has the row `Other`, it is slice 8.
3. The slices use the warm gold-to-stone categorical scale `slice-1` to `slice-8` (section 3.7), defined for both themes in `globals.css`.
4. A gap of 2px separates two slices. One slice is the full ring, with no gap.
5. A group with no value, or with the value 0, has no slice. With no slice, the ring is `bg-subtle`.
6. Each row of the list starts with a dot of 8px in the slice token of its slice. A row with no slice keeps the space of the dot. A row after row 8 uses `slice-8`.
7. The list is the text alternative. The donut has `role="img"` and a label, for example `Chart of the allocation by asset`.
8. The pointer on a slice, or the pointer or the focus on a row, makes one slice active: its stroke is 28px, the center shows it, and its row has `bg-bg-subtle`. The other slices do not change. No slice is dimmed, and no text becomes amber (section 3.5, rule 7). The pointer on the slice `Other` marks each row that is a part of it. A click on an asset slice opens the asset dialog.
9. The slice tokens are only for the slices, the dots, the weight bars, and the line of a chart (`slice-1`, sections 14.1 and 14.2). Do not use them for text.

---

## 15. Accessibility

1. Text meets 4.5:1 and control borders meet 3:1 in **both** themes (section 3.6). A new token needs both measurements before it is used.
2. Up and down always have a sign or an arrow.
3. Every status has a word, not only a glyph or a color.
4. Use real elements: `<button>`, `<a href>`, `<input>` with `<label>`, `<table>` with `<th scope>`, `<dl>` for stats, `<ul>` for lists.
5. The theme control is in settings: a radio group with `Light`, `Dark`, and `System`.
6. Each block is a `<section>` with `aria-labelledby` on its heading.
7. Live values do not announce each change. A new proposal announces once, politely.
8. Every action works with the keyboard. Focus is always visible.
9. Touch targets are 44px or more on a touch device.
10. With `prefers-contrast: more`: in the dark theme `ink-muted` becomes `#B9B6AE` and `line` becomes `#3B414A`; in the light theme `ink-muted` becomes `#3F4147` and `line` becomes `#B9BBC0`.
11. Text can zoom to 200% and the column reflows.

---

## 16. Implementation

### 16.1 Tokens: `src/app/globals.css`

```css
@import "tailwindcss";

/* 1. Remove the Tailwind defaults that this style does not allow. */
@theme {
  --color-*: initial;
  --radius-*: initial;
  --shadow-*: initial;
  --inset-shadow-*: initial;
  --drop-shadow-*: initial;
  --text-shadow-*: initial;
  --blur-*: initial;
  --text-*: initial;
  --font-*: initial;
  --animate-*: initial;

  --spacing: 4px;
  --ease-out: cubic-bezier(0.2, 0, 0, 1);

  --radius-xs: 4px;
  --radius-sm: 7px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --radius-xl: 20px;
  --radius-full: 999px;
}

/* 2. Classes read the semantic tokens. `inline` keeps the var() so the theme can change them. */
@theme inline {
  --color-bg: var(--bg);
  --color-bg-subtle: var(--bg-subtle);
  --color-raised: var(--raised);
  --color-hover: var(--hover);
  --color-selection: var(--selection);
  --color-scrim: var(--scrim);

  --color-ink: var(--ink);
  --color-ink-muted: var(--ink-muted);
  --color-on-accent: var(--on-accent);

  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-control: var(--control);

  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-accent-ink: var(--accent-ink);
  --color-accent-wash: var(--accent-wash);
  --color-agent: var(--agent);
  --color-agent-wash: var(--agent-wash);
  --color-up: var(--up);
  --color-up-wash: var(--up-wash);
  --color-up-flash: var(--up-flash);
  --color-down: var(--down);
  --color-down-wash: var(--down-wash);
  --color-down-flash: var(--down-flash);

  --color-slice-1: var(--slice-1);
  --color-slice-2: var(--slice-2);
  --color-slice-3: var(--slice-3);
  --color-slice-4: var(--slice-4);
  --color-slice-5: var(--slice-5);
  --color-slice-6: var(--slice-6);
  --color-slice-7: var(--slice-7);
  --color-slice-8: var(--slice-8);

  --font-sans: var(--font-plex-sans), system-ui, sans-serif;
  --font-mono: var(--font-plex-mono), ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --font-display: var(--font-martian), ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}

/* 3. Palettes. Dark is the fallback before the attribute is set. */
:root,
[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0B0C0E;
  --bg-subtle: #131518;
  --raised: #181A1F;
  --hover: #1F2228;
  --selection: #322717;
  --scrim: rgb(11 12 14 / 0.72);

  --ink: #ECEAE4;
  --ink-muted: #9D9B94;
  --on-accent: #1A1204;

  --line: #1E2126;
  --line-strong: #2B2F36;
  --control: #6E747E;

  --accent: #FFB547;
  --accent-hover: #FFC76E;
  --accent-ink: #FFB547;
  --accent-wash: #2B2215;
  --agent: #B49CFF;
  --agent-wash: #1C1A26;
  --up: #3FD08A;
  --up-wash: #12251E;
  --up-flash: #142F24;
  --down: #FF6A5C;
  --down-wash: #2B1818;
  --down-flash: #371D1C;

  --slice-1: #FFB547;
  --slice-2: #C78A2C;
  --slice-3: #E8D382;
  --slice-4: #8F7339;
  --slice-5: #C2B389;
  --slice-6: #787162;
  --slice-7: #9C978B;
  --slice-8: #4E4C46;
}

[data-theme="light"] {
  color-scheme: light;
  --bg: #F4F5F6;
  --bg-subtle: #EBECEE;
  --raised: #FFFFFF;
  --hover: #E3E4E7;
  --selection: #F7E3C5;
  --scrim: rgb(23 24 27 / 0.32);

  --ink: #17181B;
  --ink-muted: #55575E;
  --on-accent: #1A1204;

  --line: #E2E3E6;
  --line-strong: #D1D3D7;
  --control: #787A83;

  --accent: #FFB547;
  --accent-hover: #F5A623;
  --accent-ink: #7A4900;
  --accent-wash: #F6E7D0;
  --agent: #5631CF;
  --agent-wash: #E9E7F3;
  --up: #076A3D;
  --up-wash: #DCE7E4;
  --up-flash: #C9DCD5;
  --down: #AE2E22;
  --down-wash: #EEE3E3;
  --down-flash: #E7D1D0;

  --slice-1: #D98916;
  --slice-2: #EBB93E;
  --slice-3: #9E6310;
  --slice-4: #C9A44E;
  --slice-5: #7A6332;
  --slice-6: #A69B7E;
  --slice-7: #6E6B64;
  --slice-8: #B8B5AD;
}

@media (prefers-contrast: more) {
  [data-theme="dark"] { --ink-muted: #B9B6AE; --line: #3B414A; }
  [data-theme="light"] { --ink-muted: #3F4147; --line: #B9BBC0; }
}

/* 4. Sizes that change with the pointer. */
:root { --control-h: 36px; --option-h: 28px; }
@media (pointer: coarse) { :root { --control-h: 44px; --option-h: 38px; } }

/* 5. Base. */
@layer base {
  html {
    background: var(--bg);
    color: var(--ink);
    font-family: var(--font-sans);
    font-size: 14px;
    line-height: 22px;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4, h5, h6, p, dl, dd, figure { margin: 0; }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  ::selection { background: var(--selection); color: var(--ink); }
  a { color: inherit; text-decoration: none; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
}

/* 6. Text styles. */
@utility type-hero {
  font-family: var(--font-display); font-variation-settings: "wdth" 100;
  font-size: clamp(40px, 6vw, 64px); line-height: 1; font-weight: 300; letter-spacing: -0.03em;
}
@utility type-title { font-family: var(--font-sans); font-size: 20px; line-height: 28px; font-weight: 500; }
@utility type-heading { font-family: var(--font-sans); font-size: 16px; line-height: 24px; font-weight: 500; }
@utility type-body { font-family: var(--font-sans); font-size: 14px; line-height: 22px; font-weight: 400; }
@utility type-small { font-family: var(--font-sans); font-size: 13px; line-height: 20px; font-weight: 400; }
@utility type-caption { font-family: var(--font-sans); font-size: 12px; line-height: 16px; font-weight: 400; }
@utility type-button { font-family: var(--font-sans); font-size: 13px; line-height: 16px; font-weight: 500; }
@utility type-pill { font-family: var(--font-sans); font-size: 12px; line-height: 16px; font-weight: 500; }
@utility type-num {
  font-family: var(--font-mono); font-size: 14px; line-height: 22px; font-weight: 400;
  font-variant-numeric: tabular-nums;
}
@utility type-num-strong { font-family: var(--font-mono); font-size: 14px; line-height: 22px; font-weight: 600; }
@utility type-num-lg {
  font-family: var(--font-mono); font-size: 18px; line-height: 26px; font-weight: 400;
  font-variant-numeric: tabular-nums;
}
@utility type-num-xl {
  font-family: var(--font-mono); font-size: 28px; line-height: 34px; font-weight: 400;
  font-variant-numeric: tabular-nums; letter-spacing: -0.02em;
}
@utility type-num-sm { font-family: var(--font-mono); font-size: 12px; line-height: 16px; font-weight: 400; }
@utility type-logo {
  font-family: var(--font-display); font-variation-settings: "wdth" 112.5;
  font-size: 12px; line-height: 16px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase;
}

/* 7. Sizes and layout. */
@utility h-control { height: var(--control-h); }
@utility h-option { height: var(--option-h); }
@utility page-column { max-width: 1120px; margin-inline: auto; padding-inline: clamp(20px, 4vw, 40px); }

/* 8. Motion. */
@keyframes flash-up { from { background-color: var(--up-flash); } to { background-color: transparent; } }
@keyframes flash-down { from { background-color: var(--down-flash); } to { background-color: transparent; } }
@utility flash-up { animation: flash-up 600ms var(--ease-out); border-radius: var(--radius-xs); }
@utility flash-down { animation: flash-down 600ms var(--ease-out); border-radius: var(--radius-xs); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
```

### 16.2 Theme before the first paint: `src/app/layout.tsx`

The theme must be on `<html>` before the page paints, or the page flashes. A small inline script sets it from the saved choice or from the device.

```tsx
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono, Martian_Mono } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({ weight: ["400", "500"], subsets: ["latin", "latin-ext"], variable: "--font-plex-sans", display: "swap" });
const plexMono = IBM_Plex_Mono({ weight: ["400", "600"], subsets: ["latin", "latin-ext"], variable: "--font-plex-mono", display: "swap" });
const martian = Martian_Mono({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-martian", display: "swap" });

export const metadata: Metadata = { title: "Portfolio" };

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0B0C0E" },
    { media: "(prefers-color-scheme: light)", color: "#F4F5F6" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeScript = `
(function () {
  try {
    var saved = localStorage.getItem("theme");           // "light" | "dark" | "system" | null
    var dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = saved === "light" || saved === "dark" ? saved : (dark ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
  }
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} ${martian.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

### 16.3 Theme change: `src/components/theme.ts`

```ts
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
```

The header has no theme control. The settings give `Light`, `Dark`, and `System` with a segmented control, and they call `applyTheme` when the user saves. The `⇧⌘L` key and the `Switch theme` command of the palette call `applyTheme` too.

### 16.4 Button: `src/components/button.tsx`

`destructive` gives the text `down` (section 11.1).

```tsx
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
```

### 16.5 Number: `src/components/num.tsx`

`toNum` changes a decimal string of the core to a number, only in the call of `<Num>` or `<ChangePill>`. `qtyKind` gives the quantity kind of an asset class. `ChangePill` shows the main change of a page with the same sign and zero logic as `<Num>`.

```tsx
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
```

### 16.6 Pill: `src/components/pill.tsx`

```tsx
type Tone = "accent" | "agent" | "up" | "down";

const tones: Record<Tone, string> = {
  accent: "bg-accent-wash text-accent-ink",
  agent:  "bg-agent-wash text-agent",
  up:     "bg-up-wash text-up",
  down:   "bg-down-wash text-down",
};

export function Pill({ tone, small, children }: { tone: Tone; small?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`type-pill inline-flex items-center gap-1.5 rounded-full whitespace-nowrap ${
        small ? "h-5 px-2 text-[11px]" : "h-6 px-2.5"
      } ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
```

### 16.7 Checks in CI

| Check | How |
| --- | --- |
| No raw colors in components | Search `src/app` and `src/components` (except `globals.css`) for `#[0-9a-fA-F]{3,8}\b`, `rgb(`, `hsl(`. The `themeColor` lines of `layout.tsx` are an exception, because the recipe of section 16.2 holds them |
| No `dark:` variant | Search for `dark:` |
| No default Tailwind scales | Search for `shadow-`, `text-(xs|sm|base|lg|xl)`, `bg-(gray|zinc|slate|neutral|red|green|blue)-`, and `rounded-` with a suffix other than `xs`, `sm`, `md`, `lg`, `xl`, `full`. A side form such as `rounded-l-md` is permitted, for the hovered row of a table (section 11.7) |
| Both themes have every token | A test parses `globals.css` and checks that the `dark` and `light` blocks define the same custom properties |
| Contrast | A test computes the ratios of section 3.6 from `globals.css` and fails under 4.5 (text) or 3 (`control`) |
| No uppercase utility outside the logotype | Search for `uppercase` outside `type-logo` |
| No emoji | Search for characters in the Unicode emoji ranges. The favicon `src/app/icon.svg` is an exception (section 9, rule 4) |
| One primary button per page | A test renders each page in both themes and counts `[data-variant="primary"]`. Max 1 |
| Four blocks per page | A test counts top-level `<section>` elements in `<main>`. Max 4 |

The search checks run with `pnpm check:style` (`scripts/check-style.mjs`). They read `src/app` and `src/components`. For the two page checks, a test renders each view once: a component does not know the theme, thus one render is applicable to the two themes.

---

## 17. Do and do not

**Do**

- Use semantic tokens only. Let the theme change the values.
- Give every new token a value for both themes, and measure both.
- Round controls and blocks with the radius scale. Nest radii: inner = outer − padding.
- Use one centered column and a lot of space.
- Use Plex Sans for words, Plex Mono for every number, Martian Mono for the hero number.
- Show status with a pill: a wash and the strong color of the same signal, plus a word.
- Show one proposal at a time with its reason, its money, and its cost.

**Do not**

- Do not use the `dark:` variant or read the theme in a component.
- Do not use amber text on a light surface: use `accent-ink`.
- Do not use radius values outside the scale, or a larger radius inside a smaller one.
- Do not add shadows, gradients, blur, or glass in either theme.
- Do not put borders around blocks or hairlines between list rows.
- Do not use uppercase labels, emoji, icon fonts, or an icon set.
- Do not show more than four blocks on a page or eight rows in a block.
- Do not put two amber fills on one page.

---

## 18. Decision log

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-08 | v0.3: light and dark themes | Users check a portfolio in daylight and at night. Both themes share one layout and one meaning for each color |
| 2026-12-08 | Three color layers: palette, semantic tokens, classes | Components never know the theme. A new theme only adds a palette |
| 2026-12-08 | Signals have a strong value and a wash | Pills give status a clear shape without strong fills. The strong value on its own wash passes AA in both themes |
| 2026-12-08 | Same amber fill in both themes, dark `accent-ink` in light | The approve button is recognised in both themes. Amber text fails on light surfaces |
| 2026-12-08 | Cool neutral light theme `#F4F5F6`, not a warm paper | It keeps the precise, instrument-like feel of the dark theme |
| 2026-12-08 | v0.3: round corners on a 6-step scale | Softer, friendlier controls. Lists and numbers stay straight, so data still reads as exact |
| 2026-12-08 | No hairlines between list rows; rounded hover instead | Fewer lines, and the hover shape matches the rounded controls |
| 2026-12-08 | v0.2: one column instead of a grid of panels | v0.1 was too dense. A calm page fits the human's job: check and decide |
| 2026-12-08 | Sentence case, Plex Sans for words | Uppercase mono labels looked busy. Mono stays for numbers, which then stand out |
| 2026-12-08 | Amber for the human, violet for agents | The two authors must never be confused |
| 2026-12-08 | `⌘K` instead of a visible command line | Power without chrome |
| 2026-12-08 | Words `Light` / `Dark` instead of sun and moon icons | The app has no icon set, and words are clearer |
| 2026-12-09 | No theme control in the header. The theme is in settings and on `⇧⌘L` | The owner asked for this (issue 19). The user changes the theme rarely, and the header stays calm |
| 2026-12-09 | A line of code uses the full width of the column, as the fields do. Only prose has the limit of 68 characters | The owner asked for this (issue 20). The command to connect an agent broke in the middle of the host name, and the blocks of the settings had different right edges |
| 2026-12-09 | The favicon is the emoji `📈` in an SVG file. It is the one emoji of the app | The owner asked for this (issue 21). The tab had no mark. An SVG with one character needs no image file and no icon set |
| 2026-12-09 | One donut is permitted: the donut of the Allocation page, in eight tints of `ink` | The owner asked for charts of the allocation. A ring shows the parts of a total at one look. A hue still never shows a category: the sequence and the dots connect a row to its slice |
| 2026-12-09 | On a phone, an allocation list hides the value column and keeps the weight column | The weight is the subject of the Allocation page |
| 2026-12-09 | Below 1024px, the main links are in the bottom bar | `Allocation` is the fifth link. With five links, the header needs 767px, and the page scrolled sideways below a viewport of about 800px. With four links, it already scrolled sideways from 640px to about 708px |
| 2026-12-09 | Warm gold-to-stone categorical palette (`slice-1`..`slice-8`), interactive Allocation donuts, and the asset dialog | Monochrome rings made the Allocation page too sober. Deriving an 8-step gold-to-stone scale from `--accent` adds warmth and distinction while staying cohesive. Bidirectional donut/list hover and a click-to-inspect asset dialog with the price and the average cost let the user explore holdings without leaving the page |
| 2026-12-09 | Review of the Allocation design. A signal color is not a hover state. The active slice is thicker, and no slice is dimmed. The asset dialog has one close control and no repeated figure, and it uses the names of the position page: `Average cost`, `Invested`, `Price`, `Weight`, `Operations` | Amber asks the human to decide: as a hover color it lost that meaning. A dimmed ring made the dark slices hard to see in the dark theme. One number had two names on two screens, and showed three times in one dialog. The average cost includes the fees, thus `Average unit price` was not the correct name |
| 2026-12-09 | The summary of the Allocation page has no composition ribbon, and the center of a donut is empty at rest | The owner selected this. The ribbon showed the same composition as the donut `By asset` directly below it, and the count in the center repeated the count of the heading. Principle 1: less, then less again |
| 2026-12-09 | There is no position page. The asset dialog is the one view of an asset: a row of the holdings, an asset of the Allocation page, and a symbol of the command palette open it. The ticker of a row is a button, not a link | The owner asked for this. The position page and the asset dialog showed the same asset in two different ways, and a click on the same ticker did a different thing on the Overview page and on the Allocation page. Principle 1: less, then less again |
| 2026-12-09 | The main chart has the style of the chart of the asset dialog: the line and its area are `slice-1`, and a line of text above the plot gives the low, the high, and the change of the period, or the date of a point | The owner asked for this. The Overview page and the position page had an `ink` line, and the asset dialog had a gold line: one product had two chart styles. The hero showed the value of a point and not its date, and no text on the screen gave the change of the period |
