# .hespTracker Part 2: Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the dashboard that shows the portfolio, the activity, and the agents, and that lets the human undo a change, manage the agents, set the preferences, and delete the user account.

**Architecture:** Each page is a server component that gets the human actor from the session, calls core functions, and gives the data and the actions to a view component. A view is a component with no data access and no import of an action, so that a test can render it. Each action of the human is a server action that calls one core function.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind CSS 4 with the tokens of `STYLE.md`, TypeScript, Vitest with `react-dom/server`.

**Spec:** `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md`, sections 9, 10, and 12. `STYLE.md` is mandatory: read it fully before you write UI code.

**Sequence:** This is plan 2 of 3. It starts after plan 1 (`2026-12-08-hesptracker-1-core-mcp.md`) is merged. It uses the section "Contract for parts 2 and 3" of plan 1. Plan 3 adds the exchanges block to the Settings page of this plan.

**Branch and pull requests:** Branch names are `feature/<topic>-<name>`. Commit format: `<emoji> <type>: <what changes>`. Open one pull request for each group: Tasks 1 to 3, Tasks 4 to 6, Tasks 7 to 10. In each pull request, give the reason for each new dependency.

## Global Constraints

- Use only the semantic tokens of `src/app/globals.css`. Do not write a color value, a radius value, or a size value in a component, but for the values that a recipe of `STYLE.md` section 16 holds.
- Do not use the `dark:` variant, the default Tailwind classes for color, radius, shadow, and text size, an icon set, an emoji, or a component library with its own styles.
- A page has a maximum of four `<section>` elements. A view does not put a `<section>` in a `<section>`. A block shows a maximum of eight rows. The Activity page and the Holdings page show full lists.
- A page has a maximum of one primary button.
- Only `<Num>` and `<ChangePill>` format an amount. A page changes a decimal string to a number only in the call of one of them, with `toNum`. A page, a view, and a component do not add, subtract, multiply, compare, or sort amounts. Each value that a page shows comes ready from the core. The one exception is the geometry of the chart line (Task 4).
- Each date and each number on a page uses the time zone and the locale of the user. Each view gets them in the property `display`.
- A text that a model wrote (a note, a name of an agent, a name of a `MANUAL` asset, the arguments of a tool call) is plain text. Do not use `dangerouslySetInnerHTML` for it, and do not interpret markdown.
- The dashboard has no form to enter an operation, no agent modes, no pause, no approval step, no `Ask an agent`, no proposal block, no allocation with targets, and no agent notes (spec 9.4).
- A page, a view, and an action hold no rule and import no query. Each action gets the user from the session, never from an input.
- If you need a new token, a new glyph, or a new component, add it to `STYLE.md` first, with a value for the two themes. If you change `STYLE.md` or `globals.css`, change the other file in the same commit. This plan changes `STYLE.md` in Tasks 1, 2, and 4, and it names each change.
- The sentence of an activity item comes from the structured data of the item. The model does not write it.
- Sample data must have a label that says that it is sample data.

## Review Focus

1. **A text from a model with markup.** A note `<script>alert(1)</script> **bold**` shows as that exact text. Test in Task 5.
2. **An empty portfolio.** A user with no position and no base currency sees the empty state and `—`, and no page fails. Test in Task 4.
3. **A position with no price or with an old price.** The row shows `—` for the value, or the value in `ink-muted` with its age, and the hero says that the total is incomplete. Test in Task 4.
4. **More rows than a block permits.** With 12 positions, the Overview shows 8 rows and the link `See all`. An item with 12 operations shows 8 rows and `See all`. Tests in Tasks 4 and 6.
5. **An action that fails.** An undo of an item that is already undone gives a notice with the message of the core. An unknown error gives a general message with no detail. Test in Task 3.

## File Structure

```
src/
  app/
    globals.css  layout.tsx
    sign-in/page.tsx  consent/page.tsx                       (plan 1 made them; they now use a view)
    (app)/layout.tsx                                          header, footer, palette
    (app)/page.tsx                                            Overview (delete src/app/page.tsx of plan 1)
    (app)/holdings/page.tsx
    (app)/activity/page.tsx  (app)/activity/[id]/page.tsx
    (app)/agents/page.tsx
    (app)/positions/[assetId]/page.tsx
    (app)/settings/page.tsx
    actions/run-action.ts  activity.ts  agents.ts  settings.ts  account.ts
  components/
    button.tsx  pill.tsx  num.tsx  theme-switch.tsx           (recipes of STYLE.md 16.3 to 16.6)
    segmented.tsx  field.tsx  block-heading.tsx  stat-row.tsx  list.tsx
    notice.tsx  dialog.tsx  empty-state.tsx  actor-mark.tsx  rel-time.tsx
    header.tsx  footer.tsx  command-palette.tsx  page-refresh.tsx  time-zone-init.tsx  mark-reviewed.tsx
    chart.tsx  hero.tsx  holdings-table.tsx  activity-list.tsx  activity-sentence.tsx  ledger.tsx
    views/sign-in-view.tsx  consent-view.tsx  overview-view.tsx  holdings-view.tsx  activity-page-view.tsx
          activity-item-view.tsx  agents-view.tsx  position-page-view.tsx  settings-view.tsx
  core/delete-user.ts
  db/queries/delete-user.ts
scripts/check-style.mjs
tests/style/tokens.test.ts  tests/style/views.test.tsx  tests/fixtures/views.ts
tests/app/run-action.test.ts  tests/components/num.test.tsx  tests/core/delete-user.test.ts
```

Routes: `/` Overview, `/holdings`, `/activity`, `/activity/[id]`, `/agents`, `/positions/[assetId]`, `/settings`, `/sign-in`, `/consent`.

Shared types of this plan, in `src/components/display.ts`:

```ts
type Display = { now: string; timeZone: string | null; locale: string };   // from deps.now() and getSettings
type ActionResult<T = void> = { ok: true; data: T } | { ok: false; code: string; message: string };
```

---

