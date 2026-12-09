# The scheduler in the server: design

A short design. It changes the core spec (`2026-12-08-hesptracker-core-design.md`) in sections 4, 5, 8, 10, 11, and 12.

Each decision has a label, as in the core spec: **[Decided]** by the owner of the product, or **[Proposal]** by the author of this design.

## Intent

The application must run by itself, for example in the Docker container, with no external service that starts the daily jobs. Today the scheduler of Vercel starts them (`vercel.json`). Without Vercel, no job runs.

## Goals

- The server starts the price job and the sync job by itself, at the same times as today.
- The setup has fewer parts: no `vercel.json`, no job routes, and no `CRON_SECRET`.

## Non-goals

- No change of the rules of a job. The scheduler calls the same core functions that the job routes call today: `refreshPrices` and `syncAllConnections`.
- No change of the database. SQLite through libSQL stays, and a Turso database stays possible.
- No change of the limits of the sync (`SYNC_BUDGET_MS`, the pages, the cursor).
- No new dependency.

## Anti-goals

- A restart of the server starts a sync. Each run of the sync adds one activity item and calls Kraken, thus a restart must not start one.
- A job that fails stops the schedule with no visible error.

## Approaches

| Approach | What it is | Result |
| --- | --- | --- |
| **A. Drop Vercel (selected)** | A timer in the server is the only scheduler. `vercel.json`, the job routes, the secret check, and `CRON_SECRET` go. | The least code, and one path. The application does not run its jobs on a serverless host. |
| B. Keep the two hosts | The timer starts only when the application is not on Vercel. All the parts of today stay. | A deploy on Vercel continues to work. But there are two paths to keep and to explain. |
| C. Timer, and keep the routes | The timer, and the job routes with `CRON_SECRET` for an external tool. | An external tool can start a job. But nothing uses the routes, and the secret stays in the setup. |

**[Decided]** Approach A. Why: the owner wants the application to run with no external service, and the simplest design.

**Constraint of approach A.** A timer in the server process fires only while the process runs. A serverless host stops the process between requests. Thus the host must keep one server process in operation, as the Docker container does.

## Design

All of these are **[Proposal]**.

- **The schedule does not change.** The price job runs each day at 03:00 UTC, and the sync job each day at 04:00 UTC. Why not more frequently: each run of the sync adds one activity item for each connection, and a read of the portfolio already updates the prices that are not current.
- **No run at the start.** The scheduler only waits for the next time of each job. See the anti-goals.
- **A missed time is not done later.** If the server does not run at 03:00 UTC, the price job of that day does not run. The update of a read, the `Sync now` button, and the tool `sync_now` stay available.
- **The timer.** For each job: calculate the time to its next run, set one `setTimeout`, run the job, then set the timer again. The timer does not keep the process in operation at a shutdown (`unref`).
- **A failure does not stop the schedule.** The scheduler writes the error to the log, with the name of the job, and sets the timer for the next day. A failure of one asset or of one connection is already counted in the job and does not throw.
- **One server process.** With two processes, each would start the jobs. The lock of a connection prevents two runs of the sync at the same time, and a second price update does no damage. The Docker image runs one process.
- **[Decided] An environment that is not valid stops the server at its start.** `register` loads `src/lib/env.ts` first. If a variable is absent or invalid, it writes the message of `src/lib/env.ts` to the log and stops the process with the exit code 1. Why: without the stop, Next.js only logs the error of `register`, the server stays in operation with no scheduler, and each request fails. The core spec (section 10, and check by hand 6 of section 12) already says that the application stops at the start.

### The code

| File | Change |
| --- | --- |
| `src/lib/scheduler.ts` (new) | `startScheduler(jobs, { now, log })`: the timers. It holds no rule of a job. It imports no part of Next.js, thus a test runs it with a fixed clock. |
| `src/instrumentation.ts` (new) | The `register` function of Next.js, which runs one time when the server starts. On the Node.js runtime only, it loads `src/instrumentation-node.ts`. |
| `src/instrumentation-node.ts` (new) | The start of the Node.js server: it checks the environment, then it calls `startScheduler` with the two jobs. It is a separate file because it uses the process of Node.js, which the Edge runtime does not have. |
| `vercel.json`, `src/app/api/jobs/`, `src/lib/job-auth.ts` | Removed. |
| `CRON_SECRET` | Removed from `src/lib/env.ts`, `.env.example`, `tests/setup.ts`, the CI workflow, and the `Dockerfile`. |
| `export const maxDuration` (the Settings page, the MCP route) | Removed. It is a setting of Vercel only. |
| `tests/routes/access.test.ts`, `tests/lib/env.test.ts` | The cases of the job routes and of `CRON_SECRET` go. |
| `tests/lib/scheduler.test.ts` (new) | See below. |
| `tests/lib/instrumentation.test.ts` (new) | The wiring: the two jobs and their hours. See below. |
| The core spec, `AGENTS.md`, `README.md` | The deploy is the Docker image. The scheduler is in the server. The job routes and their secret go. |

### The tests

One new test file, with the fake timers of Vitest. It protects the two anti-goals:

1. At the start, no job runs. Each job runs at its time, and again one day later.
2. A job that throws is in the log, and the job runs again the next day.

A second test file protects the wiring: the two jobs and their hours. It also protects the stop of the process when the environment is not valid.

## Left to the builder

- The names of the functions and the text of the log messages.
- How `src/instrumentation.ts` gets the deps of each job (`getDeps`, `getSyncDeps`).
