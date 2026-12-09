# The Scheduler in the Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Next.js server starts the price job and the sync job by itself each day, and the parts that only Vercel uses go.

**Architecture:** `src/lib/scheduler.ts` holds the timers and no rule of a job. `src/instrumentation.ts` (the `register` function of Next.js, which runs one time when the server starts) gives it the two jobs. Each job calls the same core function that its job route calls today. Then `vercel.json`, the job routes, the secret check, and `CRON_SECRET` go.

**Tech Stack:** TypeScript, Next.js 16 (`instrumentation.ts`), Vitest with fake timers. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-09-in-process-scheduler-design.md`. It changes the core spec `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md`.

## Global Constraints

- No new dependency.
- No change in `src/core/`, `src/db/`, `src/mcp/tools/`, or `src/components/`. The rules and the limits of the jobs do not change.
- The price job runs each day at 03:00 UTC. The sync job runs each day at 04:00 UTC.
- No job runs when the server starts.
- A log line never holds a secret, a token, or an exchange key.
- Read `node_modules/next/dist/docs/app/guides/instrumentation.md` before you write `src/instrumentation.ts`.
- Each comment and each doc line uses the simple style of the repository (see `AGENTS.md`).
- Before each commit: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:style`. Commit message: `<emoji> <type>: <what changes>`.

## Review Focus

1. **A timer that fires some milliseconds before its time.** The job must run one time, not two times. Test in Task 1 ("does not run a job twice when the timer fires early").
2. **A job that throws.** The schedule of that job must continue, and the error must be in the log. Test in Task 1.
3. **A restart of the server.** No job runs at the start. Test in Task 1.
4. **A variable of the environment that is absent when the server starts.** `register` loads `src/lib/env.ts`. The result must be a clear error that names the variable, not a server that hangs. Check by hand in Task 2, Step 7; write the result in `README.md` only if the behaviour that the reader sees changes.
5. **`next build`.** The build must complete and must run no job. Check in Task 2, Step 6. The timers use `unref`, thus a timer cannot keep the build process in operation.

---

### Task 1: The scheduler

**Files:**
- Create: `src/lib/scheduler.ts`
- Test: `tests/lib/scheduler.test.ts`

**Interfaces:**
- Consumes: `Logger` of `@/core/deps` (`info(message, fields?)`, `error(message, fields?)`).
- Produces:

```ts
// A job of the schedule: it runs each day at hourUtc:00 UTC.
export type Job = { name: string; hourUtc: number; run: () => Promise<unknown> };

// The first time of hourUtc:00:00.000 UTC that is after `after` (never equal to it).
export function nextRunAt(after: Date, hourUtc: number): Date;

// Sets one timer for each job. Gives the function that stops all the timers.
export function startScheduler(jobs: Job[], deps: { now: () => Date; log: Logger }): () => void;
```

- [ ] **Step 1: Write the failing tests**

`tests/lib/scheduler.test.ts`. Use `vi.useFakeTimers()` in `beforeEach` and `vi.useRealTimers()` in `afterEach`. A helper `job(name, hourUtc)` gives a `Job` whose `run` is a `vi.fn()` that resolves. The logger is `{ info: vi.fn(), error: vi.fn() }`. The default clock is `() => new Date()`, which reads the fake time.

```ts
describe("nextRunAt", () => {
  it("gives the next time of the hour, never the same instant", () => {
    expect(nextRunAt(new Date("2026-12-09T02:59:59.999Z"), 3)).toEqual(new Date("2026-12-09T03:00:00.000Z"));
    expect(nextRunAt(new Date("2026-12-09T03:00:00.000Z"), 3)).toEqual(new Date("2026-12-10T03:00:00.000Z"));
    expect(nextRunAt(new Date("2026-12-31T23:30:00.000Z"), 3)).toEqual(new Date("2027-01-01T03:00:00.000Z"));
  });
});

describe("startScheduler", () => {
  it("runs no job at the start, then each job at its hour, each day", async () => {
    vi.setSystemTime(new Date("2026-12-09T02:59:00.000Z"));
    const prices = job("prices", 3), sync = job("sync", 4);
    startScheduler([prices, sync], { now, log });
    await vi.advanceTimersByTimeAsync(59_999);
    expect(prices.run).toHaveBeenCalledTimes(0);                       // 02:59:59.999
    await vi.advanceTimersByTimeAsync(1);
    expect(prices.run).toHaveBeenCalledTimes(1);                       // 03:00
    expect(sync.run).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(sync.run).toHaveBeenCalledTimes(1);                         // 04:00
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(prices.run).toHaveBeenCalledTimes(2);                       // the next day
    expect(sync.run).toHaveBeenCalledTimes(2);
  });

  it("logs a job that throws, and runs it again the next day", async () => {
    vi.setSystemTime(new Date("2026-12-09T02:59:00.000Z"));
    const prices = job("prices", 3);
    prices.run.mockRejectedValueOnce(new Error("the database is not available"));
    startScheduler([prices], { now, log });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(log.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ job: "prices", error: expect.any(Error) }));
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(prices.run).toHaveBeenCalledTimes(2);
  });

  it("does not run a job twice when the timer fires early", async () => {
    vi.setSystemTime(new Date("2026-12-09T02:59:00.000Z"));
    const prices = job("prices", 3);
    // Before 03:00 the clock is exact. From 03:00 of the timers it is 5 ms behind them: for this
    // clock, the timer of 03:00 fires at 02:59:59.995.
    const three = Date.parse("2026-12-09T03:00:00.000Z");
    const lateClock = () => new Date(Date.now() - (Date.now() >= three ? 5 : 0));
    startScheduler([prices], { now: lateClock, log });
    await vi.advanceTimersByTimeAsync(60_000 + 60_000);
    expect(prices.run).toHaveBeenCalledTimes(1);
  });

  it("runs no job after the stop", async () => {
    vi.setSystemTime(new Date("2026-12-09T02:59:00.000Z"));
    const prices = job("prices", 3);
    const stop = startScheduler([prices], { now, log });
    stop();
    await vi.advanceTimersByTimeAsync(48 * 60 * 60 * 1000);
    expect(prices.run).toHaveBeenCalledTimes(0);
  });
});
```

