/** Route prefixes that show the full-width top bar (search, workspace, notifications, account)
 *  above the glass content shell. Every other page keeps the compact in-shell header. */
export const GLOBAL_BAR_PREFIXES = ["/dashboard", "/agent-studio", "/second-brain", "/telephony", "/calls", "/campaigns/management", "/developers", "/simulation"];

export function usesGlobalBar(pathname: string | null): boolean {
  if (!pathname) return false;
  return GLOBAL_BAR_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
