// Who can register (spec 10). An empty list lets no user register: a forgotten variable closes the
// registration. The entry "*" lets all users register. GitHub logins have no case.
export const ALLOW_ALL = "*";

export function isAllowed(login: string | null | undefined, allowlist: string[]): boolean {
  if (allowlist.includes(ALLOW_ALL)) return true;
  if (!login) return false;
  const name = login.toLowerCase();
  return allowlist.some((allowed) => allowed.toLowerCase() === name);
}
