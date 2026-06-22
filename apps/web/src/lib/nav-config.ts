import {
  CANONICAL_APP_ROLES,
  type CanonicalAppRole,
  roleMatchesAny
} from "./app-roles";

const ALL: readonly CanonicalAppRole[] = [...CANONICAL_APP_ROLES];

type PortalNavItem = {
  href: string;
  label: string;
  step: number;
  roles: readonly CanonicalAppRole[];
};

/** Order follows Plan → Do → Check → Act. Scorecard tier (BSC) is not listed in the portal nav. */
export const PORTAL_NAV: readonly PortalNavItem[] = [
  { href: "/pdca", label: "PDCA Cycle", step: 1, roles: ALL },
  {
    href: "/setup",
    label: "Setup hub",
    step: 2,
    roles: ALL
  },
  {
    href: "/corporate-scorecard",
    label: "Corporate Strategy Hierarchy",
    step: 3,
    roles: ALL
  },
  {
    href: "/corporate-scorecard/kpis",
    label: "Corporate Card",
    step: 4,
    roles: ALL
  },
  {
    href: "/department-scorecards",
    label: "Department Card",
    step: 5,
    roles: ALL
  },
  {
    href: "/individual-scorecard",
    label: "Individual Card",
    step: 6,
    roles: ["Employee"]
  },
  {
    href: "/individual-card-approvals",
    label: "Card approvals",
    step: 6,
    roles: ["Manager", "CEO", "SystemAdmin"]
  },
  {
    href: "/corporate-card-approvals",
    label: "Corporate card approvals",
    step: 6,
    roles: ["Manager", "CEO", "SystemAdmin"]
  },
  { href: "/dashboard", label: "Performance dashboard", step: 7, roles: ["Manager", "CEO", "SystemAdmin"] },
  { href: "/staff", label: "Individual workspace", step: 8, roles: ["Employee", "SystemAdmin"] },
  { href: "/staff/check", label: "Individual moderated scorecard", step: 8, roles: ["Employee", "Manager", "CEO", "SystemAdmin"] },
  { href: "/staff/act", label: "CEO-adopted scorecard (Act)", step: 11, roles: ALL },
  {
    href: "/corporate-scorecard/act",
    label: "Corporate adopted card (Act)",
    step: 11,
    roles: ALL
  },
  { href: "/manager", label: "Manager workspace", step: 9, roles: ["Manager", "SystemAdmin"] },
  {
    href: "/moderation",
    label: "Corporate moderated card",
    step: 10,
    roles: ["Manager", "CEO", "SystemAdmin"]
  },
  {
    href: "/moderation/corporate-performance",
    label: "Corporate performance standards",
    step: 10,
    roles: ["Manager", "CEO", "SystemAdmin"]
  },
  {
    href: "/moderation/employees",
    label: "Employee moderation",
    step: 10,
    roles: ["Manager", "CEO", "SystemAdmin"]
  },
  { href: "/executive", label: "Executive decisions (Act)", step: 11, roles: ["Manager", "CEO", "SystemAdmin"] },
  {
    href: "/reminders",
    label: "Reminders",
    step: 12,
    roles: ALL
  },
  {
    href: "/notifications",
    label: "Notifications",
    step: 13,
    roles: ALL
  }
];

export const canSeeNav = (role: string | undefined, href: string) => {
  if (!role) {
    return false;
  }
  const item = PORTAL_NAV.find((n) => n.href === href);
  if (!item) {
    return false;
  }
  return roleMatchesAny(role, item.roles);
};