### Task 1: Tokens, fonts, theme, and the style checks

**Files:**
- Create: `scripts/check-style.mjs`, `tests/style/tokens.test.ts`
- Modify: `src/app/globals.css`, `src/app/layout.tsx`, `package.json` (script `check:style`), `.github/workflows/ci.yml`, `vitest.config.ts` (JSX), `STYLE.md` (section 16.7), `AGENTS.md` (the command)

**Interfaces:**
- Produces: the classes of `STYLE.md` section 16.1, and the command `pnpm check:style`.

- [ ] **Step 1: Write the failing token test.**

```ts
const css = readFileSync("src/app/globals.css", "utf8");
const dark = customProperties(block(css, ':root,\n[data-theme="dark"]'));
const light = customProperties(block(css, '[data-theme="light"]'));
expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());              // the two themes define the same tokens
const text = ["ink", "ink-muted", "accent-ink", "agent", "up", "down"];
const surfaces = ["bg", "bg-subtle", "raised", "hover", "agent-wash", "accent-wash"];
for (const theme of [dark, light]) {
  for (const fg of text) for (const s of surfaces) expect(contrast(theme[fg], theme[s])).toBeGreaterThanOrEqual(4.5);
  for (const s of surfaces) expect(contrast(theme["control"], theme[s])).toBeGreaterThanOrEqual(3);
  for (const [fg, bg] of [["on-accent", "accent"], ["on-accent", "accent-hover"], ["up", "up-wash"], ["down", "down-wash"],
    ["ink", "selection"], ["ink", "up-flash"], ["ink", "down-flash"]]) expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5);
}
expect(contrast(dark["ink"], dark["bg"])).toBeCloseTo(16.27, 1);                  // the value of STYLE.md 3.6
```

`contrast` is the WCAG 2 ratio of two hex colors. Write it in the test file.

- [ ] **Step 2: Run `pnpm test tests/style/tokens.test.ts`.** Expected: FAIL, the tokens are absent.
- [ ] **Step 3: Copy the recipes.** Put the CSS of `STYLE.md` section 16.1 in `src/app/globals.css` with no change. Put the layout of section 16.2 in `src/app/layout.tsx`. Set the title to `.hespTracker`.
- [ ] **Step 4: Write `scripts/check-style.mjs`.** It reads the files of `src/app/` and `src/components/`, but not `globals.css`. It stops with the status 1 and the list of the matches. The checks of `STYLE.md` section 16.7:

| Check | Pattern | Exception |
|---|---|---|
| Raw colors | `#[0-9a-fA-F]{3,8}\b`, `rgb(`, `hsl(` | the `themeColor` lines of `layout.tsx` |
| The `dark:` variant | `dark:` | none |
| Default scales | `shadow-`, `text-(xs\|sm\|base\|lg\|xl)\b`, `bg-(gray\|zinc\|slate\|neutral\|red\|green\|blue)-`, and `rounded-` that is not `rounded-<step>` or `rounded-(l\|r\|t\|b)-<step>`, where `<step>` is `xs`, `sm`, `md`, `lg`, `xl`, or `full` | none |
| Uppercase | the class `uppercase` in a class text | none |
| Emoji | `\p{Emoji_Presentation}`, and the character U+FE0F | none |

- [ ] **Step 5: Write the changes of `STYLE.md` section 16.7 in the same commit.** The search checks read `src/app` and `src/components`, but not `globals.css`. The `themeColor` lines of `layout.tsx` are an exception, because the recipe of section 16.2 holds them. A side form such as `rounded-l-md` is permitted, for the hovered row of a table (section 11.7). For the two page checks: a component does not know the theme, thus one render is applicable to the two themes.
- [ ] **Step 6: Prove the script.** Make a temporary file `src/components/tmp-check.tsx` with `className="bg-zinc-900 dark:rounded-2xl uppercase"` and run `pnpm check:style`. Expected: status 1 with four matches. Delete the file and run again. Expected: status 0.
- [ ] **Step 7: Add `pnpm check:style` to the CI and to `AGENTS.md`.** Run `pnpm test && pnpm check:style`. Expected: PASS. Commit: `💄 feat: add the tokens, the fonts, the theme, and the style checks`.

### Task 2: Base components

**Files:**
- Create: `src/components/display.ts`, `button.tsx`, `pill.tsx`, `num.tsx`, `theme-switch.tsx`, `segmented.tsx`, `field.tsx`, `block-heading.tsx`, `stat-row.tsx`, `list.tsx`, `notice.tsx`, `dialog.tsx`, `empty-state.tsx`, `actor-mark.tsx`, `rel-time.tsx`
- Modify: `STYLE.md` (sections 16.4 and 16.5)
- Test: `tests/components/num.test.tsx`

**Interfaces:**
- Produces (each follows the section of `STYLE.md` in parentheses):

```ts
Button({ variant?: "primary" | "secondary" | "quiet" | "text" | "agent"; destructive?: boolean; ...buttonProps })   // 16.4; destructive adds text-down (11.1)
Pill({ tone: "accent" | "agent" | "up" | "down"; small?: boolean; children })                                       // 16.6
Num({ value: number | null | undefined; kind: "money" | "price" | "qty" | "crypto" | "pct" | "weight"; change?; compact?; currency?; locale?; className? })  // 16.5
ChangePill({ value: number | null; locale?: string })   // in num.tsx: `▲ +0.84%` in an up pill, `▼ −0.42%` in a down pill, `0.00%` as ink-muted text with no pill, `—` for null
toNum(value: string | null | undefined): number | null          // in num.tsx; use it only in the call of <Num> or <ChangePill>
qtyKind(assetClass: string): "crypto" | "qty"                   // "CRYPTO" gives "crypto"
ThemeSwitch()                                                                                                       // 16.3
Segmented({ label: string; options: { value: string; label: string; href?: string }[]; value: string; name?: string; numeric?: boolean })   // 11.3; with `name` it is a form field
Field({ label: string; name: string; error?: string; unit?: string; numeric?: boolean; ...inputProps })             // 11.5
BlockHeading({ id: string; title: string; count?: number; link?: { href: string; label: string } })                 // 11.6
StatRow({ stats: { label: string; value: ReactNode }[] })                                                            // 11.8, a <dl>
List({ children; label: string }), Row({ href?: string; first: ReactNode; second?: ReactNode; right?: ReactNode })   // 11.7, 64px two-line rows, a <ul>
Notice({ tone: "up" | "down"; pill: string; children })                                                              // 11.11, closes after 5 s
Dialog({ open: boolean; title: string; children; confirm: ReactNode; onCancel: () => void })                         // 11.12
EmptyState({ children })                                                                                             // 11.13
ActorMark({ actor: "HUMAN" | "AGENT" | "SYNC"; callsign?: string | null })   // `●` and `You` in ink; `◆` and the callsign, or `◆` and `SYNC`, in agent, type-num-strong (12.1)
RelTime({ at: string; display: Display; full?: boolean })
  // lists: `now`, `2m`, `3h`, `2d`, then `Nov 28` in the time zone of the user; `full` gives `2026-12-08 14:02`; the title is always the full form (5.6)
```

