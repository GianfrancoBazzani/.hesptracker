// The start of the Node.js server: the check of the environment, then the daily jobs (spec 8). The
// server starts the jobs with timers; this replaces the scheduler of the host. Only
// src/instrumentation.ts loads this file, and only on the Node.js runtime. See
// docs/superpowers/specs/2026-12-09-in-process-scheduler-design.md.
export async function startNodeServer(): Promise<void> {
  // An environment that is not valid stops the server at its start (spec 10). Without this stop,
  // Next.js only logs the error of this function, the server stays in operation, and each request
  // fails. The message names each bad variable and never shows a value (src/lib/env.ts).
  const { createLogger } = await import("@/lib/log");
  try {
    await import("@/lib/env");
  } catch (error) {
    createLogger("start").error(error instanceof Error ? error.message : "The environment is not valid.");
    process.exit(1);
  }

  const { refreshPrices, syncAllConnections } = await import("@/core");
  const { getDeps } = await import("@/lib/deps");
  const { startScheduler } = await import("@/lib/scheduler");
  const { getSyncDeps } = await import("@/lib/sync-deps");

  startScheduler(
    [
      {
        name: "prices",
        hourUtc: 3,
        run: async () => {
          // Each run gets its own deps, thus its own request id in the log.
          const deps = getDeps();
          const { updated, failed } = await refreshPrices(deps, {});
          deps.log.info("A job of the schedule ran.", { job: "prices", updated, failed });
        },
      },
      {
        name: "sync",
        hourUtc: 4,
        run: async () => {
          const deps = getSyncDeps();
          const { runs, failed } = await syncAllConnections(deps);
          deps.log.info("A job of the schedule ran.", { job: "sync", runs, failed });
        },
      },
    ],
    { now: () => new Date(), log: createLogger("scheduler") },
  );
}
