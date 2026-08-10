"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson, apiUrl, authJsonHeaders } from "@/lib/api";
import { clearAccessToken } from "@/lib/auth-token";
import { CANONICAL_APP_ROLES } from "@/lib/app-roles";
import {
  formatTierWeightGuide,
  isStaffScorecardTier,
  STAFF_SCORECARD_TIERS,
  tierLabel
} from "@/lib/staffTierPolicy";
import { TechnicalCommitteesPanel } from "@/components/TechnicalCommitteesPanel";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { WorkspaceTabNav } from "@/components/WorkspaceTabNav";

type StrategicPeriodRow = {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
  startMonth: number;
  endMonth: number;
  isActive: boolean;
};

type ActiveContext = {
  fiscalYear: {
    id: string;
    year: number;
    isActive: boolean;
    startDate?: string;
    endDate?: string;
    strategicPeriod?: { id: string; name: string; isActive: boolean } | null;
  } | null;
  strategicPeriod: StrategicPeriodRow | null;
};

type DepartmentRow = {
  id: string;
  name: string;
  parentDepartmentId: string | null;
  parentDepartment: { id: string; name: string } | null;
};

type FiscalYearRow = {
  id: string;
  year: number;
  isActive: boolean;
  startMonth?: number;
  endMonth?: number;
  strategicPeriodId?: string;
  startDate?: string;
  endDate?: string;
  strategicPeriod?: { id: string; name: string; isActive: boolean } | null;
};

type RoleRow = { id: string; name: string };
type UserRow = {
  id: string;
  email: string;
  name: string;
  roleId: string;
  role: string;
  staffScorecardTier: string | null;
  isActive: boolean;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  reportingManagerUserId: string | null;
  reportingManager: { id: string; name: string } | null;
};

type UserDeletionImpact = {
  userId: string;
  email: string;
  name: string;
  isActive: boolean;
  recommendation: string;
  counts: {
    individualAssignments: number;
    scorecards: number;
    corporateResponsibilities: number;
    initiativeResponsibilities: number;
    cardSignatures: number;
    notifications: number;
  };
  permanentDeleteWillRemove: string[];
};

type GoalRow = { id: string; title: string };
type ObjectiveRow = { id: string; title: string; goalId: string };

export type SetupsWorkspaceProps = {
  view?: "admin" | "readonly";
};

type ModalState =
  | { kind: "closed" }
  | { kind: "users-list" }
  | { kind: "user-form"; mode: "create" | "edit"; user?: UserRow }
  | { kind: "user-delete"; user: UserRow }
  | { kind: "departments-list" }
  | { kind: "department-form"; mode: "create" | "edit"; department?: DepartmentRow }
  | { kind: "department-delete"; department: DepartmentRow }
  | { kind: "fiscal-list" }
  | { kind: "fiscal-form"; mode: "create" | "edit"; fiscal?: FiscalYearRow }
  | { kind: "fiscal-delete"; fiscal: FiscalYearRow }
  | { kind: "periods-list" }
  | { kind: "period-form"; mode: "create" | "edit"; period?: StrategicPeriodRow }
  | { kind: "period-delete"; period: StrategicPeriodRow };

const STAFF_TIERS = STAFF_SCORECARD_TIERS;

const SETUP_SECTIONS = ["overview", "technical-committees"] as const;
type SetupSection = (typeof SETUP_SECTIONS)[number];

function parseSetupSection(value: string | null): SetupSection {
  if (value === "technical-committees") return "technical-committees";
  return "overview";
}

function sortRolesByCanonical(roles: RoleRow[]): RoleRow[] {
  const order = CANONICAL_APP_ROLES as readonly string[];
  const idx = (name: string) => {
    const i = order.indexOf(name);
    return i === -1 ? 999 : i;
  };
  return [...roles].sort((a, b) => idx(a.name) - idx(b.name) || a.name.localeCompare(b.name));
}

async function ensureCanonicalRoles(existing: RoleRow[]): Promise<RoleRow[]> {
  const have = new Set(existing.map((x) => x.name));
  let created = false;
  for (const name of CANONICAL_APP_ROLES) {
    if (have.has(name)) continue;
    try {
      await apiJson<RoleRow>("/api/ref/roles", { method: "POST", body: JSON.stringify({ name }) });
      created = true;
      have.add(name);
    } catch {
      // duplicate or race — refetch will pick it up
    }
  }
  const list = created ? await apiJson<RoleRow[]>("/api/ref/roles") : existing;
  return sortRolesByCanonical(list);
}