- [ ] **Step 1: Write the failing test.**

```tsx
const html = (el: ReactElement) => renderToStaticMarkup(el);
expect(html(<Num value={236028} kind="money" />)).toContain("236,028.00");
expect(html(<Num value={-2.31} kind="pct" change />)).toContain("−2.31%");        // U+2212
expect(html(<Num value={-2.31} kind="pct" change />)).toContain("text-down");
expect(html(<Num value={0.84} kind="pct" change />)).toContain("+0.84%");
expect(html(<Num value={0} kind="pct" change />)).toContain("text-ink-muted");
expect(html(<Num value={0.04213} kind="price" />)).toContain("0.04213");
expect(html(<Num value={0.8125} kind="crypto" />)).toContain("0.8125");
expect(html(<Num value={null} kind="money" />)).toContain("—");
expect(toNum(null)).toBeNull(); expect(toNum("1284330.12")).toBe(1284330.12);
expect(html(<ChangePill value={0.84} />)).toMatch(/bg-up-wash.*▲.*\+0\.84%/s);
expect(html(<ChangePill value={-0.42} />)).toMatch(/bg-down-wash.*▼.*−0\.42%/s);
expect(html(<ChangePill value={-0.001} />)).not.toMatch(/wash|▼|−/);              // it shows 0.00% with no pill and no sign
const madrid = { now: "2026-12-09T08:00:00.000Z", timeZone: "Europe/Madrid", locale: "en-US" };
expect(html(<RelTime at="2026-12-08T23:30:00.000Z" display={madrid} full />)).toContain("2026-12-09 00:30");   // the local day of the user
expect(html(<RelTime at="2026-12-09T07:58:00.000Z" display={madrid} />)).toContain("2m");
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Copy the recipes of `STYLE.md` sections 16.3 to 16.6, and add the new parts.** `ChangePill` uses the same sign and zero logic as `<Num>`: put that logic in one function of `num.tsx`. Write `destructive` in the recipe of `STYLE.md` 16.4, and `toNum`, `qtyKind`, and `ChangePill` in section 16.5, in the same commit.
- [ ] **Step 4: Write the other components from the rules of `STYLE.md` section 11.** Use real elements (section 15): `<button>`, `<a href>`, `<input>` with `<label>`, `<dl>`, `<ul>`. A glyph next to a word is in its own element with `aria-hidden="true"`. `Dialog` and `Notice` are the only fixed elements.
- [ ] **Step 5: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `💄 feat: add the base components of the style guide`.

### Task 3: Application shell, actions, Sign-in page, Consent page

**Files:**
- Create: `src/app/(app)/layout.tsx`, `src/components/header.tsx`, `footer.tsx`, `command-palette.tsx`, `page-refresh.tsx`, `time-zone-init.tsx`, `src/components/views/sign-in-view.tsx`, `consent-view.tsx`, `src/app/actions/run-action.ts`, `src/app/actions/settings.ts`
- Modify: `src/app/sign-in/page.tsx`, `src/app/consent/page.tsx`
- Test: `tests/app/run-action.test.ts`, `tests/style/views.test.tsx`

**Interfaces:**
- Consumes: `requireHumanActor`, `getDeps`, `listAgents`, `getSettings`, `initTimeZone`, `getPortfolio`, `getClientName`, `CoreError`, `Logger`.
- Produces: `runAction<T>(fn: () => Promise<T>, log: Logger): Promise<ActionResult<T>>`.
- Produces: `initTimeZoneAction(timeZone: string)`, which calls `initTimeZone`.
- Produces: `SignInView({ onSignIn })` and `ConsentView({ clientName: string | null; onAllow; onDeny })`.
- Produces in `tests/fixtures/views.ts`: `renderView(el): { html: string; sections: number; primaries: number }` and `count(html: string, text: string): number`. `sections` is the count of `<section` in the markup. `primaries` is the count of `data-variant="primary"`.

Rules:
- Header (`STYLE.md` 11.14): the logotype `.hespTracker` in `type-logo`, the links `Overview`, `Activity`, `Agents`, `Settings`, the theme switch, and a quiet button `Search` with the key hint `⌘K` and no `◆` (spec 9.4). On a phone: the button is `Search` with no key hint, the links go to a bottom bar, and the theme switch is only in the settings.
- Footer: `<n> agents` (the count of `listAgents`, which gives the agents that are not removed), and the time on the right in `type-num-sm`, in the time zone of the user.
- Command palette (`STYLE.md` 11.9): the placeholder is `Find a symbol, a page, or a command`. The groups are `Symbols` (the positions; an item opens the Position page), `Pages`, and `Commands` (`Switch theme`, `Log out`). There is no group `Agents`.
- Keys (`STYLE.md` 10): `⌘K` or `⌃K` opens the palette, `⎋` closes, `⇧⌘L` changes the theme, and `j`, `k`, `⏎` move in a list that has the focus. The keys `a`, `r`, and `⌃.` are not built.
- `page-refresh.tsx` calls `router.refresh()` when the window gets the focus. Each action calls `revalidatePath("/", "layout")`. This is how a page gets new data without a reload.
- `time-zone-init.tsx` sends `Intl.DateTimeFormat().resolvedOptions().timeZone` to `initTimeZoneAction` once, if the layout says that the time zone is null.
- Sign-in page: one primary button `Log in with GitHub`. Consent page: the name of the client as plain text, a primary button `Allow`, and a secondary button `Deny`. Each page gets its data, and gives it to its view with the handlers.
- An action is always: `requireHumanActor()`, one core call in `runAction`, then `revalidatePath`. `runAction` gets a logger of `createLogger` with a new request id.

- [ ] **Step 1: Write the failing tests.**

```ts
const log = createLogger("t", (line) => lines.push(line));
expect(await runAction(async () => 7, log)).toEqual({ ok: true, data: 7 });
expect(await runAction(async () => { throw new CoreError("NOTHING_TO_UNDO", "This change is already undone."); }, log))
  .toEqual({ ok: false, code: "NOTHING_TO_UNDO", message: "This change is already undone." });
