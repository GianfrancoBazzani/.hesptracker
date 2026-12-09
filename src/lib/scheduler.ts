import type { Logger } from "@/core/deps";

// A scheduler of daily jobs. It sets one timer for each job inside the server process.

// A job of the schedule: it runs each day at hourUtc:00 UTC.
export type Job = { name: string; hourUtc: number; run: () => Promise<unknown> };

// The first time of hourUtc:00:00.000 UTC that is after `after` (never equal to it).
export function nextRunAt(after: Date, hourUtc: number): Date {
  const next = new Date(
    Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), hourUtc, 0, 0, 0),
  );
  if (next.getTime() <= after.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

// Sets one timer for each job. Gives the function that stops all the timers.
export function startScheduler(jobs: Job[], deps: { now: () => Date; log: Logger }): () => void {
  const { now, log } = deps;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;

  function schedule(job: Job, due: Date): void {
    const delay = Math.max(0, due.getTime() - now().getTime());
    const timer = setTimeout(() => {
      timers.delete(timer);
      void runJob(job, due);
    }, delay);
    timer.unref();
    timers.add(timer);
  }

  async function runJob(job: Job, due: Date): Promise<void> {
    try {
      await job.run();
    } catch (error) {
      log.error("A job of the schedule failed.", { job: job.name, error });
    }
    if (stopped) return;
    // A timer can fire a little early. Start from the later of the clock and the old time,
    // so the job does not run again for the same hour.
    const from = new Date(Math.max(now().getTime(), due.getTime()));
    schedule(job, nextRunAt(from, job.hourUtc));
  }

  for (const job of jobs) {
    const due = nextRunAt(now(), job.hourUtc);
    log.info("A job of the schedule is set.", { job: job.name, nextRun: due.toISOString() });
    schedule(job, due);
  }

  return () => {
    stopped = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
}
