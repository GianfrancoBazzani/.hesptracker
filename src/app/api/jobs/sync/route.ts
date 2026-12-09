// The sync job (plan 3; spec 8.1): the scheduler of Vercel calls it once a day (vercel.json). It runs
// the sync of each exchange connection of all the users. The rules are in syncAllConnections. The
// Hobby plan permits one run each day: the button of the Settings page and the tool sync_now start
// the other runs.
import { syncAllConnections } from "@/core";
import { env } from "@/lib/env";
import { isJobAuthorized } from "@/lib/job-auth";
import { getSyncDeps } from "@/lib/sync-deps";

// Each call runs the job: Next.js never caches or prerenders the answer.
export const dynamic = "force-dynamic";

// The runs stop before SYNC_BUDGET_MS (45 seconds), within this maximum of the function.
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  // Without the secret: a 401 status with no detail (RFC 9110 requires the WWW-Authenticate header).
  if (!isJobAuthorized(request, env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const deps = getSyncDeps();
  try {
    const { runs, failed } = await syncAllConnections(deps);
    return Response.json({ runs, failed });
  } catch (error) {
    // A failure of one run does not throw (syncAllConnections counts it). This is a failure of the
    // whole job, for example of the database: the detail goes to the log, not to the answer.
    deps.log.error("The sync job failed.", { error });
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