async function apiNoContent(path: string, method: "DELETE" = "DELETE"): Promise<void> {
  const res = await fetch(apiUrl(path), { method, headers: authJsonHeaders() });
  if (res.status === 401) {
    if (typeof window !== "undefined") {
      clearAccessToken();
      const pathOnly = window.location.pathname;
      if (pathOnly !== "/login" && !pathOnly.startsWith("/login/")) {
        const full = `${pathOnly}${window.location.search}`;
        window.location.assign(`/login?next=${encodeURIComponent(full)}`);
      }
    }
    throw new Error("Unauthorized");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
}

function StatTile({
  label,
  value,
  hint,
  tone = "slate",
  onManage
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "slate" | "indigo" | "emerald" | "amber" | "violet";
  onManage?: () => void;
}) {
  const ring =
    tone === "indigo"
      ? "border-indigo-200 bg-gradient-to-br from-indigo-50 to-white"
      : tone === "emerald"
        ? "border-emerald-200 bg-gradient-to-br from-emerald-50 to-white"
        : tone === "amber"
          ? "border-amber-200 bg-gradient-to-br from-amber-50 to-white"
          : tone === "violet"
            ? "border-violet-200 bg-gradient-to-br from-violet-50 to-white"
            : "border-slate-200 bg-white";

  return (
    <div className={`relative flex flex-col rounded-2xl border p-5 shadow-sm ${onManage ? "pb-12" : ""} ${ring}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-600">{hint}</p> : null}
      {onManage ? (
        <button
          type="button"
          onClick={onManage}
          className="absolute bottom-3 right-3 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          Manage
        </button>
      ) : null}
    </div>
  );
}

function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3">
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
          ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
        }`}
        aria-hidden
      >
        {ok ? "✓" : "!"}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{label}</p>
        <p className="text-xs text-slate-600">{detail}</p>
      </div>
    </div>
  );
}

function ModalFrame({
  title,
  description,
  children,
  onClose,
  wide
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-modal-title"
    >
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close" onClick={onClose} />
      <div
        className={`relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl ${
          wide ? "max-w-3xl" : "max-w-lg"
        }`}
      >
        <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4">
          <div>
            <h2 id="setup-modal-title" className="text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {description ? <p className="mt-1 text-sm text-slate-600">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Close dialog"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";
const labelClass = "block text-sm font-medium text-slate-700";

export function SetupsWorkspace({ view = "admin" }: SetupsWorkspaceProps) {
  const canManage = view === "admin";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState<SetupSection>(() =>
    parseSetupSection(searchParams.get("section"))
  );
  const [tcCount, setTcCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [modal, setModal] = useState<ModalState>({ kind: "closed" });
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [activeContext, setActiveContext] = useState<ActiveContext | null>(null);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalYearRow[]>([]);
  const [strategicPeriods, setStrategicPeriods] = useState<StrategicPeriodRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [objectives, setObjectives] = useState<ObjectiveRow[]>([]);

  const closeModal = () => {
    setModal({ kind: "closed" });
    setFormError(null);
  };

  useEffect(() => {
    setActiveSection(parseSetupSection(searchParams.get("section")));
  }, [searchParams]);

  const setSection = useCallback(
    (section: SetupSection) => {
      setActiveSection(section);
      const params = new URLSearchParams(searchParams.toString());
      if (section === "overview") {
        params.delete("section");
      } else {
        params.set("section", section);
      }
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ctx, dept, fy, sp, g, obj, tcRows] = await Promise.all([
        apiJson<ActiveContext>("/api/ref/active-context"),
        apiJson<DepartmentRow[]>("/api/ref/departments"),
        apiJson<FiscalYearRow[]>("/api/ref/fiscal-years"),
        apiJson<StrategicPeriodRow[]>("/api/ref/strategic-periods"),
        apiJson<GoalRow[]>("/api/ref/goals"),
        apiJson<ObjectiveRow[]>("/api/ref/strategic-objectives"),
        apiJson<{ id: string }[]>("/api/ref/technical-committees").catch(() => [] as { id: string }[])
      ]);

      setActiveContext(ctx);
      setDepartments(dept);
      setFiscalYears(fy);
      setStrategicPeriods(sp);
      setGoals(g);
      setObjectives(obj);
      setTcCount(tcRows.length);

      if (canManage) {
        const [rRaw, u] = await Promise.all([
          apiJson<RoleRow[]>("/api/ref/roles"),
          apiJson<UserRow[]>("/api/ref/users")
        ]);
        const r = await ensureCanonicalRoles(rRaw);
        setRoles(r);
        setUsers(u);
      } else {
        setRoles([]);
        setUsers([]);
      }

      setUpdatedAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load setup data");
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const usersByRole = useMemo(() => {
    const map = new Map<string, number>();
    for (const user of users) {
      map.set(user.role, (map.get(user.role) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [users]);

  const activeFyCount = fiscalYears.filter((f) => f.isActive).length;
  const activeSpCount = strategicPeriods.filter((p) => p.isActive).length;
  const topLevelDepts = departments.filter((d) => !d.parentDepartmentId).length;

  const fy = activeContext?.fiscalYear ?? null;
  const spFromContext = activeContext?.strategicPeriod ?? null;
  const spFromFyId = fy?.strategicPeriod?.id
    ? strategicPeriods.find((p) => p.id === fy.strategicPeriod!.id) ?? null
    : null;
  const sp: StrategicPeriodRow | null = spFromContext ?? spFromFyId;

  const hasActivePeriod = !!sp?.isActive;
  const hasActiveFy = !!fy?.isActive;
  const hasDepts = departments.length > 0;
  const hasUsers = users.length > 0;
  const hasGoals = goals.length > 0;
  const cascadeHealthy = objectives.length > 0;

  const afterMutation = async () => {
    await load();
    setFormBusy(false);
    setFormError(null);
  };

  const runForm = async (fn: () => Promise<void>) => {
    setFormBusy(true);
    setFormError(null);
    try {
      await fn();
      await afterMutation();
      if (modal.kind === "user-delete") {
        setModal({ kind: "users-list" });
      } else if (modal.kind === "department-delete") {
        setModal({ kind: "departments-list" });
      } else if (modal.kind === "fiscal-delete") {
        setModal({ kind: "fiscal-list" });
      } else if (modal.kind === "period-delete") {
        setModal({ kind: "periods-list" });
      } else if (
        modal.kind === "user-form" ||
        modal.kind === "department-form" ||
        modal.kind === "fiscal-form" ||
        modal.kind === "period-form"
      ) {
        if (modal.kind === "user-form" && modal.mode === "create") {
          setModal({ kind: "users-list" });
        } else if (modal.kind === "department-form" && modal.mode === "create") {
          setModal({ kind: "departments-list" });
        } else if (modal.kind === "fiscal-form" && modal.mode === "create") {
          setModal({ kind: "fiscal-list" });
        } else if (modal.kind === "period-form" && modal.mode === "create") {
          setModal({ kind: "periods-list" });
        } else {
          closeModal();
        }
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Something went wrong");
      setFormBusy(false);
    }
  };

  const setupTabs = useMemo(
    () => [
      { key: "overview", label: "Overview" },
      {
        key: "technical-committees",
        label: "Technical committees",
        hint: tcCount === null ? undefined : String(tcCount)
      }
    ],
    [tcCount]
  );

  if (loading && !updatedAt) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-2xl border border-slate-200 bg-white p-12 shadow-sm">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-slate-800" aria-hidden />
        <p className="text-sm font-medium text-slate-600">Loading your organization snapshot…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-rose-900">Could not load setup data</h2>
        <p className="mt-2 text-sm text-rose-800">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-4 rounded-lg bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-setup-view={view}>
      {!canManage ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          View-only mode. Organization setup is managed by System Admin; you can review active planning context and registry
          counts here.
        </p>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            {canManage ? "System administration" : "Plan"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Setup hub</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            {canManage
              ? "Review active planning context and organization registry. Use Manage on each card to add or edit records, then refresh the snapshot anytime."
              : "Review active planning context, departments, fiscal years, and strategic periods. Editing is restricted to System Admin."}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          {updatedAt ? (
            <p className="text-xs text-slate-500">
              Last refreshed <time dateTime={updatedAt.toISOString()}>{updatedAt.toLocaleString()}</time>
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? (
              <>
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
                Refreshing…
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Refresh data
              </>
            )}
          </button>
        </div>
      </div>

      <WorkspaceTabNav
        tabs={setupTabs}
        active={activeSection}
        onChange={(key) => setSection(key as SetupSection)}
        className="mt-2"
        ariaLabel="Setup hub sections"
        idPrefix="setup-hub"
        showPanel={false}
        accent="plan"
      />

      {activeSection === "overview" ? (
        <>
      <section className="overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-indigo-200">Active context</h2>
            <p className="text-2xl font-semibold leading-snug sm:text-3xl">
              {sp ? sp.name : "No active strategic period"}
              <span className="mt-1 block text-base font-normal text-indigo-100">
                {sp
                  ? `Planning window ${sp.startYear}–${sp.endYear}${sp.isActive ? "" : " (inactive)"}`
                  : "Create or activate a strategic period under fiscal year setup."}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  hasActivePeriod ? "bg-emerald-400/20 text-emerald-100" : "bg-amber-400/25 text-amber-100"
                }`}
              >
                {hasActivePeriod ? "Strategic period active" : "Set an active period"}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  hasActiveFy ? "bg-emerald-400/20 text-emerald-100" : "bg-amber-400/25 text-amber-100"
                }`}
              >
                {fy ? `FY ${fy.year}` : "No active fiscal year"}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/20 bg-white/10 p-4 backdrop-blur-sm lg:max-w-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Fiscal window</p>
            {fy ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-indigo-200">Year</dt>
                  <dd className="font-medium">{fy.year}</dd>
                </div>
                {fy.startDate && fy.endDate ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-indigo-200">Dates</dt>
                    <dd className="text-right font-medium text-indigo-50">
                      {fy.startDate} → {fy.endDate}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4">
                  <dt className="text-indigo-200">Status</dt>
                  <dd>{fy.isActive ? "Active" : "Inactive"}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-indigo-100">
                Link an active fiscal year to a strategic period so scorecards and KPIs align across the org.
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="setup-stats-heading">
        <h2 id="setup-stats-heading" className="sr-only">
          Registry counts
        </h2>
        <div className={`grid gap-4 sm:grid-cols-2 ${canManage ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
          {canManage ? (
            <StatTile
              label="People"
              value={users.length}
              hint={`${roles.length} role types`}
              tone="indigo"
              onManage={() => setModal({ kind: "users-list" })}
            />
          ) : null}
          <StatTile
            label="Departments"
            value={departments.length}
            hint={`${topLevelDepts} top-level units`}
            tone="slate"
            onManage={canManage ? () => setModal({ kind: "departments-list" }) : undefined}
          />
          <StatTile
            label="Fiscal years"
            value={fiscalYears.length}
            hint={`${activeFyCount} marked active`}
            tone="emerald"
            onManage={canManage ? () => setModal({ kind: "fiscal-list" }) : undefined}
          />
          <StatTile
            label="Strategic periods"
            value={strategicPeriods.length}
            hint={`${activeSpCount} active`}
            tone="violet"
            onManage={canManage ? () => setModal({ kind: "periods-list" }) : undefined}
          />
          <StatTile
            label="Technical committees"
            value={tcCount ?? "—"}
            hint="Standards TC registry"
            tone="amber"
            onManage={() => setSection("technical-committees")}
          />
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Setup checklist</h2>
          <p className="mt-1 text-sm text-slate-600">Quick signals for a healthy baseline before teams use the portals.</p>
          <div className="mt-4 space-y-2">
            <CheckRow
              ok={hasActivePeriod}
              label="Active strategic period"
              detail={sp ? `${sp.name} is ${sp.isActive ? "active" : "inactive"}.` : "None selected in the system."}
            />
            <CheckRow
              ok={hasActiveFy}
              label="Active fiscal year"
              detail={fy ? `FY ${fy.year} is ${fy.isActive ? "active" : "inactive"}.` : "No fiscal year tied to planning."}
            />
            <CheckRow ok={hasDepts} label="Organization structure" detail={`${departments.length} departments defined.`} />
            {canManage ? (
              <CheckRow ok={hasUsers} label="User accounts" detail={`${users.length} users can sign in (after passwords are set).`} />
            ) : null}
            <CheckRow
              ok={hasGoals && cascadeHealthy}
              label="Strategy content"
              detail={`${goals.length} goals; ${cascadeHealthy ? "objectives defined" : "add strategic objectives under goals"}.`}
            />
          </div>
        </section>

        {canManage ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">People by role</h2>
            <p className="mt-1 text-sm text-slate-600">Distribution across assigned roles.</p>
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100">
              {usersByRole.length === 0 ? (
                <li className="px-4 py-6 text-center text-sm text-slate-500">No users yet.</li>
              ) : (
                usersByRole.map(([role, count]) => (
                  <li key={role} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="font-medium text-slate-800">{role}</span>
                    <span className="tabular-nums text-slate-600">{count}</span>
                  </li>
                ))
              )}
            </ul>
          </section>
        ) : null}
      </div>

      <CascadeHelpCallout variant="plan" className="mt-0" />
        </>
      ) : null}

      {activeSection === "technical-committees" ? (
        <TechnicalCommitteesPanel canManage={canManage} onCountChange={setTcCount} />
      ) : null}

      {canManage && modal.kind === "users-list" ? (
        <ModalFrame
          title="People"
          description="Create, edit, or remove user accounts. Passwords are optional on create; set at least 8 characters when provided."
          onClose={closeModal}
          wide
        >
          <div className="mb-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setModal({ kind: "user-form", mode: "create" })}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              + Add person
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-sm text-slate-500">
                      No people yet. Click &quot;Add person&quot; to create the first account.
                    </td>
                  </tr>
                ) : null}
                {users.map((u) => (
                  <tr key={u.id} className={u.isActive === false ? "bg-slate-50/80" : undefined}>
                    <td className="px-3 py-2 font-medium text-slate-900">{u.name}</td>
                    <td className="px-3 py-2 text-slate-700">{u.email}</td>
                    <td className="px-3 py-2 text-slate-600">{u.role}</td>
                    <td className="px-3 py-2 text-slate-600">{u.department?.name ?? "—"}</td>
                    <td className="px-3 py-2">
                      {u.isActive === false ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                          Inactive
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "user-form", mode: "edit", user: u })}
                        className="mr-2 text-indigo-600 hover:underline"
                      >
                        Edit
                      </button>
                      {u.isActive !== false ? (
                        <button
                          type="button"
                          onClick={() =>
                            void runForm(async () => {
                              await apiJson(`/api/ref/users/${u.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: false })
                              });
                            })
                          }
                          className="mr-2 text-amber-700 hover:underline"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void runForm(async () => {
                              await apiJson(`/api/ref/users/${u.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: true })
                              });
                            })
                          }
                          className="mr-2 text-emerald-700 hover:underline"
                        >
                          Activate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "user-delete", user: u })}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "user-form" ? (
        <UserFormModal
          key={modal.mode === "edit" ? modal.user?.id : "new-user"}
          mode={modal.mode}
          user={modal.user}
          roles={roles}
          departments={departments}
          users={users}
          onClose={closeModal}
          onBack={() => setModal({ kind: "users-list" })}
          busy={formBusy}
          error={formError}
          onSubmit={(body) =>
            runForm(async () => {
              if (modal.mode === "create") {
                await apiJson("/api/ref/users", { method: "POST", body: JSON.stringify(body) });
              } else if (modal.user) {
                await apiJson(`/api/ref/users/${modal.user.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(body)
                });
              }
            })
          }
        />
      ) : null}

      {canManage && modal.kind === "user-delete" ? (
        <UserDeleteModal
          user={modal.user}
          busy={formBusy}
          error={formError}
          onClose={closeModal}
          onDeactivate={() =>
            runForm(async () => {
              await apiJson(`/api/ref/users/${modal.user.id}`, {
                method: "PATCH",
                body: JSON.stringify({ isActive: false })
              });
              setModal({ kind: "users-list" });
            })
          }
          onDelete={() =>
            runForm(async () => {
              await apiNoContent(`/api/ref/users/${modal.user.id}`, "DELETE");
            })
          }
        />
      ) : null}

      {canManage && modal.kind === "departments-list" ? (
        <ModalFrame title="Departments" description="Organizational units. Top-level departments have no parent." onClose={closeModal} wide>
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setModal({ kind: "department-form", mode: "create" })}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              + Add department
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Parent</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {departments.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-8 text-center text-sm text-slate-500">
                      No departments yet. Add one to assign users and scope KPIs.
                    </td>
                  </tr>
                ) : null}
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{d.name}</td>
                    <td className="px-3 py-2 text-slate-600">{d.parentDepartment?.name ?? "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "department-form", mode: "edit", department: d })}
                        className="mr-2 text-indigo-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "department-delete", department: d })}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "department-form" ? (
        <DepartmentFormModal
          key={modal.mode === "edit" ? modal.department?.id : "new-dept"}
          mode={modal.mode}
          department={modal.department}
          departments={departments}
          onClose={closeModal}
          onBack={() => setModal({ kind: "departments-list" })}
          busy={formBusy}
          error={formError}
          onSubmit={(body) =>
            runForm(async () => {
              if (modal.mode === "create") {
                await apiJson("/api/ref/departments", { method: "POST", body: JSON.stringify(body) });
              } else if (modal.department) {
                await apiJson(`/api/ref/departments/${modal.department.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(body)
                });
              }
            })
          }
        />
      ) : null}

      {canManage && modal.kind === "department-delete" ? (
        <ModalFrame title="Remove department?" description={modal.department.name} onClose={closeModal}>
          {formError ? <p className="mb-3 text-sm text-rose-600">{formError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={formBusy}
              onClick={() =>
                runForm(async () => {
                  await apiNoContent(`/api/ref/departments/${modal.department.id}`, "DELETE");
                })
              }
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {formBusy ? "Removing…" : "Remove"}
            </button>
            <button type="button" onClick={closeModal} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
              Cancel
            </button>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "fiscal-list" ? (
        <ModalFrame
          title="Fiscal years"
          description="Each fiscal year must fall within its strategic period’s year range. Only one fiscal year should be active at a time."
          onClose={closeModal}
          wide
        >
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setModal({ kind: "fiscal-form", mode: "create" })}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              + Add fiscal year
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Year</th>
                  <th className="px-3 py-2">Strategic period</th>
                  <th className="px-3 py-2">Active</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {fiscalYears.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">
                      No fiscal years yet. Create one and tie it to a strategic period.
                    </td>
                  </tr>
                ) : null}
                {fiscalYears.map((f) => (
                  <tr key={f.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{f.year}</td>
                    <td className="px-3 py-2 text-slate-600">{f.strategicPeriod?.name ?? "—"}</td>
                    <td className="px-3 py-2">{f.isActive ? "Yes" : "No"}</td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={`/plan/kpi-migration?targetFiscalYearId=${f.id}`}
                        className="mr-2 text-indigo-600 hover:underline"
                      >
                        Migrate KPIs
                      </Link>
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "fiscal-form", mode: "edit", fiscal: f })}
                        className="mr-2 text-indigo-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "fiscal-delete", fiscal: f })}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "fiscal-form" ? (
        <FiscalYearFormModal
          key={modal.mode === "edit" ? modal.fiscal?.id : "new-fy"}
          mode={modal.mode}
          fiscal={modal.fiscal}
          strategicPeriods={strategicPeriods}
          onClose={closeModal}
          onBack={() => setModal({ kind: "fiscal-list" })}
          busy={formBusy}
          error={formError}
          onSubmit={(body) =>
            runForm(async () => {
              const payload = { ...body };
              if (!payload.strategicPeriodId) delete payload.strategicPeriodId;
              if (modal.mode === "create") {
                await apiJson("/api/ref/fiscal-years", { method: "POST", body: JSON.stringify(payload) });
              } else if (modal.fiscal) {
                await apiJson(`/api/ref/fiscal-years/${modal.fiscal.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(payload)
                });
              }
            })
          }
        />
      ) : null}

      {canManage && modal.kind === "fiscal-delete" ? (
        <ModalFrame title="Remove fiscal year?" description={`FY ${modal.fiscal.year}`} onClose={closeModal}>
          {formError ? <p className="mb-3 text-sm text-rose-600">{formError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={formBusy}
              onClick={() =>
                runForm(async () => {
                  await apiNoContent(`/api/ref/fiscal-years/${modal.fiscal.id}`, "DELETE");
                })
              }
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {formBusy ? "Removing…" : "Remove"}
            </button>
            <button type="button" onClick={closeModal} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
              Cancel
            </button>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "periods-list" ? (
        <ModalFrame
          title="Strategic periods"
          description="Set the start and end year for each planning period. Activating one deactivates others."
          onClose={closeModal}
          wide
        >
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setModal({ kind: "period-form", mode: "create" })}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              + Add strategic period
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Years</th>
                  <th className="px-3 py-2">Active</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {strategicPeriods.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">
                      No strategic periods yet. Add one before fiscal years.
                    </td>
                  </tr>
                ) : null}
                {strategicPeriods.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{p.name}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {p.startYear}–{p.endYear}
                    </td>
                    <td className="px-3 py-2">{p.isActive ? "Yes" : "No"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "period-form", mode: "edit", period: p })}
                        className="mr-2 text-indigo-600 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "period-delete", period: p })}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ModalFrame>
      ) : null}

      {canManage && modal.kind === "period-form" ? (
        <StrategicPeriodFormModal
          key={modal.mode === "edit" ? modal.period?.id : "new-period"}
          mode={modal.mode}
          period={modal.period}
          onClose={closeModal}
          onBack={() => setModal({ kind: "periods-list" })}
          busy={formBusy}
          error={formError}
          onSubmit={(body) =>
            runForm(async () => {
              if (modal.mode === "create") {
                await apiJson("/api/ref/strategic-periods", { method: "POST", body: JSON.stringify(body) });
              } else if (modal.period) {
                await apiJson(`/api/ref/strategic-periods/${modal.period.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(body)
                });
              }
            })
          }
        />
      ) : null}

      {canManage && modal.kind === "period-delete" ? (
        <ModalFrame title="Remove strategic period?" description={modal.period.name} onClose={closeModal}>
          {formError ? <p className="mb-3 text-sm text-rose-600">{formError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={formBusy}
              onClick={() =>
                runForm(async () => {
                  await apiNoContent(`/api/ref/strategic-periods/${modal.period.id}`, "DELETE");
                })
              }
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {formBusy ? "Removing…" : "Remove"}
            </button>
            <button type="button" onClick={closeModal} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
              Cancel
            </button>
          </div>
        </ModalFrame>
      ) : null}
    </div>
  );
}

function UserDeleteModal({
  user,
  busy,
  error,
  onClose,
  onDeactivate,
  onDelete
}: {
  user: UserRow;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onDeactivate: () => void;
  onDelete: () => void;
}) {
  const [impact, setImpact] = useState<UserDeletionImpact | null>(null);
  const [impactError, setImpactError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setImpact(null);
    setImpactError(null);
    apiJson<UserDeletionImpact>(`/api/ref/users/${user.id}/deletion-impact`)
      .then((data) => {
        if (!cancelled) setImpact(data);
      })
      .catch((e) => {
        if (!cancelled) setImpactError(e instanceof Error ? e.message : "Could not load impact summary");
      });
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  return (
    <ModalFrame
      title="Remove or deactivate user?"
      description={`${user.name} (${user.email})`}
      onClose={onClose}
    >
      <div className="space-y-4 text-sm text-slate-700">
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
          <strong className="font-semibold">Recommended:</strong> deactivate when someone leaves the organisation.
          They can still sign in to view historical scorecards in read-only mode across Plan, Do, Check, and Act.
        </p>
        {impactError ? <p className="text-rose-700">{impactError}</p> : null}
        {impact ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="font-medium text-slate-900">If you permanently delete this account:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {impact.permanentDeleteWillRemove.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : !impactError ? (
          <p className="text-slate-500">Loading impact summary…</p>
        ) : null}
        {error ? <p className="text-rose-700">{error}</p> : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {user.isActive !== false ? (
          <button
            type="button"
            disabled={busy}
            onClick={onDeactivate}
            className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Deactivate (recommended)"}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          {busy ? "Removing…" : "Delete permanently"}
        </button>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
          Cancel
        </button>
      </div>
    </ModalFrame>
  );
}

function UserFormModal({
  mode,
  user,
  roles,
  departments,
  users,
  onClose,
  onBack,
  busy,
  error,
  onSubmit
}: {
  mode: "create" | "edit";
  user?: UserRow;
  roles: RoleRow[];
  departments: DepartmentRow[];
  users: UserRow[];
  onClose: () => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const sortedRoles = useMemo(() => sortRolesByCanonical(roles), [roles]);

  const [email, setEmail] = useState(user?.email ?? "");
  const [name, setName] = useState(user?.name ?? "");
  const [roleId, setRoleId] = useState(user?.roleId ?? roles[0]?.id ?? "");
  const [password, setPassword] = useState("");
  const [departmentId, setDepartmentId] = useState<string>(user?.departmentId ?? "");
  const [reportingManagerUserId, setReportingManagerUserId] = useState<string>(
    user?.reportingManagerUserId ?? user?.reportingManager?.id ?? ""
  );
  const [tier, setTier] = useState<string>(user?.staffScorecardTier ?? "Normal");
  const [isActive, setIsActive] = useState(user?.isActive !== false);

  useEffect(() => {
    setReportingManagerUserId(user?.reportingManagerUserId ?? user?.reportingManager?.id ?? "");
  }, [user?.id, user?.reportingManagerUserId, user?.reportingManager?.id]);

  const reportingManagerOptions = useMemo(() => {
    const candidates = users.filter((u) => u.id !== user?.id);
    const assignedId = user?.reportingManagerUserId ?? user?.reportingManager?.id;
    if (assignedId && user?.reportingManager && !candidates.some((u) => u.id === assignedId)) {
      return [
        ...candidates,
        {
          id: assignedId,
          name: user.reportingManager.name,
          email: "",
          roleId: "",
          role: "",
          staffScorecardTier: null,
          isActive: true,
          departmentId: null,
          department: null,
          reportingManagerUserId: null,
          reportingManager: null
        }
      ];
    }
    return candidates;
  }, [user?.id, user?.reportingManager, user?.reportingManagerUserId, users]);

  const assignedReportingManagerName = useMemo(() => {
    const assignedId = reportingManagerUserId || user?.reportingManagerUserId || user?.reportingManager?.id;
    if (!assignedId) return null;
    if (user?.reportingManager?.id === assignedId) return user.reportingManager.name;
    return users.find((u) => u.id === assignedId)?.name ?? user?.reportingManager?.name ?? null;
  }, [reportingManagerUserId, user?.reportingManager, user?.reportingManagerUserId, users]);

  useEffect(() => {
    if (sortedRoles.length === 0) return;
    if (!sortedRoles.some((r) => r.id === roleId)) {
      queueMicrotask(() => setRoleId(sortedRoles[0]!.id));
    }
  }, [sortedRoles, roleId]);

  return (
    <ModalFrame
      title={mode === "create" ? "Add person" : "Edit person"}
      description={mode === "edit" ? user?.email : undefined}
      onClose={onClose}
    >
      {error ? <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body: Record<string, unknown> = {
            email,
            name,
            roleId,
            staffScorecardTier: tier
          };
          if (password.trim()) body.password = password.trim();
          body.departmentId = departmentId || null;
          body.reportingManagerUserId = reportingManagerUserId || null;
          if (mode === "edit") body.isActive = isActive;
          onSubmit(body);
        }}
      >
        <label className={labelClass}>
          Full name
          <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className={labelClass}>
          Email
          <input
            className={inputClass}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>
        <label className={labelClass}>
          Role
          <select className={inputClass} value={roleId} onChange={(e) => setRoleId(e.target.value)} required>
            {sortedRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Password {mode === "edit" ? "(leave blank to keep current)" : "(optional; min 8 characters)"}
          <input
            className={inputClass}
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label className={labelClass}>
          Department
          <select className={inputClass} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">None</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Reporting manager
          {assignedReportingManagerName ? (
            <p className="mb-2 rounded-md border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
              <span className="font-medium">Currently assigned:</span> {assignedReportingManagerName}
            </p>
          ) : null}
          <select
            className={inputClass}
            value={reportingManagerUserId}
            onChange={(e) => setReportingManagerUserId(e.target.value)}
          >
            <option value="">None</option>
            {reportingManagerOptions.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {u.department?.name ? ` · ${u.department.name}` : ""}
                {u.isActive === false ? " (inactive)" : ""}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">
            Manager workspace scopes to direct reports on this line.
          </span>
        </label>
        <label className={labelClass}>
          Scorecard tier
          <select className={inputClass} value={tier} onChange={(e) => setTier(e.target.value)}>
            {STAFF_TIERS.map((t) => (
              <option key={t} value={t}>
                {tierLabel(t)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">
            {isStaffScorecardTier(tier)
              ? `Individual card targets: ${formatTierWeightGuide(tier)}.`
              : "Sets the BSC perspective weight targets on the individual card."}
          </span>
        </label>
        {mode === "edit" ? (
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>
              <span className="font-medium text-slate-900">Active account</span>
              <span className="mt-0.5 block text-xs text-slate-600">
                Inactive users can sign in and view records in read-only mode but cannot save changes.
              </span>
            </span>
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : mode === "create" ? "Create user" : "Save changes"}
          </button>
          <button type="button" onClick={onBack} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
            Back
          </button>
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
            Close
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function DepartmentFormModal({
  mode,
  department,
  departments,
  onClose,
  onBack,
  busy,
  error,
  onSubmit
}: {
  mode: "create" | "edit";
  department?: DepartmentRow;
  departments: DepartmentRow[];
  onClose: () => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
  onSubmit: (body: { name: string; parentDepartmentId?: string }) => void;
}) {
  const [name, setName] = useState(department?.name ?? "");
  const [parentId, setParentId] = useState(department?.parentDepartmentId ?? "");

  const parentChoices = departments.filter((d) => d.id !== department?.id);

  return (
    <ModalFrame title={mode === "create" ? "Add department" : "Edit department"} onClose={onClose}>
      {error ? <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            name,
            ...(parentId ? { parentDepartmentId: parentId } : {})
          });
        }}
      >
        <label className={labelClass}>
          Name
          <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={labelClass}>
          Parent department
          <select className={inputClass} value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">None (top level)</option>
            {parentChoices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
          </button>
          <button type="button" onClick={onBack} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
            Back
          </button>
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
            Close
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function FiscalYearFormModal({
  mode,
  fiscal,
  strategicPeriods,
  onClose,
  onBack,
  busy,
  error,
  onSubmit
}: {
  mode: "create" | "edit";
  fiscal?: FiscalYearRow;
  strategicPeriods: StrategicPeriodRow[];
  onClose: () => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const defaultPeriodId = fiscal?.strategicPeriod?.id ?? fiscal?.strategicPeriodId ?? strategicPeriods[0]?.id ?? "";
  const [year, setYear] = useState(fiscal?.year ?? new Date().getFullYear());
  const [strategicPeriodId, setStrategicPeriodId] = useState(defaultPeriodId);
  const [startMonth, setStartMonth] = useState(fiscal?.startMonth ?? 7);
  const [endMonth, setEndMonth] = useState(fiscal?.endMonth ?? 6);
  const [isActive, setIsActive] = useState(fiscal?.isActive ?? true);

  return (
    <ModalFrame
      title={mode === "create" ? "Add fiscal year" : "Edit fiscal year"}
      description="Year must fall within the selected strategic period’s range."
      onClose={onClose}
    >
      {error ? <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body: Record<string, unknown> = {
            year: Number(year),
            startMonth: Number(startMonth),
            endMonth: Number(endMonth),
            isActive
          };
          if (strategicPeriodId) body.strategicPeriodId = strategicPeriodId;
          onSubmit(body);
        }}
      >
        <label className={labelClass}>
          Calendar year
          <input className={inputClass} type="number" required min={1900} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} />
        </label>
        <label className={labelClass}>
          Strategic period
          <select
            className={inputClass}
            required={strategicPeriods.length > 0}
            value={strategicPeriodId}
            onChange={(e) => setStrategicPeriodId(e.target.value)}
          >
            <option value="">{strategicPeriods.length ? "Select period" : "No periods — API will create one"}</option>
            {strategicPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.startYear}–{p.endYear})
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Start month (1–12)
            <input
              className={inputClass}
              type="number"
              min={1}
              max={12}
              value={startMonth}
              onChange={(e) => setStartMonth(Number(e.target.value))}
            />
          </label>
          <label className={labelClass}>
            End month (1–12)
            <input
              className={inputClass}
              type="number"
              min={1}
              max={12}
              value={endMonth}
              onChange={(e) => setEndMonth(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded border-slate-300" />
          Set as active fiscal year
        </label>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
          </button>
          <button type="button" onClick={onBack} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
            Back
          </button>
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
            Close
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function StrategicPeriodFormModal({
  mode,
  period,
  onClose,
  onBack,
  busy,
  error,
  onSubmit
}: {
  mode: "create" | "edit";
  period?: StrategicPeriodRow;
  onClose: () => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState(period?.name ?? "");
  const [startYear, setStartYear] = useState(period?.startYear ?? new Date().getFullYear());
  const [endYear, setEndYear] = useState(period?.endYear ?? (period?.startYear ?? new Date().getFullYear()) + 4);
  const [startMonth, setStartMonth] = useState(period?.startMonth ?? 7);
  const [endMonth, setEndMonth] = useState(period?.endMonth ?? 6);
  const [isActive, setIsActive] = useState(period?.isActive ?? false);

  return (
    <ModalFrame
      title={mode === "create" ? "Add strategic period" : "Edit strategic period"}
      description="Set the calendar range for this planning period. End year must be the same as or after the start year."
      onClose={onClose}
    >
      {error ? <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            name,
            startYear,
            endYear,
            startMonth,
            endMonth,
            isActive
          });
        }}
      >
        <label className={labelClass}>
          Name
          <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Start year
            <input
              className={inputClass}
              type="number"
              required
              min={1900}
              max={2100}
              value={startYear}
              onChange={(e) => setStartYear(Number(e.target.value))}
            />
          </label>
          <label className={labelClass}>
            End year
            <input
              className={inputClass}
              type="number"
              required
              min={startYear}
              max={2100}
              value={endYear}
              onChange={(e) => setEndYear(Number(e.target.value))}
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Start month
            <input
              className={inputClass}
              type="number"
              min={1}
              max={12}
              value={startMonth}
              onChange={(e) => setStartMonth(Number(e.target.value))}
            />
          </label>
          <label className={labelClass}>
            End month
            <input
              className={inputClass}
              type="number"
              min={1}
              max={12}
              value={endMonth}
              onChange={(e) => setEndMonth(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded border-slate-300" />
          Set as active strategic period
        </label>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
          </button>
          <button type="button" onClick={onBack} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">
            Back
          </button>
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
            Close
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
