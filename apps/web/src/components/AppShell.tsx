"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiJson, getApiBaseUrl } from "@/lib/api";
import { clearAccessToken } from "@/lib/auth-token";
import { PORTAL_NAV, canSeeNav } from "@/lib/nav-config";
import { getPostLoginPath } from "@/lib/post-login";
import { NavAttentionBadge } from "@/components/NavAttentionBadge";
import { useNavBadges } from "@/lib/useNavBadges";
import { useIsReadOnlySession, useSession } from "@/lib/session";

type Me = { id: string; email: string; name: string; role: string; isActive: boolean };
type ActiveContext = {
  fiscalYear: { id: string; year: number; startDate: string; endDate: string } | null;
  strategicPeriod: { id: string; name: string; startYear: number; endYear: number } | null;
};

type PdcaPhase = "Plan" | "Do" | "Check" | "Act";

const NAV_META: Record<
  string,
  {
    icon:
      | "dashboard"
      | "executive"
      | "staff"
      | "manager"
      | "moderation"
      | "setup"
      | "reminders"
      | "notifications"
      | "pdca"
      | "hierarchy"
      | "corporate-scorecard"
      | "department-scorecards"
      | "individual-scorecard"
      | "individual-card-approvals"
      | "corporate-card-approvals";
    group: PdcaPhase;
    lens?: "Corporate" | "Departmental" | "Individual";
  }
> = {
  "/pdca": { icon: "pdca", group: "Plan" },
  "/corporate-scorecard": { icon: "hierarchy", group: "Plan", lens: "Corporate" },
  "/corporate-scorecard/kpis": { icon: "corporate-scorecard", group: "Plan", lens: "Corporate" },
  "/department-scorecards": { icon: "department-scorecards", group: "Plan", lens: "Departmental" },
  "/individual-scorecard": { icon: "individual-scorecard", group: "Plan", lens: "Individual" },
  "/individual-card-approvals": { icon: "individual-scorecard", group: "Plan", lens: "Individual" },
  "/corporate-card-approvals": { icon: "corporate-scorecard", group: "Check", lens: "Corporate" },
  "/corporate-scorecard/act": { icon: "corporate-scorecard", group: "Act", lens: "Corporate" },
  "/dashboard": { icon: "dashboard", group: "Check" },
  "/executive": { icon: "executive", group: "Act" },
  "/setup": { icon: "setup", group: "Plan" },
  "/staff": { icon: "staff", group: "Do", lens: "Individual" },
  "/staff/check": { icon: "staff", group: "Check", lens: "Individual" },
  "/staff/act": { icon: "staff", group: "Act", lens: "Individual" },
  "/manager": { icon: "manager", group: "Do", lens: "Departmental" },
  "/moderation": { icon: "corporate-scorecard", group: "Check", lens: "Corporate" },
  "/moderation/corporate-performance": { icon: "corporate-scorecard", group: "Check", lens: "Corporate" },
  "/moderation/employees": { icon: "moderation", group: "Check", lens: "Individual" },
  "/reminders": { icon: "reminders", group: "Do" },
  "/notifications": { icon: "notifications", group: "Check" }
};

const PDCA_GROUPS: readonly { title: PdcaPhase; subtitle: string }[] = [
  {
    title: "Plan",
    subtitle: "Configure periods, hierarchy, and KPI lines"
  },
  {
    title: "Do",
    subtitle: "Capture monthly updates and evidence"
  },
  {
    title: "Check",
    subtitle: "Validate scorecards and monitor outcomes"
  },
  {
    title: "Act",
    subtitle: "Apply governance and strategic adjustments"
  }
] as const;

const PHASE_THEME: Record<
  PdcaPhase,
  {
    shell: string;
    heading: string;
    sub: string;
    dot: string;
    linkOn: string;
    linkOff: string;
    iconOn: string;
    iconOff: string;
    lensOn: string;
    lensOff: string;
    stepOn: string;
    stepOff: string;
    mobileWrap: string;
    mobileChipOn: string;
    mobileChipOff: string;
  }
