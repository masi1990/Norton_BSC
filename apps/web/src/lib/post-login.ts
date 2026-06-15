/**
 * Single source of truth for where users land after sign-in.
 * Aligns with PORTAL_NAV: Plan (setup / scorecards) → Do → Check → Act.
 */
export function getPostLoginPath(role: string | undefined): string {
  if (!role) {
    return "/pdca";
  }
  switch (role) {
    case "SystemAdmin":
      return "/setup";
    case "CEO":
    case "Manager":
      return "/dashboard";
    case "Employee":
    default:
      return "/pdca";
  }
}

/** Allows open-redirect safe `?next=` after login (same-origin paths only). */
export function safeReturnPath(next: string | null | undefined): string | null {
  if (next == null || next === "") {
    return null;
  }
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  return trimmed;
}
