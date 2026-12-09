// Who can register (spec 10). An empty list lets all users register. GitHub logins have no case.
export function isAllowed(login: string | null | undefined, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  if (!login) return false;
  const name = login.toLowerCase();
  return allowlist.some((allowed) => allowed.toLowerCase() === name);
}