> = {
  Plan: {
    shell:
      "rounded-xl border border-indigo-200/80 bg-white p-3 shadow-sm ring-1 ring-indigo-100/50 border-l-[3px] border-l-indigo-500",
    heading: "text-[11px] font-semibold uppercase tracking-wide text-indigo-950",
    sub: "text-[10px] text-indigo-700/80",
    dot: "bg-indigo-500",
    linkOn:
      "border border-indigo-300 bg-indigo-50 text-indigo-950 shadow-sm ring-1 ring-indigo-200 font-semibold",
    linkOff:
      "border border-transparent bg-white/70 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/60 hover:text-indigo-950",
    iconOn: "bg-indigo-600 text-white",
    iconOff: "bg-indigo-100 text-indigo-800",
    lensOn: "bg-indigo-200/80 text-indigo-950",
    lensOff: "bg-slate-100 text-slate-600",
    stepOn: "bg-indigo-600 text-white",
    stepOff: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
    mobileWrap: "rounded-lg border border-indigo-200/70 bg-indigo-50/50 p-2",
    mobileChipOn: "border-indigo-400 bg-indigo-100 text-indigo-950 font-semibold",
    mobileChipOff: "border-slate-200 bg-white text-slate-700 hover:bg-indigo-50"
  },
  Do: {
    shell:
      "rounded-xl border border-cyan-200/80 bg-white p-3 shadow-sm ring-1 ring-cyan-100/50 border-l-[3px] border-l-cyan-500",
    heading: "text-[11px] font-semibold uppercase tracking-wide text-cyan-950",
    sub: "text-[10px] text-cyan-800/80",
    dot: "bg-cyan-500",
    linkOn:
      "border border-cyan-400 bg-cyan-50 text-cyan-950 shadow-sm ring-1 ring-cyan-200 font-semibold",
    linkOff:
      "border border-transparent bg-white/70 text-slate-700 hover:border-cyan-200 hover:bg-cyan-50/60 hover:text-cyan-950",
    iconOn: "bg-cyan-600 text-white",
    iconOff: "bg-cyan-100 text-cyan-800",
    lensOn: "bg-cyan-200/80 text-cyan-950",
    lensOff: "bg-slate-100 text-slate-600",
    stepOn: "bg-cyan-600 text-white",
    stepOff: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
    mobileWrap: "rounded-lg border border-cyan-200/70 bg-cyan-50/50 p-2",
    mobileChipOn: "border-cyan-400 bg-cyan-100 text-cyan-950 font-semibold",
    mobileChipOff: "border-slate-200 bg-white text-slate-700 hover:bg-cyan-50"
  },
  Check: {
    shell:
      "rounded-xl border border-amber-200/80 bg-white p-3 shadow-sm ring-1 ring-amber-100/50 border-l-[3px] border-l-amber-500",
    heading: "text-[11px] font-semibold uppercase tracking-wide text-amber-950",
    sub: "text-[10px] text-amber-800/80",
    dot: "bg-amber-500",
    linkOn:
      "border border-amber-400 bg-amber-50 text-amber-950 shadow-sm ring-1 ring-amber-200 font-semibold",
    linkOff:
      "border border-transparent bg-white/70 text-slate-700 hover:border-amber-200 hover:bg-amber-50/60 hover:text-amber-950",
    iconOn: "bg-amber-600 text-white",
    iconOff: "bg-amber-100 text-amber-900",
    lensOn: "bg-amber-200/80 text-amber-950",
    lensOff: "bg-slate-100 text-slate-600",
    stepOn: "bg-amber-600 text-white",
    stepOff: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
    mobileWrap: "rounded-lg border border-amber-200/70 bg-amber-50/50 p-2",
    mobileChipOn: "border-amber-400 bg-amber-100 text-amber-950 font-semibold",
    mobileChipOff: "border-slate-200 bg-white text-slate-700 hover:bg-amber-50"
  },
  Act: {
    shell:
      "rounded-xl border border-emerald-200/80 bg-white p-3 shadow-sm ring-1 ring-emerald-100/50 border-l-[3px] border-l-emerald-500",
    heading: "text-[11px] font-semibold uppercase tracking-wide text-emerald-950",
    sub: "text-[10px] text-emerald-800/80",
    dot: "bg-emerald-500",
    linkOn:
      "border border-emerald-400 bg-emerald-50 text-emerald-950 shadow-sm ring-1 ring-emerald-200 font-semibold",
    linkOff:
      "border border-transparent bg-white/70 text-slate-700 hover:border-emerald-200 hover:bg-emerald-50/60 hover:text-emerald-950",
    iconOn: "bg-emerald-600 text-white",
    iconOff: "bg-emerald-100 text-emerald-900",
    lensOn: "bg-emerald-200/80 text-emerald-950",
    lensOff: "bg-slate-100 text-slate-600",
    stepOn: "bg-emerald-600 text-white",
    stepOff: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
    mobileWrap: "rounded-lg border border-emerald-200/70 bg-emerald-50/50 p-2",
    mobileChipOn: "border-emerald-400 bg-emerald-100 text-emerald-950 font-semibold",
    mobileChipOff: "border-slate-200 bg-white text-slate-700 hover:bg-emerald-50"
  }
};