- [ ] **Step 2: Run the tests to make sure that they fail**

Run: `pnpm test tests/lib/scheduler.test.ts`
Expected: FAIL, because `@/lib/scheduler` does not exist.

- [ ] **Step 3: Write `src/lib/scheduler.ts`**

The decisions that the signatures and the tests do not give:

- For each job, keep the time of its next run, `due`. At the start, `due = nextRunAt(now(), hourUtc)`. After a run, `due = nextRunAt(the later of now() and the old due, hourUtc)`. This is the protection against a timer that fires early.
- The delay of the timer is `due - now()`, and not less than 0. Call `unref()` on each timer.
- The timer of a job is set again only after its run ends (with a result or with an error). Thus two runs of one job never overlap.
- At the start, write one `log.info` line for each job, with the fields `{ job, nextRun }` (`nextRun` is the ISO text of `due`).
- When a run throws, write `log.error("A job of the schedule failed.", { job, error })`.
- The file imports nothing from `next`, and reads no environment variable.

- [ ] **Step 4: Run the tests to make sure that they pass**

Run: `pnpm test tests/lib/scheduler.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scheduler.ts tests/lib/scheduler.test.ts
git commit -m "✨ feat: add a scheduler of daily jobs for the server"
```

---

### Task 2: Start the scheduler in the server, and remove the parts of Vercel

**Files:**
- Create: `src/instrumentation.ts`
- Delete: `vercel.json`, `src/app/api/jobs/prices/route.ts`, `src/app/api/jobs/sync/route.ts`, `src/lib/job-auth.ts`
- Modify: `src/lib/env.ts`, `src/app/(app)/settings/page.tsx`, `src/app/api/mcp/route.ts`, `.env.example`, `Dockerfile`, `.github/workflows/ci.yml`, `tests/setup.ts`, `tests/lib/env.test.ts`, `tests/routes/access.test.ts`
- Modify (docs): `docs/superpowers/specs/2026-12-08-hesptracker-core-design.md`, `AGENTS.md`, `README.md`

**Interfaces:**
- Consumes: `startScheduler` and `Job` of Task 1; `refreshPrices(deps, {})` and `syncAllConnections(syncDeps)` of `@/core`; `getDeps()` of `@/lib/deps`; `getSyncDeps()` of `@/lib/sync-deps`; `createLogger(requestId)` of `@/lib/log`.
- Produces: `export async function register(): Promise<void>` in `src/instrumentation.ts`.

- [ ] **Step 1: Write `src/instrumentation.ts`**

- `register` does nothing if `process.env.NEXT_RUNTIME !== "nodejs"`.
- It loads its modules with `await import(...)` inside `register`, after that check, as the Next.js guide says.
- It calls `startScheduler` with these two jobs, the clock `() => new Date()`, and the logger `createLogger("scheduler")`:

| `name` | `hourUtc` | `run` |
| --- | --- | --- |
| `"prices"` | `3` | `refreshPrices(getDeps(), {})`, then one `info` line with `{ job, updated, failed }` |
| `"sync"` | `4` | `syncAllConnections(getSyncDeps())`, then one `info` line with `{ job, runs, failed }` |

- Each run calls `getDeps()` or `getSyncDeps()` again, so that each run has its own request id in the log, as a job route has today.
- The top comment of the file says what the file replaces (the scheduler of the host) and names the design document.

- [ ] **Step 2: Remove the job routes, the secret check, and `vercel.json`**

Delete the four files of the list above. Then remove the folder `src/app/api/jobs/`.

- [ ] **Step 3: Remove `CRON_SECRET`**

