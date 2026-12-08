// The check of the secret of a job route (spec 10). The scheduler of Vercel sends the header
// "Authorization: Bearer <CRON_SECRET>". Nothing here writes the header or the secret to a log.
import { createHash, timingSafeEqual } from "node:crypto";

// True only if the whole Authorization header is exactly "Bearer <secret>". The scheme is
// case-sensitive, as the scheduler sends it. An absent header, another scheme or value, or an empty
// secret gives false. The two sides are hashed first: timingSafeEqual needs two values of the same
// length, and the time of the comparison then tells nothing about the secret, not even its length.
export function isJobAuthorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization");
  if (header === null || secret === "") return false;
  return timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
}

function sha256(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}