function NavIcon({
  kind,
  className
}: {
  kind:
    | "dashboard"
    | "executive"
    | "staff"
    | "manager"
    | "moderation"
    | "setup"
    | "reminders"
    | "notifications"
    | "pdca"
    | "hierarchy"
    | "corporate-scorecard"
    | "department-scorecards"
    | "individual-scorecard"
    | "individual-card-approvals"
    | "corporate-card-approvals";
  className?: string;
}) {
  const shared = "h-3.5 w-3.5";
  const finalClassName = className ? `${shared} ${className}` : shared;

  if (kind === "dashboard") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M4 13h4v7H4zM10 9h4v11h-4zM16 5h4v15h-4z" />
      </svg>
    );
  }
  if (kind === "executive") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M3 9h18M5 9v10M19 9v10M9 9v10M15 9v10M3 19h18M12 4l8 4H4z" />
      </svg>
    );
  }
  if (kind === "staff") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 20c.8-3 3.5-5 7-5s6.2 2 7 5" />
      </svg>
    );
  }
  if (kind === "manager") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M4 12h8M12 12l-3-3M12 12l-3 3M20 6h-8M12 6l3-3M12 6l3 3M20 18h-8M12 18l3-3M12 18l3 3" />
      </svg>
    );
  }
  if (kind === "moderation") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M12 4v16M6 7h12M8 7l-2 5h4l-2-5zm10 0-2 5h4l-2-5z" />
      </svg>
    );
  }
  if (kind === "setup") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M4 6h16M4 12h10M4 18h7M16 12l2 2 4-4" />
      </svg>
    );
  }
  if (kind === "pdca") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M12 3a9 9 0 017.5 4M21 7v4h-4M12 21a9 9 0 01-7.5-4M3 17v-4h4" />
      </svg>
    );
  }
  if (kind === "hierarchy") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <circle cx="12" cy="5.5" r="2.2" />
        <circle cx="6" cy="18.5" r="2.2" />
        <circle cx="18" cy="18.5" r="2.2" />
        <path d="M12 7.8v5.2M9.4 14.4l-2.9 3.2M14.6 14.4l2.9 3.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "corporate-scorecard" || kind === "corporate-card-approvals") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M4 20V6h16v14M8 10h8M8 14h5" />
      </svg>
    );
  }
  if (kind === "department-scorecards") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M4 19h16M6 19V9h4v10M14 19V5h4v14" />
      </svg>
    );
  }
  if (kind === "individual-scorecard" || kind === "individual-card-approvals") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <circle cx="12" cy="8" r="3" />
        <path d="M6 20c1-3 3.4-5 6-5s5 2 6 5M8 13h8" />
      </svg>
    );
  }
  if (kind === "reminders") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M18 8a6 6 0 10-12 0c0 6-2 7-2 7h16s-2-1-2-7M10.5 19a1.5 1.5 0 003 0" />
      </svg>
    );
  }
  if (kind === "notifications") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
        <path d="M18 8a6 6 0 10-12 0c0 6-2 7-2 7h16s-2-1-2-7M10.5 19a1.5 1.5 0 003 0" />
        <circle cx="18" cy="5" r="3" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={finalClassName}>
      <path d="M18 8a6 6 0 10-12 0c0 6-2 7-2 7h16s-2-1-2-7M10.5 19a1.5 1.5 0 003 0" />
    </svg>
  );
}

