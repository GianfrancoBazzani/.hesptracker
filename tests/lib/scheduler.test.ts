import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextRunAt, startScheduler, type Job } from "@/lib/scheduler";

const log = { info: vi.fn(), error: vi.fn() };
const now = () => new Date();

function job(name: string, hourUtc: number): Job & { run: ReturnType<typeof vi.fn> } {
  return { name, hourUtc, run: vi.fn().mockResolvedValue(undefined) };
}

beforeEach(() => {
  vi.useFakeTimers();
  log.info.mockClear();
  log.error.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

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
    expect(prices.run).toHaveBeenCalledTimes(0); // 02:59:59.999
    await vi.advanceTimersByTimeAsync(1);
    expect(prices.run).toHaveBeenCalledTimes(1); // 03:00
    expect(sync.run).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(sync.run).toHaveBeenCalledTimes(1); // 04:00
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(prices.run).toHaveBeenCalledTimes(2); // the next day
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
