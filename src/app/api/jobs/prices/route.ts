// The price job (spec 8.3): the scheduler of Vercel calls it once a day (vercel.json). It updates
// the stored prices of the open KRAKEN positions of all the users. The rules are in refreshPrices.
import { refreshPrices } from "@/core";
import { getDeps } from "@/lib/deps";
import { env } from "@/lib/env";
import { isJobAuthorized } from "@/lib/job-auth";

// Each call runs the job: Next.js never caches or prerenders the answer.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  // Without the secret: a 401 status with no detail (RFC 9110 requires the WWW-Authenticate header).
  if (!isJobAuthorized(request, env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const deps = getDeps();
  try {
    const { updated, failed } = await refreshPrices(deps, {});
    return Response.json({ updated, failed });
  } catch (error) {
    // A failure of one asset does not throw (refreshPrices counts it). This is a failure of the
    // whole job, for example of the database: the detail goes to the log, not to the answer.
    deps.log.error("The price job failed.", { error });
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