const SIDEBAR_COLLAPSED_KEY = "pms-bsc-sidebar-collapsed";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const readOnlySession = useIsReadOnlySession();
  const [me, setMe] = useState<Me | null | undefined>(session ?? undefined);
  const [activeContext, setActiveContext] = useState<ActiveContext | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    try {
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true");
    } catch {
      /* ignore */
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    if (session) {
      setMe(session);
      return;
    }
    apiJson<Me>("/api/auth/me")
      .then((user) => setMe({ ...user, isActive: user.isActive !== false }))
      .catch(() => setMe(null));
  }, [session, pathname]);

  useEffect(() => {
    apiJson<ActiveContext>("/api/ref/active-context")
      .then(setActiveContext)
      .catch(() => setActiveContext(null));
  }, [pathname]);

  const logout = () => {
    clearAccessToken();
    setMe(null);
    router.push("/login");
  };

  const visibleNav = PORTAL_NAV.filter((item) => (me ? canSeeNav(me.role, item.href) : false));
  const navGroups = PDCA_GROUPS.map((group) => ({
    ...group,
    items: visibleNav.filter((item) => (NAV_META[item.href]?.group ?? "Plan") === group.title)
  })).filter((group) => group.items.length > 0);

  const { badges: navBadges } = useNavBadges(activeContext?.fiscalYear?.id, pathname ?? "");

  const isNavItemActive = (href: string) => {
    if (href === "/corporate-scorecard") {
      return pathname === "/corporate-scorecard";
    }
    if (href === "/corporate-scorecard/kpis") {
      return pathname === "/corporate-scorecard/kpis" || (pathname != null && pathname.startsWith("/corporate-scorecard/kpis/"));
    }
    if (href === "/corporate-scorecard/act") {
      return pathname === "/corporate-scorecard/act";
    }
    if (href === "/moderation") {
      return pathname === "/moderation";
    }
    if (href === "/moderation/corporate-performance") {
      return pathname === "/moderation/corporate-performance";
    }
    if (href === "/moderation/employees") {
      return pathname === "/moderation/employees" || (pathname != null && pathname.startsWith("/moderation/employees/"));
    }
    return pathname === href || (pathname != null && pathname.startsWith(`${href}/`));
  };

  const navBadgeForHref = (href: string) => {
    if (href === "/staff") return navBadges.staff;
    if (href === "/manager") return navBadges.manager;
    if (href === "/notifications") return navBadges.notifications;
    return 0;
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen w-full">
        <aside
          className={`hidden min-h-0 shrink-0 border-r border-slate-200/90 bg-gradient-to-b from-slate-50 via-white to-slate-50/90 transition-[width,padding] duration-200 md:flex md:flex-col ${
            sidebarCollapsed ? "w-[4.25rem] p-2" : "w-80 max-w-[20rem] p-4"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className={`min-w-0 flex-1 rounded-xl border border-slate-200/90 bg-white/95 shadow-sm ring-1 ring-slate-100 ${
                sidebarCollapsed ? "p-2" : "p-3.5"
              }`}
            >
              <Link
                href={me ? getPostLoginPath(me.role) : "/"}
                className={`font-semibold tracking-tight text-slate-900 ${sidebarCollapsed ? "block text-center text-sm" : "text-lg"}`}
                title="PMS-BSC"
              >
                {sidebarCollapsed ? "PMS" : "PMS-BSC"}
              </Link>
              {!sidebarCollapsed ? (
                <p className="mt-1 text-xs leading-snug text-slate-500">Balanced Scorecard Portal</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={toggleSidebar}
              className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900"
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
              title={sidebarCollapsed ? "Show navigation" : "Hide navigation"}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav
            className={`mt-5 flex min-h-0 flex-1 flex-col overflow-y-auto ${sidebarCollapsed ? "gap-2 pr-0" : "gap-4 pr-0.5"}`}
            aria-label="Portals grouped by PDCA cycle"
          >
            {navGroups.map((group) => {
              const theme = PHASE_THEME[group.title];
              return (
                <div
                  key={group.title}
                  className={sidebarCollapsed ? "space-y-1" : `space-y-2 ${theme.shell}`}
                >
                  {!sidebarCollapsed ? (
                    <div className="flex gap-2.5">
                      <span
                        className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${theme.dot}`}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className={theme.heading}>{group.title}</p>
                        <p className={`mt-0.5 ${theme.sub}`}>{group.subtitle}</p>
                      </div>
                    </div>
                  ) : (
                    <p
                      className={`px-1 text-center text-[9px] font-semibold uppercase tracking-wide ${theme.heading}`}
                      title={group.subtitle}
                    >
                      {group.title}
                    </p>
                  )}
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const active = isNavItemActive(item.href);
                      const meta = NAV_META[item.href];
                      const attentionCount = navBadgeForHref(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={`relative flex items-center rounded-lg text-sm font-medium transition ${
                            sidebarCollapsed
                              ? `justify-center p-2 ${active ? theme.linkOn : theme.linkOff}`
                              : `gap-2 px-3 py-2.5 ${active ? theme.linkOn : theme.linkOff}`
                          }`}
                          title={`${group.title} · Step ${item.step} · ${item.label}`}
                        >
                          <span
                            className={`inline-flex shrink-0 items-center justify-center rounded-md ${
                              sidebarCollapsed ? "h-8 w-8" : "h-6 w-6"
                            } ${active ? theme.iconOn : theme.iconOff}`}
                          >
                            <NavIcon kind={meta?.icon ?? "dashboard"} />
                          </span>
                          {!sidebarCollapsed ? (
                            <>
                              <span className="min-w-0 flex-1 leading-snug">{item.label}</span>
                              <NavAttentionBadge count={attentionCount} active={active} />
                              {meta?.lens ? (
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                    active ? theme.lensOn : theme.lensOff
                                  }`}
                                >
                                  {meta.lens}
                                </span>
                              ) : null}
                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  active ? theme.stepOn : theme.stepOff
                                }`}
                              >
                                {item.step}
                              </span>
                            </>
                          ) : attentionCount > 0 ? (
                            <span className="sr-only">{attentionCount} attention items</span>
                          ) : null}
                          {sidebarCollapsed && attentionCount > 0 ? (
                            <span className="absolute right-1 top-1 flex h-2 w-2 rounded-full bg-rose-500" aria-hidden />
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          <div
            className={`mt-4 space-y-2 rounded-xl border border-slate-200/90 bg-white/90 text-sm shadow-sm ring-1 ring-slate-100/80 ${
              sidebarCollapsed ? "p-2" : "p-3"
            }`}
          >
            {!sidebarCollapsed ? <p className="text-xs text-slate-500">API: {getApiBaseUrl()}</p> : null}
            {me === undefined ? (
              <span className={`text-slate-500 ${sidebarCollapsed ? "sr-only" : ""}`}>Loading user...</span>
            ) : me ? (
              <>
                {!sidebarCollapsed ? (
                  <>
                    <p className="truncate font-medium text-slate-800" title={me.email}>
                      {me.name}
                    </p>
                    <p className="text-xs text-slate-600">{me.role}</p>
                  </>
                ) : (
                  <p
                    className="truncate text-center text-[10px] font-medium text-slate-700"
                    title={`${me.name} · ${me.role}`}
                  >
                    {me.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                  </p>
                )}
                <button
                  type="button"
                  onClick={logout}
                  className={`w-full rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 ${
                    sidebarCollapsed ? "px-1 py-2 text-center text-[10px]" : "px-3 py-2 text-left"
                  }`}
                  title="Sign out"
                >
                  {sidebarCollapsed ? "Out" : "Sign out"}
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className={`block rounded-lg bg-slate-900 text-center text-white hover:bg-slate-800 ${
                  sidebarCollapsed ? "px-1 py-2 text-[10px]" : "px-3 py-2"
                }`}
                title="Sign in"
              >
                {sidebarCollapsed ? "In" : "Sign in"}
              </Link>
            )}
          </div>
        </aside>

        <main className="relative isolate z-0 min-w-0 flex-1 p-4 md:p-6 lg:px-8 xl:px-10">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              className="absolute -left-px top-4 z-20 hidden rounded-r-lg border border-l-0 border-slate-200 bg-white px-1.5 py-3 text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900 md:inline-flex"
              aria-label="Expand navigation"
              title="Show navigation"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : null}
          {activeContext?.fiscalYear || activeContext?.strategicPeriod ? (
            <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
              <span className="font-semibold">Active context:</span>{" "}
              {activeContext.strategicPeriod
                ? `${activeContext.strategicPeriod.name} (${activeContext.strategicPeriod.startYear}-${activeContext.strategicPeriod.endYear})`
                : "No active strategic period"}
              {" · "}
              {activeContext.fiscalYear ? `FY ${activeContext.fiscalYear.year}` : "No active fiscal year"}
            </div>
          ) : null}
          <div className="mb-4 rounded-xl border border-slate-200 bg-white px-3 py-2 md:hidden">
            <div className="flex items-center justify-between gap-3">
              <Link href={me ? getPostLoginPath(me.role) : "/"} className="text-base font-semibold text-slate-900">
                PMS-BSC
              </Link>
              {me ? (
                <button
                  type="button"
                  onClick={logout}
                  className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-700"
                >
                  Sign out
                </button>
              ) : null}
            </div>
            <div className="mt-2 space-y-2.5">
              {PDCA_GROUPS.map((group) => {
                const groupItems = visibleNav.filter((item) => (NAV_META[item.href]?.group ?? "Plan") === group.title);
                if (groupItems.length === 0) return null;
                const theme = PHASE_THEME[group.title];
                return (
                  <div key={group.title} className={theme.mobileWrap}>
                    <p className={`mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide ${theme.heading}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} aria-hidden />
                      {group.title}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {groupItems.map((item) => {
                        const active = isNavItemActive(item.href);
                        const attentionCount = navBadgeForHref(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={`rounded-md border px-2 py-1 text-xs font-medium transition ${
                              active ? theme.mobileChipOn : theme.mobileChipOff
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <NavIcon kind={NAV_META[item.href]?.icon ?? "dashboard"} />
                              {item.label}
                              <NavAttentionBadge count={attentionCount} active={active} />
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {readOnlySession ? (
            <div
              className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
              role="status"
            >
              <p className="font-semibold">Read-only account</p>
              <p className="mt-1 text-amber-900">
                Your account is inactive. You can browse Plan, Do, Check, and Act records but cannot save changes.
                Contact your administrator if you need your account reactivated.
              </p>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
