export type Display = { now: string; timeZone: string | null; locale: string }; // from deps.now() and getSettings
export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; code: string; message: string };