const r = await runAction(async () => { throw new Error("SQLITE_ERROR: no such column secret_x"); }, log);
expect(r).toEqual({ ok: false, code: "INTERNAL", message: "Something went wrong." });        // no detail goes to the browser
expect(lines.join("\n")).toContain("SQLITE_ERROR");                                          // the detail is in the log
// views.test.tsx
for (const el of [<SignInView onSignIn={noop} />, <ConsentView clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />]) {
  const v = renderView(el); expect(v.sections).toBeLessThanOrEqual(4); expect(v.primaries).toBe(1);
}
expect(renderView(<ConsentView clientName="Claude <b>Code</b>" onAllow={noop} onDeny={noop} />).html).toContain("Claude &lt;b&gt;Code&lt;/b&gt;");
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement `runAction`, the shell, the two views, and the two public pages.**
- [ ] **Step 4: Check by hand.** Run `pnpm dev`. Log in. Check the header, the footer, the palette, the keys, and the two themes at the widths 1280px, 800px, and 390px.
- [ ] **Step 5: Run `pnpm test && pnpm check:style && pnpm typecheck && pnpm build`.** Expected: PASS. Commit: `💄 feat: add the application shell, the command palette, and the action helper`.

### Task 4: Overview page and Holdings page

**Files:**
- Create: `src/components/chart.tsx`, `hero.tsx`, `holdings-table.tsx`, `activity-list.tsx`, `activity-sentence.tsx`, `src/components/views/overview-view.tsx`, `holdings-view.tsx`, `src/app/(app)/page.tsx`, `src/app/(app)/holdings/page.tsx`
- Delete: `src/app/page.tsx`
- Modify: `tests/fixtures/views.ts`, `STYLE.md` (section 12.4)
- Test: `tests/style/views.test.tsx`

**Interfaces:**
- Consumes: `getPortfolio`, `getValueSeries`, `listActivity`, `getSettings`, and the types `Portfolio`, `PositionView`, `ValueSeries`, `ActivityView`, `Period`.
- Produces:

```ts
OverviewView({ portfolio: Portfolio; series: ValueSeries; period: Period; activity: ActivityView[]; display: Display })
HoldingsView({ portfolio: Portfolio; display: Display })
Chart({ series: ValueSeries; onPoint?: (index: number | null) => void })       // STYLE.md 14.1
Hero({ label: string; value: Amount | null; currency: string | null; dayChange: Amount | null; dayChangePct: Amount | null;
  series: ValueSeries; period: Period; periodHref: (p: Period) => string; stats: { label: string; value: ReactNode }[]; note?: string; display: Display })
HoldingsTable({ positions: PositionView[]; max?: number; currency: string | null; display: Display })
ActivityList({ items: ActivityView[]; display: Display })
ActivitySentence({ item: ActivityView; display: Display })
```

- Produces in `tests/fixtures/views.ts`: `NOW`, `sampleDisplay`, `samplePortfolio` (the total market value is `1284330.12`), `samplePortfolioOf(n: number)`, `samplePortfolioNoPrice` (one position with no price, and one with a stale price of 4 minutes), `emptyPortfolio`, `sampleSeries`, `emptySeries`, `sampleActivity` (one item of each type of plan 1, typed as `ActivityView[]`). The file says at its top that it holds sample data for the tests.

Rules:
- Overview blocks: the hero, the holdings, and the activity: three `<section>` elements. The holdings and the activity are side by side (`STYLE.md` 7.2: `flex: 2 1 520px` and `flex: 1 1 300px`).
- Hero (`STYLE.md` 13.1): the label `Net asset value`, the value in `type-hero`, the currency code after it, `<ChangePill>` with `dayChangePct`, the money change, and `today`. The period control has `1W`, `1M`, `YTD`, `1Y`, `All` as links with `?period=`. The default is `1M`. The stats are `Invested`, `Unrealized P&L`, and `Realized P&L`. The chart is inside the hero.
- If `totals.incomplete` is true, the hero has the note in `ink-muted`: `Some positions have no price. The total is incomplete.`
- Chart (`STYLE.md` 14.1): one line in `ink`, a flat area at 5%, no grid, no value axis, and the time labels below a hairline. The height is 220px, and 160px on a phone. With the pointer or the arrow keys on a point, the hero shows `points[i].value`, `points[i].change`, and `points[i].changePct`. These values come from the core. The text alternative gives the start, the end, the change, the high, and the low from `series.summary`. With no points, the chart shows its labels and no line.
- **The exception for the chart.** The chart changes each value to a number to calculate the coordinates of its line. This is the only arithmetic with an amount outside the core, and no number of it shows as text. Spec 6.3 has a [Decided] rule that permits a number only in the call of `<Num>`. The owner approved this exception on 2026-12-08. Add one sentence for it to spec 6.3 in the same pull request.
- Holdings (`STYLE.md` 13.2): a `<table>` with `<th scope="col">`. The columns are `Asset`, `Value <currency>`, `Weight`, and `Today`, which shows `dayChangePct`. The rows are in the sequence that the core gives, which is the market value, thus the header `Value` is `ink`. Each row has `data-row="holding"`. The Overview shows a maximum of 8 rows and the link `See all` to `/holdings`. The symbol is a link to `/positions/<assetId>`. A position with no price shows `—`. A stale price shows the value in `ink-muted`, then `· <age>`. The phone hides the weight column.
- The provenance mark `◆` shows after the symbol if `unreviewed` is true. Its `aria-label` and its `title` are `Changed by an agent. Not reviewed yet.` This text is shorter than the tooltip of `STYLE.md` 12.4: write the text of the first version in section 12.4 in the same commit.
- Activity: the five most recent items (`STYLE.md` 12.3), each a link to `/activity/<id>` with `prefetch={false}`, and the link `See all` to `/activity`. The status pill is `✓ Done` or `✕ Failed`.
- Empty state: if the portfolio has no position, the holdings block shows one sentence, `No positions yet`, and a link `Connect an agent` to `/settings#connect`. There is no agent button. The hero then shows `—` for the value.
- Sentences of `ActivitySentence`, with each amount through `<Num>`:

| Type | Sentence |
|---|---|
| `OPERATIONS_ADDED`, one operation | `Bought <quantity> <SYMBOL> at <unit price>` or `Sold <quantity> <SYMBOL> at <unit price>` |
| `OPERATIONS_ADDED`, more than one | `Recorded <n> operations` |
| `OPERATION_VOIDED` | `Voided a buy of <quantity> <SYMBOL>` or `Voided a sell of <quantity> <SYMBOL>` |
| `OPERATION_RESTORED` | `Restored a buy of <quantity> <SYMBOL>` or `Restored a sell of <quantity> <SYMBOL>` |
| `UNDO` | `Undid a change` |
| `ACCOUNT_CREATED` | `Created the account <account name> on <platform name>` |
| `AGENT_ADDED` | `Connected the agent <callsign>` |
| `AGENT_REMOVED` | `Removed the agent <callsign>` |

`<n>` is the length of `data.operations`. Plan 3 adds the sentences for `SYNC_RUN`, `CONNECTION_ADDED`, and `CONNECTION_REMOVED`. Until then, these types give `Changed the portfolio`.

- [ ] **Step 1: Write the failing test.**

```tsx
const o = renderView(<OverviewView portfolio={samplePortfolio} series={sampleSeries} period="1M" activity={sampleActivity} display={sampleDisplay} />);
expect(o.sections).toBe(3); expect(o.primaries).toBe(0);
expect(o.html).toContain("1,284,330.12");                                   // the hero value of the fixture, formatted by <Num>
expect(o.html).toContain("Bought"); expect(o.html).toContain("Created the account");
expect(o.html).not.toMatch(/Approve|Ask an agent|Cash|Dividends/);          // parts that the first version does not build
const many = renderView(<OverviewView portfolio={samplePortfolioOf(12)} series={sampleSeries} period="1M" activity={[]} display={sampleDisplay} />);
expect(count(many.html, 'data-row="holding"')).toBe(8); expect(many.html).toContain("See all");          // Review Focus 4
const e = renderView(<OverviewView portfolio={emptyPortfolio} series={emptySeries} period="1M" activity={[]} display={sampleDisplay} />);
expect(e.html).toContain("No positions yet"); expect(e.html).toContain('href="/settings#connect"'); expect(e.html).toContain("—");   // Review Focus 2
const np = renderView(<HoldingsView portfolio={samplePortfolioNoPrice} display={sampleDisplay} />);
expect(np.html).toContain("—"); expect(np.html).toMatch(/· 4m/);                                         // Review Focus 3
expect(renderView(<OverviewView portfolio={samplePortfolioNoPrice} series={sampleSeries} period="1M" activity={[]} display={sampleDisplay} />).html).toContain("The total is incomplete");
expect(count(renderView(<HoldingsView portfolio={samplePortfolioOf(12)} display={sampleDisplay} />).html, 'data-row="holding"')).toBe(12);   // the full list
expect(np.html).toContain("Changed by an agent. Not reviewed yet.");
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement the components, the two views, and the two pages.** A page calls `requireHumanActor()`, then the core functions, then gives the results to its view. `display` is `{ now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale }`.
- [ ] **Step 4: Check by hand.** Record operations with your agent. Check the Overview and the Holdings page in the two themes and at the three widths. Move the pointer on the chart.
- [ ] **Step 5: Run `pnpm test && pnpm check:style && pnpm typecheck && pnpm build`.** Expected: PASS. Commit: `✨ feat: add the Overview page and the Holdings page`.

### Task 5: Activity page

**Files:**
- Create: `src/components/ledger.tsx`, `src/components/views/activity-page-view.tsx`, `src/app/(app)/activity/page.tsx`
- Modify: `tests/fixtures/views.ts` (`sampleOperations`: one of each origin)
- Test: `tests/style/views.test.tsx` (add the cases)

**Interfaces:**
- Consumes: `listActivity`, `listOperations`, `ActivityList`.
- Produces: `ActivityPageView({ filter: "ALL" | "AGENTS" | "YOU"; items: ActivityView[]; nextCursor: string | null; operations: OperationView[]; nextOperationsCursor: string | null; assetId?: string; display: Display })`, `Ledger({ operations: OperationView[]; display: Display })`.

Rules:
- Blocks: the filter, the activity list, and the ledger: three `<section>` elements. The ledger section has the id `ledger`.
- The filter is a segmented control with `All`, `Agents`, `You`, as links with `?filter=`. `Agents` shows the items of the MCP clients and of the sync.
- The activity list is the full list. A link `Older` gets the next page with `?cursor=`. The ledger has its own link `Older` with `?opsCursor=`.
- Ledger (`STYLE.md` 13.3): the first line has a pill for the type (`Buy` up, `Sell` down), the symbol, and the quantity with `qtyKind(asset.assetClass)`. The second line has the date, the source, and the note as plain text. The right side shows `amount` with the kind `money`. The source is `◆` and the callsign for the origin `AGENT`, `Broker` for `SYNC`, and `Manual` for `MANUAL`. A voided operation shows `Voided` in `ink-muted` on its second line.
- The query `?assetId=` filters the ledger for one asset.

- [ ] **Step 1: Write the failing test.**

```tsx
const note = "<script>alert(1)</script> **bold**";
const a = renderView(<ActivityPageView filter="ALL" items={sampleActivity} nextCursor={null}
  operations={[{ ...sampleOperations[0], note }, ...sampleOperations.slice(1)]} nextOperationsCursor="c2" display={sampleDisplay} />);