- `src/lib/env.ts`: remove the key from `schema` and from `EXPECTED`. In the comment of `parseEnv`, replace the example `"CRON_SECRET="` with `"DATABASE_AUTH_TOKEN="`.
- `.env.example`: remove the three lines of `CRON_SECRET` and the empty line before them.
- `Dockerfile`: remove the line `CRON_SECRET=build-cron-secret-0123456789 \`.
- `.github/workflows/ci.yml`: remove the line of `CRON_SECRET`.
- `tests/setup.ts`: remove the line of `CRON_SECRET`.
- `tests/lib/env.test.ts`: remove `CRON_SECRET` from `ok` and from `REQUIRED`. In "names an absent or invalid variable", replace the first line with `expect(() => parseEnv({ ...ok, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);`. In "lists each bad variable and holds no value", remove `CRON_SECRET: "short-cron"`, the name in the list, and `|short-cron` in the pattern.

- [ ] **Step 4: Remove the tests of the job routes and the settings of Vercel**

- `tests/routes/access.test.ts`: remove the two `describe` blocks "GET /api/jobs/prices" and "GET /api/jobs/sync" with their comments, the two imports of the job routes, and the imports `readFileSync` and `join` if nothing else uses them.
- `src/app/(app)/settings/page.tsx` and `src/app/api/mcp/route.ts`: remove `export const maxDuration = 60;` and the comment line above it.

- [ ] **Step 5: Run the checks**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm check:style`
Expected: each command passes. `grep -rn "CRON_SECRET\|job-auth\|api/jobs\|maxDuration" src tests .github Dockerfile .env.example` gives no line.

- [ ] **Step 6: Check the build**

Run `pnpm build` with the test values of `.github/workflows/ci.yml`.
Expected: the build completes and returns to the shell. The list of routes has no `/api/jobs/...` line. The output has no log line of a job that ran.

- [ ] **Step 7: Check the server by hand**

1. Build the Docker image and run a container with test values (the commands of `README.md`, without `CRON_SECRET`). Expected: the log has one line for each job with `"nextRun"`: the next 03:00 UTC for `prices`, and the next 04:00 UTC for `sync`. `GET /sign-in` gives 200. `GET /api/jobs/prices` gives 404.
2. Run a container with no variable but `DATABASE_URL`. Record what the reader sees: does the server stop, or does it give an error at a request? In the two cases the log must name the absent variables and show no value.

If a result is different from the expected result, stop and find the cause before the next step.

- [ ] **Step 8: Change the docs**

Core spec (`2026-12-08-hesptracker-core-design.md`):

| Where | New text |
| --- | --- |
| Section 3, row "A. One application": "the auth routes, and the job routes" | "the auth routes, and the scheduler of the daily jobs" |
| The same row: "But a scheduled job has a time limit for each run, thus the sync must work in small pages." | "The sync works in small pages, thus a run is short and a run that stops can continue later." |
| The diagram of the architecture | No external scheduler line. The box "Job routes /api/jobs/*" becomes "Scheduler (in the server)". |
| The row "Job routes" of the table of the layers | "**Scheduler** — Starts the sync and the price update each day, in the server process (`src/instrumentation.ts`, `src/lib/scheduler.ts`). — Hold rules. It calls the core." |
| 8.2 "Resumable." | "The cursor makes each run short." Remove the sentence about the time limit of a scheduled job. |
| 8.3, the sentence "The frequency of the scheduler depends on the plan of the host, and a crypto price changes quickly." | "The scheduler runs one time each day, and a crypto price changes quickly." |
| Section 10, row "Job routes" | Remove the row. |
| Section 11, row "Deploy" | "A Docker image: one container that runs the server, with a SQLite file in a volume. The scheduler of the daily jobs is in the server (see `2026-12-09-in-process-scheduler-design.md`), thus the host must keep one server process in operation. — Proposal" |
| Section 11, row "Database" and "Why libSQL" | "A local file in development and in the Docker container. A hosted Turso database is possible." and "libSQL is SQLite with a network mode, thus the same code operates with a local file and with a hosted database." |
| Section 12, row "Access" | Remove the sentence about the job route. |

`AGENTS.md`: rule 4 ("the job routes" becomes "the scheduler"); the lines `app/` and `lib/` of the structure (no `api/jobs`, no `job-auth.ts`; add `scheduler.ts` and `src/instrumentation.ts`); the two Docker rows of the commands (no sentence about a scheduler that is absent); the row "Deploy" of the stack ("A Docker image (`Dockerfile`)"); the last line of "Secrets and security" (remove "A job route needs its secret.").

`README.md`: in "The solution", "a daily job" stays correct. In "Tech stack", remove the row of Vercel, and change the row of Docker to "The deploy: one container runs the application and its scheduler of the daily jobs (`Dockerfile`)."

Then run: `grep -rn -i "vercel" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next --exclude-dir=plans --exclude-dir=.agents --exclude-dir=.claude .`
Expected: only lines of the design document `2026-12-09-in-process-scheduler-design.md`, which tells the history, and lines of `.gitignore`.

- [ ] **Step 9: Run the checks again, then commit**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm check:style`

```bash
git add -A
git commit -m "♻️ refactor: run the daily jobs in the server and remove the parts of Vercel"
```
