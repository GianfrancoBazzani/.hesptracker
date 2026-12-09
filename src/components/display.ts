import { unstable_rethrow } from "next/navigation";

export type Display = { now: string; timeZone: string | null; locale: string }; // from deps.now() and getSettings
export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; code: string; message: string };

export const REQUEST_FAILED = "The request failed. Check the connection, then try again.";

// A server action rejects when the network fails: this turns that into a failed result. A redirect also
// rejects on the client, and must go on to the router.
export async function attempt<T>(run: () => Promise<T>): Promise<T | { ok: false; code: "REQUEST_FAILED"; message: string }> {
  try {
    return await run();
  } catch (e) {
    unstable_rethrow(e);
    return { ok: false, code: "REQUEST_FAILED", message: REQUEST_FAILED };
  }
}
