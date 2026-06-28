/**
 * Canonical application roles (after merging Staff→Employee, PMChampion→Manager).
 * Use only these names in new data; legacy names are normalized at the auth boundary.
 */
export const STANDARD_APP_ROLES = ["SystemAdmin", "CEO", "Manager", "Employee"] as const;

export type StandardAppRole = (typeof STANDARD_APP_ROLES)[number];

/** Who may create / edit strategy hierarchy and fiscal structures */
export const CREATOR_ROLES = ["Manager", "CEO", "SystemAdmin"] as const;

/** System administration only */
export const ADMIN_ONLY_ROLES = ["SystemAdmin"] as const;

/** Corporate/strategy managers and above */
export const MANAGER_PLUS_ROLES = ["Manager", "CEO", "SystemAdmin"] as const;

/** Quadrant totals report — CEO and Manager only */
export const CEO_OR_MANAGER_ROLES = ["CEO", "Manager"] as const;

/** Employee self-service with super-admin override */
export const EMPLOYEE_OR_ADMIN_ROLES = ["Employee", "SystemAdmin"] as const;

const LOWER_ALIASES: Record<string, string> = {
  staff: "Employee",
  employee: "Employee",
  pmchampion: "Manager",
  manager: "Manager",
  ceo: "CEO",
  systemadmin: "SystemAdmin"
};

/** Maps legacy or alias role strings to canonical role names. */
export function normalizeAppRole(role: string): string {
  const key = role.trim().toLowerCase();
  return LOWER_ALIASES[key] ?? role;
}

export function isCeoRole(role: string): boolean {
  const normalized = normalizeAppRole(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
}
