import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
import { startScheduler } from "@/lib/scheduler";

// No real timer starts: the test reads the schedule that register gives to startScheduler.
vi.mock("@/lib/scheduler", () => ({ startScheduler: vi.fn() }));

// The jobs get the dependencies of the core from getDeps. Here getDeps gives a temporary database
// and the fake price provider, so that no test calls Kraken. The logger of these deps keeps the
// log lines out of the test output.
vi.mock("@/lib/deps", async () => {
  const { makeTestDeps } = await import("../helpers");
  const deps = await makeTestDeps();
  return { getDeps: () => deps };
});

type Scheduled = Parameters<typeof startScheduler>;

// Calls register as the Node.js server does, and gives the arguments of startScheduler.
async function registerOnNode(): Promise<Scheduled> {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  await register();
  expect(startScheduler).toHaveBeenCalledTimes(1);
  return vi.mocked(startScheduler).mock.calls[0];
}

// If an agent removes a job or changes an hour, the daily job stops with no visible error. These
// tests protect the wiring of src/instrumentation.ts.
describe("register", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(startScheduler).mockClear();
  });

  it("schedules the price job at 03:00 UTC and the sync job at 04:00 UTC", async () => {
    const [jobs, deps] = await registerOnNode();
    expect(jobs.map((job) => ({ name: job.name, hourUtc: job.hourUtc }))).toEqual([
      { name: "prices", hourUtc: 3 },
      { name: "sync", hourUtc: 4 },
    ]);
    expect(deps.now).toBeTypeOf("function");
    expect(deps.log.info).toBeTypeOf("function");
    expect(deps.log.error).toBeTypeOf("function");
  });

  it("runs both jobs with an empty database", async () => {
    const [jobs] = await registerOnNode();
    await expect(jobs[0].run()).resolves.not.toThrow();
    await expect(jobs[1].run()).resolves.not.toThrow();
  });

  it("starts no timer outside the Node.js runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    await register();
    vi.stubEnv("NEXT_RUNTIME", "");
    await register();
    expect(startScheduler).not.toHaveBeenCalled();
  });

  // The spec (section 10): the application stops at the start if a necessary variable is absent or
  // invalid. Without the stop, Next.js only logs the error, and each request fails. This test is
  // the last one of the file, because it loads the modules again.
  it("stops the process and names the variable when the environment is not valid", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("ENCRYPTION_KEYS", "not-a-key-of-32-bytes");
    vi.resetModules(); // the next import of src/lib/env.ts reads the environment again
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit was called");
    });
    const print = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(register()).rejects.toThrow("process.exit was called");
      expect(exit).toHaveBeenCalledWith(1);
      const printed = print.mock.calls.flat().join(" ");
      expect(printed).toContain("ENCRYPTION_KEYS");
      expect(printed).not.toContain("not-a-key-of-32-bytes"); // the message never shows a value
      const reloaded = await import("@/lib/scheduler");
      expect(reloaded.startScheduler).not.toHaveBeenCalled();
    } finally {
      exit.mockRestore();
      print.mockRestore();
    }
  });
});
