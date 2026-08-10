import {

  CANONICAL_APP_ROLES,

  type CanonicalAppRole,

  roleMatchesAny

} from "./app-roles";



const ALL: readonly CanonicalAppRole[] = [...CANONICAL_APP_ROLES];



type PortalNavItem = {

  href: string;

  label: string;

  /** Step number within the PDCA phase (Plan, Do, Check, or Act). */

  step: number;

  roles: readonly CanonicalAppRole[];

};



/**

 * Sidebar order: Plan → Do → Check → Act.

 * `step` restarts at 1 within each phase (see NAV_META.group in AppShell).

 */

export const PORTAL_NAV: readonly PortalNavItem[] = [

  // —— Plan ——

  { href: "/pdca", label: "PDCA Cycle", step: 1, roles: ALL },

  { href: "/setup", label: "Setup hub", step: 2, roles: ALL },

  { href: "/corporate-scorecard", label: "Corporate Strategy Hierarchy", step: 3, roles: ALL },

  { href: "/corporate-scorecard/kpis", label: "Corporate Card", step: 4, roles: ALL },

  {

    href: "/plan/kpi-migration",

    label: "FY KPI migration",

    step: 5,

    roles: ["Manager", "CEO", "SystemAdmin"]

  },

  { href: "/department-scorecards", label: "Department Card", step: 6, roles: ALL },

  { href: "/individual-scorecard", label: "Individual Card", step: 7, roles: ["Employee", "CEO"] },

  {

    href: "/individual-card-approvals",

    label: "Individual card approvals (Plan)",

    step: 8,

    roles: ["Manager", "CEO", "SystemAdmin"]

  },



  // —— Do ——

  { href: "/staff", label: "Individual workspace", step: 1, roles: ["Employee", "CEO", "SystemAdmin"] },

  { href: "/manager", label: "Manager workspace", step: 2, roles: ["Manager", "SystemAdmin"] },

  { href: "/reminders", label: "Reminders", step: 3, roles: ALL },



  // —— Check ——

  {

    href: "/corporate-card-approvals",

    label: "Corporate card approvals",

    step: 1,

    roles: ["Manager", "CEO", "SystemAdmin"]

  },

  { href: "/corporate-scorecard/performance", label: "Corporate Scorecard", step: 2, roles: ALL },

  { href: "/corporate-scorecard/overall-performance", label: "Overall Corporate Performance", step: 3, roles: ALL },

  { href: "/dashboard", label: "Performance dashboard", step: 4, roles: ["Manager", "CEO", "SystemAdmin"] },

  {

    href: "/standards/pipeline",

    label: "Standards pipeline",

    step: 5,

    roles: ["Manager", "CEO", "SystemAdmin", "Employee"]

  },

  {

    href: "/staff/check",

    label: "Individual moderated scorecard",

    step: 6,

    roles: ["Employee", "Manager", "CEO", "SystemAdmin"]

  },

  {

    href: "/staff/check/approvals",

    label: "Moderated scorecard approvals",

    step: 7,

    roles: ["Manager", "CEO", "SystemAdmin"]

  },

  { href: "/moderation", label: "Moderation", step: 8, roles: ["Manager", "CEO", "SystemAdmin"] },

  { href: "/notifications", label: "Notifications", step: 9, roles: ALL },



  // —— Act ——

  { href: "/staff/act", label: "CEO-adopted scorecard (Act)", step: 1, roles: ALL },

  { href: "/executive", label: "Executive decisions (Act)", step: 2, roles: ["Manager", "CEO", "SystemAdmin"] }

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