expect(a.sections).toBe(3); expect(a.primaries).toBe(0);
expect(a.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; **bold**");          // plain text (Review Focus 1)
expect(a.html).not.toContain("<script>alert"); expect(a.html).not.toContain("<strong>");
expect(a.html).toContain("Broker"); expect(a.html).toContain("Manual"); expect(a.html).toContain("◆");   // the origin of each operation
expect(a.html).toContain("20,000.00");                                               // the amount of the fixture, from the core
expect(a.html).toContain("You"); expect(a.html).toContain("●");                      // the human as an actor
expect(a.html).toContain('id="ledger"'); expect(a.html).toContain("opsCursor=c2");
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `✨ feat: add the Activity page with the ledger`.

### Task 6: Activity item page and the undo

**Files:**
- Create: `src/components/views/activity-item-view.tsx`, `src/components/mark-reviewed.tsx`, `src/app/(app)/activity/[id]/page.tsx`, `src/app/actions/activity.ts`
- Modify: `tests/fixtures/views.ts` (`sampleDetail`, `sampleDetailOf(n)`)
- Test: `tests/style/views.test.tsx` (add the cases)

**Interfaces:**
- Consumes: `getActivityItem`, `markActivityReviewed`, `undoActivity`, `runAction`, `Ledger`.
- Produces: `undoActivityAction(activityId: string): Promise<ActionResult<{ activityId: string }>>`, `markReviewedAction(activityId: string)`, `ActivityItemView({ item: ActivityDetail; showAll: boolean; onUndo: () => Promise<ActionResult<unknown>>; display: Display })`.

Rules:
- The page shows the actor, the status pill, the full time, the sentence, the changes, and the trace: a maximum of three `<section>` elements.
- The changes are the operations of the item, as rows of the ledger. The block shows a maximum of 8 rows. With more, a link `See all` adds `?all=1`, and the page then shows all the rows.
- The trace (`STYLE.md` 12.5) is a list of the tool calls: the tool name in `type-num`, the arguments as plain text in `ink-muted`, and on the right the status and the duration as `<n> ms`. The arguments show their first 200 characters, and the full text is in the `title`.
- The `Undo` button is a text button. It shows only if `item.canUndo` is true. After the undo, a notice shows `✓ Done`, and the page shows the operations as voided and no `Undo` button. If the action fails, the notice shows `✕ Failed` and the message.
- The open of the page marks the item as reviewed. The page puts `<MarkReviewed>` next to the view. It is a client component that calls `markReviewedAction` in an effect. Do not call `markActivityReviewed` while the server makes the page, because a prefetch of a link must not mark an item.
- There is no reason text and no `◆ Ask why` button (spec 9.4).

- [ ] **Step 1: Write the failing test.**

```tsx
const d = renderView(<ActivityItemView item={sampleDetail} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
expect(d.sections).toBeLessThanOrEqual(3); expect(d.primaries).toBe(0);
expect(d.html).toContain("add_operations"); expect(d.html).toContain("12 ms"); expect(d.html).toContain("Undo");
expect(renderView(<ActivityItemView item={{ ...sampleDetail, canUndo: false }} showAll={false} onUndo={noopAction} display={sampleDisplay} />).html).not.toContain("Undo");
expect(d.html).not.toMatch(/Ask why|Approve|Reject/);
const big = renderView(<ActivityItemView item={sampleDetailOf(12)} showAll={false} onUndo={noopAction} display={sampleDisplay} />);
expect(count(big.html, 'data-row="operation"')).toBe(8); expect(big.html).toContain("all=1");            // Review Focus 4
expect(count(renderView(<ActivityItemView item={sampleDetailOf(12)} showAll={true} onUndo={noopAction} display={sampleDisplay} />).html, 'data-row="operation"')).toBe(12);
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Check by hand (check 2 of spec 12).** Record an operation with one sentence in your agent. The Overview shows it with `◆` and the callsign. Open the item: the mark goes away from the holdings row. Use `Undo`: the position goes away. Use `Undo` on the new item: the position comes back.
- [ ] **Step 5: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `✨ feat: add the Activity item page with the trace and the undo`.

### Task 7: Agents page

**Files:**
- Create: `src/components/views/agents-view.tsx`, `src/app/(app)/agents/page.tsx`, `src/app/actions/agents.ts`
- Modify: `tests/fixtures/views.ts` (`sampleAgents`)
- Test: `tests/style/views.test.tsx` (add the cases)

**Interfaces:**
- Consumes: `listAgents`, `updateAgent`, `removeAgent`.
- Produces: `updateAgentAction(agentId, patch: { callsign?: string; name?: string })`, `removeAgentAction(agentId)`, `AgentsView({ agents: AgentView[]; onUpdate: (agentId: string, patch) => Promise<ActionResult<unknown>>; onRemove: (agentId: string) => Promise<ActionResult<unknown>>; display: Display })`.

Rules:
- One block: the list of the agents that are not removed. Each row has `◆` and the callsign, the name as plain text, and the last use as a relative time.
- Each row has a text button `Edit` and a destructive button `Remove`. `Edit` changes the two texts of the row into two fields (callsign, name) with a secondary button `Save` and a text button `Cancel`.
- `Remove` opens a confirm dialog: `Remove this agent? It loses its access. Its past changes stay in the activity.`
- An error of the core shows as the field error (`STYLE.md` 11.5): `CALLSIGN_INVALID` and `CALLSIGN_TAKEN` under the callsign field.
- With no agent: the empty state with the link `Connect an agent` to `/settings#connect`.
- There are no modes `Auto`, `Ask`, `Off`, and no pause (spec 9.4).

- [ ] **Step 1: Write the failing test.**

```tsx
const g = renderView(<AgentsView agents={sampleAgents} onUpdate={noopAction} onRemove={noopAction} display={sampleDisplay} />);
expect(g.sections).toBe(1); expect(g.primaries).toBe(0);
expect(g.html).toContain("◆"); expect(g.html).toContain("Edit"); expect(g.html).toContain("Remove");
expect(g.html).not.toMatch(/\bAuto\b|\bAsk\b|\bOff\b|Pause/);
expect(renderView(<AgentsView agents={[]} onUpdate={noopAction} onRemove={noopAction} display={sampleDisplay} />).html).toContain('href="/settings#connect"');
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Check by hand (check 3 of spec 12).** On the deploy, remove your agent in the Agents page. Call a tool with the agent. Expected: the call fails with a 401 status, and the agent asks for a new login. Give the new consent and call a tool. Expected: the agent comes back with the same callsign, and the Activity page shows a new `Connected the agent` item.
- [ ] **Step 5: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `✨ feat: add the Agents page`.

### Task 8: Position page

**Files:**
- Create: `src/components/views/position-page-view.tsx`, `src/app/(app)/positions/[assetId]/page.tsx`
- Modify: `tests/fixtures/views.ts` (`samplePosition`, `sampleManualPosition`)
- Test: `tests/style/views.test.tsx` (add the cases)

**Interfaces:**
- Consumes: `getPosition`, `getValueSeries` with `assetId`, `listOperations` with `assetId`, `Hero`, `Ledger`.
- Produces: `PositionPageView({ position: PositionView; series: ValueSeries; period: Period; operations: OperationView[]; hasMoreOperations: boolean; currency: string | null; display: Display })`.

Rules:
- The page has the hero of the position, with its chart inside, and the operations: two `<section>` elements. The sequence on the screen is the hero, the chart, the operations (spec 9.2).
- Hero: the label is the symbol and the name, the value is the market value, and the change is the change of the day. The stats are `Quantity`, `Average cost`, `Invested`, `Price` with its time, `Unrealized P&L`, `Realized P&L`, and `Weight`. With more than one account, one line gives the quantity in each account.
- If `historyIncomplete` is true, the note of the hero, in `accent-ink`, says: `The history of this position is incomplete. Record the missing purchase with your agent.`
- A `MANUAL` asset shows `—` for the value, the price, and the weight, and its chart has no line.
- Operations: the page asks `listOperations` for 8 rows. If a next page exists, the link `See all` goes to `/activity?assetId=<id>#ledger`.
- `getPosition` gives `NOT_FOUND` for an asset of a different user: the page calls `notFound()`.

- [ ] **Step 1: Write the failing test.**

```tsx
const props = { series: sampleSeries, period: "1M" as const, operations: sampleOperations, hasMoreOperations: true, currency: "EUR", display: sampleDisplay };
const p = renderView(<PositionPageView position={samplePosition} {...props} />);
expect(p.sections).toBe(2); expect(p.primaries).toBe(0);
expect(p.html).toContain("Average cost"); expect(p.html).not.toContain("is incomplete");
expect(p.html).toContain(`/activity?assetId=${samplePosition.asset.id}#ledger`);
expect(renderView(<PositionPageView position={{ ...samplePosition, historyIncomplete: true }} {...props} />).html).toContain("Record the missing purchase");
expect(renderView(<PositionPageView position={sampleManualPosition} {...props} />).html).toContain("—");
```

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `✨ feat: add the Position page`.

### Task 9: Settings page and the deletion of a user account

**Files:**
- Create: `src/core/delete-user.ts`, `src/db/queries/delete-user.ts`, `src/components/views/settings-view.tsx`, `src/app/(app)/settings/page.tsx`, `src/app/actions/account.ts`
- Modify: `src/core/index.ts`, `src/app/actions/settings.ts`, `tests/core/isolation.test.ts`, `tests/fixtures/views.ts` (`sampleSettings`)
- Test: `tests/core/delete-user.test.ts`, `tests/style/views.test.tsx` (add the cases)

**Interfaces:**
- Consumes: `getSettings`, `updateSettings`, `env.BETTER_AUTH_URL`, `rawQuery`, `makeTwoUsers`.
- Produces: `deleteUserAccount(deps, actor): Promise<void>` in the core. It gives `NOT_ALLOWED` if the actor is not the human.
- Produces: `updatePreferencesAction(formData)`, `deleteAccountAction()`, `signOutAction()`, and `SettingsView({ settings: Settings; mcpUrl: string; onSave; onSignOut; onDelete; exchanges?: ReactNode; display: Display })`. Plan 3 gives the `exchanges` block.

Rules:
- Blocks, in sequence: `Connect an agent` (with the id `connect`), the exchanges block (absent until plan 3), `Preferences`, and `Account`.
- `Connect an agent`: the URL of the MCP server, which is `env.BETTER_AUTH_URL` and `/api/mcp`, as text that the user can copy. Short instructions for Claude Code (`claude mcp add --transport http hesptracker <url>`) and for a custom connector of Claude.
- `Preferences`: the base currency (the field is disabled if `settings.baseCurrencyLocked` is true), the time zone, the theme (`Light`, `Dark`, `System`: `STYLE.md` 16.3), and the locale. One secondary button `Save`. The theme stays in the browser, as `STYLE.md` says. An error of the core shows as the field error.
- `Account`: a text button `Log out`, and a destructive button `Delete account` with a confirm dialog: `Delete your user account and all your data? You cannot undo this.` After the deletion, the action ends the session and goes to `/sign-in`.
- `deleteUserAccount` removes, in one transaction, each record of the user: the tool calls, the operations, the exchange connections, the activity, the agents, the accounts, the settings, the `MANUAL` assets of the user, the OAuth tokens and consents, the sessions, the linked accounts, and the user. This is the only function that deletes an activity item.

- [ ] **Step 1: Write the failing test for the deletion.** The test inserts one `exchange_connection` row for user A with `rawQuery`, because the functions for that table come in plan 3. The helpers `userColumns` and `countWhere` of the test file also use `rawQuery`.

```ts
// user A has an account, operations, a MANUAL asset, an agent, tool calls, activity, settings, a consent, and an exchange_connection row
await deleteUserAccount(deps, A.human);
for (const { table, column } of await userColumns(deps.db))             // each table with a column user_id, userId, or owner_user_id
  expect(await countWhere(deps.db, table, column, A.userId), table).toBe(0);
expect(await countWhere(deps.db, "user", "id", A.userId)).toBe(0);
expect((await getPortfolio(deps, B.human)).positions).toHaveLength(1);  // the data of user B stays
expect(await countWhere(deps.db, "asset", "source", "KRAKEN")).toBeGreaterThan(0);   // the global catalogue stays
await expect(deleteUserAccount(deps, B.agent)).rejects.toMatchObject({ code: "NOT_ALLOWED" });   // an agent cannot delete a user account
expect((await getPortfolio(deps, B.human)).positions).toHaveLength(1);
```

`userColumns` reads `sqlite_master` and `PRAGMA table_info`, so that a new table with a user column is in the test with no change.

- [ ] **Step 2: Run the test.** Expected: FAIL.
- [ ] **Step 3: Implement `deleteUserAccount`.** Add a case to `tests/core/isolation.test.ts`: after `deleteUserAccount` of user B, `snapshotOfUser` of user A is the same.
- [ ] **Step 4: Write the failing view test.**

```tsx
const handlers = { onSave: noopAction, onSignOut: noopAction, onDelete: noopAction };
const s = renderView(<SettingsView settings={{ ...sampleSettings, baseCurrencyLocked: true }} mcpUrl="https://example.test/api/mcp" {...handlers} display={sampleDisplay} />);
expect(s.sections).toBe(3); expect(s.primaries).toBe(0);
expect(s.html).toContain("https://example.test/api/mcp"); expect(s.html).toContain('id="connect"');
expect(s.html).toMatch(/<input[^>]*name="baseCurrency"[^>]*disabled/);
expect(s.html).toContain("Log out"); expect(s.html).toContain("Delete account");
const withBlock = renderView(<SettingsView settings={sampleSettings} mcpUrl="x" {...handlers} exchanges={<section>Exchanges</section>} display={sampleDisplay} />);
expect(withBlock.sections).toBe(4);
```

- [ ] **Step 5: Implement the view, the page, and the actions.**
- [ ] **Step 6: Run `pnpm test && pnpm check:style && pnpm typecheck`.** Expected: PASS. Commit: `✨ feat: add the Settings page and the deletion of a user account`.

### Task 10: Final checks and the documents

**Files:**
- Modify: `tests/style/views.test.tsx`, `AGENTS.md`, `README.md`

- [ ] **Step 1: Make the view test complete.** Make sure that `tests/style/views.test.tsx` has a case for each view: `SignInView`, `ConsentView`, `OverviewView`, `HoldingsView`, `ActivityPageView`, `ActivityItemView`, `AgentsView`, `PositionPageView`, and `SettingsView`. Each case asserts the count of the sections (a maximum of four) and the count of the primary buttons (a maximum of one). Make sure that no view file imports from `src/app/actions/`.
- [ ] **Step 2: Run all the checks.** Run `pnpm lint && pnpm typecheck && pnpm check:style && pnpm test && pnpm build`. Expected: all pass.
- [ ] **Step 3: Do the checks by hand of spec 12 on the deploy.** Check 2 (one sentence, the author, the mark, the undo), check 3 (the removal of an agent, Task 7), and check 5 (a page that is not public gives no data without a session: open each route of this plan in a private window, and expect the Sign-in page).
- [ ] **Step 4: Check the accessibility rules of `STYLE.md` section 15 by hand.** Use each page with the keyboard only. Zoom the text to 200%. Check the two themes.
- [ ] **Step 5: Update the documents.** `AGENTS.md`: the command `pnpm check:style`. `README.md`: the pages and how to connect an agent.
- [ ] **Step 6: Commit and open the pull request.** `✅ test: add the page checks of the style guide`. In the pull request, give an answer to each question of `JUDGES_QUESTIONS.md` that this part changes. Also write which agent and model built this part, which errors you found, and which part is yours (questions 6, 7, and 10 of the second list).

## Spec coverage

| Spec | Task |
|---|---|
| 9.1 rules of `STYLE.md`, 16.7 checks in CI | 1, 10 |
| 9.2 Sign-in, Consent | 3 |
| 9.2 Overview, Holdings | 4 |
| 9.2 Activity | 5 |
| 9.2 Activity item, 7.5 review | 6 |
| 9.2 Agents | 7 |
| 9.2 Position | 8 |
| 9.2 Settings (without the exchanges block) | 9 |
| 9.3 actions of the human, plain text | 3, 5, 6, 7, 9 |
| 9.4 parts that the first version does not build | 3, 4, 6, 7 (the tests assert their absence) |
| 6.3 only `<Num>` formats an amount | 2, 4 (the chart exception) |
| 6.5 the browser gives the time zone; the display uses it | 2, 3 |
| 10 deletion | 9 |
| 12 isolation after the deletion | 9 |
| 12 checks by hand 2, 3, and 5 | 6, 7, 10 |

Not in this plan: the exchanges block of the Settings page, the sentences of the sync items, and the detail of a sync item (plan 3).
