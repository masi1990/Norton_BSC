/** Canonical roles (matches API: Staff→Employee, PMChampion→Manager). */
export const CANONICAL_APP_ROLES = ["SystemAdmin", "CEO", "Manager", "Employee"] as const;

/** All roles that can see most portal links (same as canonical list). */
export type CanonicalAppRole = (typeof CANONICAL_APP_ROLES)[number];

const ROLE_INHERITANCE_RANK: Record<CanonicalAppRole, number> = {
  Employee: 0,
  Manager: 1,
  CEO: 2,
  SystemAdmin: 3
};

const LOWER_ALIASES: Record<string, CanonicalAppRole> = {
  staff: "Employee",
  employee: "Employee",
  pmchampion: "Manager",
  manager: "Manager",
  ceo: "CEO",
  systemadmin: "SystemAdmin"
};

export function normalizeAppRole(role: string | null | undefined): CanonicalAppRole | null {
  if (!role) return null;
  const key = role.trim().toLowerCase();
  return LOWER_ALIASES[key] ?? null;
}

export function roleHasAtLeast(
  role: string | null | undefined,
  requiredRole: CanonicalAppRole
): boolean {
  const normalizedRole = normalizeAppRole(role);
  if (!normalizedRole) return false;
  return ROLE_INHERITANCE_RANK[normalizedRole] >= ROLE_INHERITANCE_RANK[requiredRole];
}

export function roleMatchesAny(
  role: string | null | undefined,
  requiredRoles: readonly CanonicalAppRole[]
): boolean {
  return requiredRoles.some((requiredRole) => roleHasAtLeast(role, requiredRole));
}
