// The daily jobs (spec 8): the server starts them with timers. This file replaces the scheduler of
// the host. Next.js calls `register` one time when the server starts. See
// docs/superpowers/specs/2026-12-09-in-process-scheduler-design.md.
export async function register(): Promise<void> {
  // The timers need the Node.js runtime. The Edge runtime has no database and no Kraken client.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { refreshPrices, syncAllConnections } = await import("@/core");
  const { getDeps } = await import("@/lib/deps");
  const { createLogger } = await import("@/lib/log");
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
