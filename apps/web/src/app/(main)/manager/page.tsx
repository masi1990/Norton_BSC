"use client";

import { FormEvent, Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiJson } from "@/lib/api";
import { StatusBadge, scorecardStatusLabel } from "@/components/StatusBadge";
import { EvidenceViewSection } from "@/components/EvidenceViewSection";
import { KpiNotificationBadge, useNotificationSummary } from "@/components/NotificationsPanel";
import {
  PreliminaryReviewPanel,
  type PreliminaryReview
} from "@/components/PreliminaryReviewPanel";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import {
  achieveForReviewView,
  quartersForReviewView,
  REVIEW_PERIOD_TABS,
  reviewViewLabel,
  type ReviewPerformanceView,
  type ReviewQuarterKey,
  weightedForReviewView
} from "@/lib/reviewPerformanceView";
import { ActPerformanceDecisionsPanel } from "@/components/ActPerformanceDecisionsPanel";
import { ManagerKpiAssigneesPanel } from "@/components/ManagerKpiAssigneesPanel";
import { WorkspaceQuickLinkCard, WorkspaceTabNav } from "@/components/WorkspaceTabNav";
import { tabPanelProps } from "@/lib/accessibleTabs";
import { ResponsibilitySummary, type ResolvedResponsibility } from "@/lib/kpiResponsibility";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass
} from "@/lib/kri";

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type QuarterKey = ReviewQuarterKey;
type PerformanceView = ReviewPerformanceView;

type Fy = { id: string; year: number; isActive?: boolean };

type PerformanceItem = {
  scorecardId: string;
  status: string;
  userId: string;
  userName: string;
  department: string;
  crossDept?: boolean;
  visibleViaReview?: boolean;
  corporateKpiId: string;
  initiativeId: string | null;
  kpiNo: number;
  kpiTitle: string;
  perspective: Perspective;
  measure: string;
  weight: number;
  targetOutput: number;
  /** Calendar months M1–M12 as recorded on the employee's scorecard. */
  months: number[];
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kpiResponsibility?: ResolvedResponsibility;
};

type OverviewResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  scope?: "team" | "org";
  directReportCount?: number;
  submittedCount?: number;
  count: number;
  items: PerformanceItem[];
};

type Me = { id: string; role: string };

type KpiGroup = {
  groupKey: string;
  kpiTitle: string;
  kpiNo: number;
  perspective: Perspective;
  employees: PerformanceItem[];
  responsibility: ResolvedResponsibility | null;
};

type ReviewSummary = { open: number; total: number };

const PERSPECTIVE_ORDER: readonly Perspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_STYLES: Record<
  Perspective,
  { surface: string; header: string; border: string; pillText: string; swatch: string }
> = {
  Financial: {
    surface: "bg-sky-50",
    header: "bg-sky-100",
    border: "border-sky-200",
    pillText: "text-sky-900",
    swatch: "bg-sky-400"
  },
  Customer: {
    surface: "bg-emerald-50",
    header: "bg-emerald-100",
    border: "border-emerald-200",
    pillText: "text-emerald-900",
    swatch: "bg-emerald-400"
  },
  InternalProcess: {
    surface: "bg-amber-50",
    header: "bg-amber-100",
    border: "border-amber-200",
    pillText: "text-amber-900",
    swatch: "bg-amber-400"
  },
  LearningAndGrowth: {
    surface: "bg-violet-50",
    header: "bg-violet-100",
    border: "border-violet-200",
    pillText: "text-violet-900",
    swatch: "bg-violet-400"
  }
};

const MANAGER_WORKSPACE_TABS = [
  { key: "dashboard", label: "Dashboard" },
  { key: "kpi-reassignment", label: "KPI reassignment" },
  { key: "preliminary-reviews", label: "Preliminary reviews" },
  { key: "midyear-decisions", label: "Half-year decisions", hint: "M1–6" },
  { key: "yearend-decisions", label: "Year-end decisions" }
] as const;

type ManagerWorkspaceTab = (typeof MANAGER_WORKSPACE_TABS)[number]["key"];

const QUARTER_MONTH_INDEXES: Record<QuarterKey, number[]> = {
  Q1: [0, 1, 2],
  Q2: [3, 4, 5],
  Q3: [6, 7, 8],
  Q4: [9, 10, 11]
};

const STATUS_FILTER_OPTIONS = ["Draft", "Submitted", "Moderated", "Approved", "Locked"] as const;

const PAGE_SIZE = 5;

const achieveFor = (item: PerformanceItem, view: PerformanceView): number =>
  achieveForReviewView(item, view);

const weightedFor = (item: PerformanceItem, view: PerformanceView): number =>
  weightedForReviewView(item, view);

const totalFor = (item: PerformanceItem, quarter: QuarterKey): number => {
  switch (quarter) {
    case "Q1": return Number(item.q1Total) || 0;
    case "Q2": return Number(item.q2Total) || 0;
    case "Q3": return Number(item.q3Total) || 0;
    case "Q4": return Number(item.q4Total) || 0;
  }
};

/** KRI aligned with the individual / department / corporate scorecards: OK at ≥90% achievement. */
const kriFor = (item: PerformanceItem, view: PerformanceView) =>
  deriveAchievementStatus(achieveFor(item, view));

const fmt = (value: number, digits = 2) =>
  Number.isFinite(value) ? value.toFixed(digits) : "—";

const groupKeyFor = (item: PerformanceItem) => `${item.corporateKpiId}:${item.initiativeId ?? ""}`;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Per-quarter months, individual target and weight for one employee line. */
function MonthsTable({ item, view }: { item: PerformanceItem; view: PerformanceView }) {
  const quarters = quartersForReviewView(view);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Target ({item.measure})</th>
            <th className="py-1 pr-3 font-medium">Weight</th>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <th key={idx} className="py-1 pr-3 font-medium">M{idx + 1}</th>
              ))
            )}
            {quarters.map((q) => (
              <th key={`${q}-total`} className="py-1 pr-3 font-medium">{q} total</th>
            ))}
            <th className="py-1 pr-3 font-medium">
              {reviewViewLabel(view)} achievement
            </th>
            <th className="py-1 font-medium">Weighted</th>
          </tr>
        </thead>
        <tbody>
          <tr className="text-slate-800">
            <td className="py-1 pr-3 tabular-nums">{fmt(item.targetOutput)}</td>
            <td className="py-1 pr-3 tabular-nums">{item.weight.toFixed(1)}%</td>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <td key={idx} className="py-1 pr-3 tabular-nums">{fmt(Number(item.months?.[idx] ?? 0))}</td>
              ))
            )}
            {quarters.map((q) => (
              <td key={`${q}-total`} className="py-1 pr-3 tabular-nums font-medium">
                {fmt(totalFor(item, q))}
              </td>
            ))}
            <td className="py-1 pr-3 tabular-nums">
              <span className={achievementPercentClass(achieveFor(item, view))}>
                {fmt(achieveFor(item, view))}%
              </span>
            </td>
            <td className="py-1 tabular-nums font-medium">{fmt(weightedFor(item, view))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function EmployeeDetail({
  item,
  view,
  onReviewsChanged
}: {
  item: PerformanceItem;
  view: PerformanceView;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <section>
        <h4 className="text-sm font-semibold text-slate-900">
          {view === "cumulative" ? "All months" : `${view} months`}, target &amp; weight
        </h4>
        <div className="mt-2">
          <MonthsTable item={item} view={view} />
        </div>
      </section>

      <EvidenceViewSection scorecardId={item.scorecardId} />

      <PreliminaryReviewPanel
        scorecardId={item.scorecardId}
        mode="manager"
        onReviewsChanged={onReviewsChanged}
      />
    </div>
  );
}

function EmployeeRow({
  item,
  view,
  reviewSummary,
  notificationCount,
  expanded,
  onToggleDetails,
  onReviewsChanged
}: {
  item: PerformanceItem;
  view: PerformanceView;
  reviewSummary: ReviewSummary | undefined;
  notificationCount: number;
  expanded: boolean;
  onToggleDetails: (scorecardId: string) => void;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  const achieve = achieveFor(item, view);
  const weighted = weightedFor(item, view);
  const kri = kriFor(item, view);

  return (
    <Fragment>
      <tr className="border-t border-slate-100/80 bg-white/60">
        <td className="px-4 py-2.5">
          <div className="font-medium text-slate-900">{item.userName}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>{item.department}</span>
            {item.crossDept ? (
              <span className="rounded-full bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800">
                Cross-dept
              </span>
            ) : null}
            {item.visibleViaReview ? (
              <span className="rounded-full bg-sky-100 px-1.5 py-0.5 font-medium text-sky-800">
                Matrix review
              </span>
            ) : null}
          </div>
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums">
          <span className={achievementPercentClass(achieve)}>{fmt(achieve)}%</span>
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums text-slate-800">{fmt(weighted)}</td>
        <td className="px-4 py-2.5">
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${kriStatusClass(kri)}`}>
            {kri}
          </span>
        </td>
        <td className="px-4 py-2.5">
          <StatusBadge status={item.status} />
        </td>
        <td className="px-4 py-2.5 text-center">
          <div className="inline-flex items-center gap-1.5">
            {reviewSummary && reviewSummary.total > 0 ? (
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                  reviewSummary.open > 0 ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"
                }`}
              >
                {reviewSummary.open > 0
                  ? `${reviewSummary.open} open`
                  : `${reviewSummary.total} closed`}
              </span>
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
            <KpiNotificationBadge count={notificationCount} />
          </div>
        </td>
        <td className="px-4 py-2.5 text-right">
          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="text-sm font-medium text-blue-700 hover:underline"
              onClick={() => onToggleDetails(item.scorecardId)}
            >
              {expanded ? "Hide details" : "Details"}
            </button>
            <Link
              href={`/staff/scorecards/${item.scorecardId}`}
              className="text-sm text-slate-600 hover:text-slate-900 hover:underline"
            >
              View
            </Link>
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-slate-100/80 bg-white/40">
          <td colSpan={7} className="px-4 py-3">
            <EmployeeDetail item={item} view={view} onReviewsChanged={onReviewsChanged} />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

function KpiGroupCard({
  group,
  view,
  defaultOpen,
  reviewSummaries,
  notificationByScorecard,
  expandedScorecardId,
  onToggleDetails,
  onReviewsChanged
}: {
  group: KpiGroup;
  view: PerformanceView;
  defaultOpen: boolean;
  reviewSummaries: Record<string, ReviewSummary>;
  notificationByScorecard: Record<string, number>;
  expandedScorecardId: string | null;
  onToggleDetails: (scorecardId: string) => void;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const employees = group.employees;
  const count = employees.length;
  const avgAchieve =
    count === 0 ? 0 : employees.reduce((sum, e) => sum + achieveFor(e, view), 0) / count;
  const addressCount = employees.filter((e) => kriFor(e, view) === "ADDRESS").length;
  const selfEvaluatedCount = employees.filter((e) => e.status === "Submitted").length;
  const kpiNotificationCount = employees.reduce(
    (sum, employee) => sum + (notificationByScorecard[employee.scorecardId] ?? 0),
    0
  );

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-sm">
      <header className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-0.5 flex shrink-0 items-center text-slate-500 hover:text-slate-800"
          aria-expanded={open}
          aria-label={open ? "Collapse employee list" : "Expand employee list"}
        >
          <Chevron open={open} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
              KPI {group.kpiNo}
            </span>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="text-left text-base font-semibold text-slate-900 hover:text-slate-700"
            >
              {group.kpiTitle}
            </button>
            {kpiNotificationCount > 0 ? <KpiNotificationBadge count={kpiNotificationCount} /> : null}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span>
              Avg achievement:{" "}
              <span className={`tabular-nums ${achievementPercentClass(avgAchieve)}`}>
                {fmt(avgAchieve)}%
              </span>
            </span>
            {addressCount > 0 ? (
              <span className="text-rose-700">{addressCount} need attention</span>
            ) : (
              <span className="text-emerald-700">All on track</span>
            )}
            {selfEvaluatedCount > 0 ? (
              <span className="text-sky-700">{selfEvaluatedCount} self evaluated</span>
            ) : null}
          </div>
          {group.responsibility ? (
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <ResponsibilitySummary responsibility={group.responsibility} />
              {addressCount > 0 && group.responsibility.owner ? (
                <p className="mt-1.5 text-xs text-amber-800">
                  Ask{" "}
                  <span className="font-medium">{group.responsibility.owner.name}</span> to update
                  official monthly performance on this line.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {open ? (
        <div className="border-t border-slate-100">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 text-right font-medium">Achievement</th>
                <th className="px-4 py-2 text-right font-medium">Weighted</th>
                <th className="px-4 py-2 font-medium">KRI</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-center font-medium">Reviews</th>
                <th className="px-4 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((item) => (
                <EmployeeRow
                  key={item.scorecardId}
                  item={item}
                  view={view}
                  reviewSummary={reviewSummaries[item.scorecardId]}
                  notificationCount={notificationByScorecard[item.scorecardId] ?? 0}
                  expanded={expandedScorecardId === item.scorecardId}
                  onToggleDetails={onToggleDetails}
                  onReviewsChanged={onReviewsChanged}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}

export default function ManagerPortalPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [fiscalYears, setFiscalYears] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [orgWide, setOrgWide] = useState(false);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [view, setView] = useState<PerformanceView>("Q1");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kriFilter, setKriFilter] = useState<"all" | "OK" | "ADDRESS">("all");
  const [quadrant, setQuadrant] = useState<"all" | Perspective>("all");
  const [page, setPage] = useState(1);

  const [expandedScorecardId, setExpandedScorecardId] = useState<string | null>(null);
  const [reviewSummaries, setReviewSummaries] = useState<Record<string, ReviewSummary>>({});
  const { summary: notificationSummary, reload: reloadNotifications } = useNotificationSummary(fyId || undefined);

  const activeTab = useMemo((): ManagerWorkspaceTab => {
    const tab = searchParams.get("tab");
    if (tab && MANAGER_WORKSPACE_TABS.some((entry) => entry.key === tab)) {
      return tab as ManagerWorkspaceTab;
    }
    return "dashboard";
  }, [searchParams]);

  const setActiveTab = useCallback(
    (tab: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", tab);
      router.replace(`/manager?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const loadReviewSummaries = useCallback(async (fiscalYearId: string) => {
    try {
      const data = await apiJson<{ items: PreliminaryReview[] }>(
        `/api/preliminary-reviews?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      const summaries: Record<string, ReviewSummary> = {};
      for (const review of data.items) {
        const entry = summaries[review.scorecardId] ?? { open: 0, total: 0 };
        entry.total += 1;
        if (review.status === "Open") entry.open += 1;
        summaries[review.scorecardId] = entry;
      }
      setReviewSummaries(summaries);
    } catch {
      setReviewSummaries({});
    }
  }, []);

  const loadOverview = useCallback(
    async (fiscalYearId: string, orgWideView: boolean) => {
      if (!fiscalYearId) return;
      setLoading(true);
      setErr(null);
      try {
        const params = new URLSearchParams({ fiscalYearId });
        if (orgWideView) params.set("orgWide", "true");
        const data = await apiJson<OverviewResponse>(
          `/api/manager/performance-overview?${params.toString()}`
        );
        setOverview(data);
        void loadReviewSummaries(fiscalYearId);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load");
        setOverview(null);
      } finally {
        setLoading(false);
      }
    },
    [loadReviewSummaries]
  );

  const loadInitial = useCallback(async () => {
    setErr(null);
    try {
      const [fy, user] = await Promise.all([
        apiJson<Fy[]>("/api/ref/fiscal-years"),
        apiJson<Me>("/api/auth/me")
      ]);
      setFiscalYears(fy);
      setMe(user);
      const active = fy.find((f) => f.isActive) ?? fy[0];
      setFyId(active?.id ?? "");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  useEffect(() => {
    if (!fyId) return;
    void Promise.resolve().then(() => loadOverview(fyId, orgWide));
  }, [fyId, orgWide, loadOverview]);

  const canOrgWide = me?.role === "SystemAdmin" || me?.role === "CEO";

  /** Any filter change restarts pagination and collapses the open detail panel. */
  const resetPaging = useCallback(() => {
    setPage(1);
    setExpandedScorecardId(null);
  }, []);

  const onReviewsChanged = useCallback((scorecardId: string, reviews: PreliminaryReview[]) => {
    setReviewSummaries((prev) => ({
      ...prev,
      [scorecardId]: {
        open: reviews.filter((r) => r.status === "Open").length,
        total: reviews.length
      }
    }));
    void reloadNotifications();
  }, [reloadNotifications]);

  const departments = useMemo(() => {
    const names = new Set((overview?.items ?? []).map((item) => item.department));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [overview?.items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (overview?.items ?? []).filter((item) => {
      if (departmentFilter !== "all" && item.department !== departmentFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (kriFilter !== "all" && kriFor(item, view) !== kriFilter) return false;
      if (term) {
        const haystack = `${item.userName} ${item.department} ${item.kpiTitle}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [overview?.items, departmentFilter, statusFilter, kriFilter, search, view]);

  /** Flattened, perspective-ordered KPI groups built from the filtered lines. */
  const flatGroups = useMemo(() => {
    const byPerspective = new Map<Perspective, Map<string, PerformanceItem[]>>();
    for (const p of PERSPECTIVE_ORDER) byPerspective.set(p, new Map());

    for (const item of filteredItems) {
      const groups = byPerspective.get(item.perspective)!;
      const key = groupKeyFor(item);
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    const result: KpiGroup[] = [];
    for (const perspective of PERSPECTIVE_ORDER) {
      if (quadrant !== "all" && perspective !== quadrant) continue;
      const groups = byPerspective.get(perspective)!;
      const kpiGroups: KpiGroup[] = Array.from(groups.entries()).map(([groupKey, employees]) => {
        const sorted = [...employees].sort((a, b) => a.userName.localeCompare(b.userName));
        return {
          groupKey,
          kpiTitle: sorted[0]!.kpiTitle,
          kpiNo: sorted[0]!.kpiNo,
          perspective,
          employees: sorted,
          responsibility: sorted[0]!.kpiResponsibility ?? null
        };
      });
      kpiGroups.sort((a, b) => a.kpiNo - b.kpiNo);
      result.push(...kpiGroups);
    }
    return result;
  }, [filteredItems, quadrant]);

  const totalPages = Math.max(1, Math.ceil(flatGroups.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageGroups = useMemo(
    () => flatGroups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [flatGroups, currentPage]
  );

  /** Page groups re-bucketed by perspective for section rendering. */
  const pageSections = useMemo(() => {
    const sections: Array<{ perspective: Perspective; groups: KpiGroup[] }> = [];
    for (const group of pageGroups) {
      const last = sections[sections.length - 1];
      if (last && last.perspective === group.perspective) {
        last.groups.push(group);
      } else {
        sections.push({ perspective: group.perspective, groups: [group] });
      }
    }
    return sections;
  }, [pageGroups]);

  const selfEvaluatedCount = useMemo(
    () => filteredItems.filter((i) => i.status === "Submitted").length,
    [filteredItems]
  );

  const openReviewCount = useMemo(
    () => Object.values(reviewSummaries).reduce((sum, entry) => sum + entry.open, 0),
    [reviewSummaries]
  );

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft);
    resetPaging();
  };

  const viewLabel = reviewViewLabel(view);
  const activeFy = fiscalYears.find((fy) => fy.id === fyId);

  const jumpSections = useMemo(() => {
    if (activeTab === "dashboard") {
      return [
        { id: "manager-dashboard-stats", label: "Overview" },
        { id: "manager-quick-links", label: "Actions" }
      ];
    }
    if (activeTab === "kpi-reassignment") {
      return [{ id: "manager-kpi-reassignment", label: "Reassignment" }];
    }
    if (activeTab === "preliminary-reviews") {
      return [
        { id: "manager-review-filters", label: "Filters" },
        { id: "manager-review-queue", label: "Queue", badge: String(filteredItems.length) }
      ];
    }
    if (activeTab === "midyear-decisions") {
      return [{ id: "manager-midyear-decisions", label: "Half-year decisions" }];
    }
    if (activeTab === "yearend-decisions") {
      return [{ id: "manager-yearend-decisions", label: "Year-end decisions" }];
    }
    return [];
  }, [activeTab, filteredItems.length]);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Manager workspace</h1>
            <p className="text-slate-600">
              {activeTab === "dashboard" ? (
                <>Overview of your team, KPI assignments, preliminary reviews, and performance decisions.</>
              ) : activeTab === "kpi-reassignment" ? (
                <>Add or remove assignees on KPI lines you supervise.</>
              ) : activeTab === "preliminary-reviews" ? (
                <>
                  {overview?.scope === "org" ? (
                    <>Organisation-wide performance view.</>
                  ) : (
                    <>
                      My team
                      {overview?.directReportCount != null
                        ? ` (${overview.directReportCount} direct report${overview.directReportCount === 1 ? "" : "s"})`
                        : ""}
                      {overview?.submittedCount != null && overview.submittedCount > 0
                        ? ` · ${overview.submittedCount} awaiting review`
                        : ""}
                      .
                    </>
                  )}{" "}
                  PDCA · Check — team KPI performance by quadrant. Open a line&apos;s details for monthly figures,
                  evidence, and preliminary-review feedback.
                </>
              ) : activeTab === "midyear-decisions" ? (
                <>Submit Reward, IDP, or PIP recommendations based on half-year moderated scores.</>
              ) : (
                <>Submit Reward, IDP, or PIP recommendations based on cumulative moderated scores.</>
              )}
            </p>
          </div>
          {(notificationSummary?.unreadTotal ?? 0) > 0 ? (
            <Link
              href="/notifications"
              className="inline-flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-900 hover:bg-indigo-100"
            >
              Notifications
              <KpiNotificationBadge count={notificationSummary?.unreadTotal ?? 0} />
            </Link>
          ) : null}
        </div>
      </header>

      <WorkspaceTabNav
        tabs={[...MANAGER_WORKSPACE_TABS]}
        active={activeTab}
        onChange={setActiveTab}
        className="mt-0"
        ariaLabel="Manager workspace sections"
        idPrefix="manager-workspace"
        showPanel={false}
      />

      <SectionJumpNav sections={jumpSections} />

      <div
        id="manager-scope-filters"
        className="scroll-mt-24 flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Fiscal year</span>
          <select
            className="mt-1 block min-w-[8rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            value={fyId}
            onChange={(e) => {
              setFyId(e.target.value);
              resetPaging();
            }}
          >
            {fiscalYears.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.year}
                {fy.isActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </label>
        {activeTab === "preliminary-reviews" && canOrgWide ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="rounded border-slate-300"
              checked={orgWide}
              onChange={(e) => {
                setOrgWide(e.target.checked);
                resetPaging();
              }}
            />
            Organisation-wide view
          </label>
        ) : null}
      </div>

      <div {...tabPanelProps("manager-workspace", activeTab)} className="space-y-6">
      {activeTab === "dashboard" ? (
        <>
          <CascadeHelpCallout variant="do" className="mt-0" />
          <div id="manager-dashboard-stats" className="scroll-mt-24 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" tabIndex={-1}>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Direct reports</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {overview?.directReportCount ?? "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Scorecard lines</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {overview?.count ?? "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Self evaluated</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-sky-800">{selfEvaluatedCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Open preliminary reviews</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-800">{openReviewCount}</p>
            </div>
          </div>
          <div id="manager-quick-links" className="scroll-mt-24 grid gap-3 sm:grid-cols-2" tabIndex={-1}>
            <WorkspaceQuickLinkCard
              title="KPI reassignment"
              description="Add or remove assignees on KPI lines you supervise. Changes sync to the corporate scorecard."
              onClick={() => setActiveTab("kpi-reassignment")}
            />
            <WorkspaceQuickLinkCard
              title="Preliminary reviews"
              description="Review team KPI achievement by quadrant, monthly figures, evidence, and optional manager feedback."
              badge={openReviewCount > 0 ? `${openReviewCount} open` : undefined}
              onClick={() => setActiveTab("preliminary-reviews")}
            />
            <WorkspaceQuickLinkCard
              title="Half-year performance decisions"
              description="Submit Reward, IDP, or PIP recommendations based on half-year moderated scores (M1–6)."
              onClick={() => setActiveTab("midyear-decisions")}
            />
            <WorkspaceQuickLinkCard
              title="Year-end performance decisions"
              description="Submit Reward, IDP, or PIP recommendations based on cumulative moderated scores."
              onClick={() => setActiveTab("yearend-decisions")}
            />
          </div>
          {activeFy ? (
            <p className="text-sm text-slate-500">
              Showing FY {activeFy.year}
              {activeFy.isActive ? " (active fiscal year)" : ""}.
            </p>
          ) : null}
        </>
      ) : null}

      {activeTab === "kpi-reassignment" ? (
        <section
          id="manager-kpi-reassignment"
          className="scroll-mt-24 rounded-xl border border-cyan-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">KPI reassignment</h2>
            <p className="mt-1 text-sm text-slate-600">
              Add or remove assignees on KPI lines you supervise. Changes sync to the corporate scorecard.
            </p>
          </div>
          <ManagerKpiAssigneesPanel fiscalYearId={fyId || undefined} />
        </section>
      ) : null}

      {activeTab === "preliminary-reviews" ? (
        <>
          <section
            id="manager-review-filters"
            className="scroll-mt-24 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            tabIndex={-1}
          >
            <div className="flex flex-wrap items-end gap-4">
              <div className="w-full">
                <IndividualPerformancePeriodTabs
                  tabs={REVIEW_PERIOD_TABS}
                  active={view}
                  onChange={(next) => {
                    if (next === "all") return;
                    setView(next);
                    resetPaging();
                  }}
                  accent="cyan"
                  idPrefix="manager-review-period"
                  panelId="manager-review-queue"
                  showPanel={false}
                />
              </div>

              <div className="ml-auto text-right text-sm text-slate-600">
                {overview ? (
                  <>
                    <div className="tabular-nums font-medium text-slate-900">
                      {filteredItems.length} scorecard line{filteredItems.length === 1 ? "" : "s"}
                    </div>
                    {selfEvaluatedCount > 0 ? (
                      <div className="text-sky-700">{selfEvaluatedCount} self evaluated</div>
                    ) : null}
                    {openReviewCount > 0 ? (
                      <div className="text-amber-700">
                        {openReviewCount} open review{openReviewCount === 1 ? "" : "s"}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <form onSubmit={applySearch} className="flex min-w-[16rem] flex-1 items-end gap-2">
                <label className="block flex-1 text-sm">
                  <span className="font-medium text-slate-700">Search</span>
                  <input
                    type="search"
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Employee, department, or KPI…"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Search
                </button>
                {search ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSearchDraft("");
                      resetPaging();
                    }}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                  >
                    Clear
                  </button>
                ) : null}
              </form>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">Quadrant view</span>
                <select
                  className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  value={quadrant}
                  onChange={(e) => {
                    setQuadrant(e.target.value as "all" | Perspective);
                    resetPaging();
                  }}
                >
                  <option value="all">All quadrants</option>
                  {PERSPECTIVE_ORDER.map((perspective) => (
                    <option key={perspective} value={perspective}>
                      {PERSP_LABEL[perspective]} only
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">Department</span>
                <select
                  className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    resetPaging();
                  }}
                >
                  <option value="all">All departments</option>
                  {departments.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">Status</span>
                <select
                  className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    resetPaging();
                  }}
                >
                  <option value="all">All statuses</option>
                  {STATUS_FILTER_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {scorecardStatusLabel(status)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">KRI</span>
                <select
                  className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  value={kriFilter}
                  onChange={(e) => {
                    setKriFilter(e.target.value as "all" | "OK" | "ADDRESS");
                    resetPaging();
                  }}
                >
                  <option value="all">All KRI</option>
                  <option value="OK">OK</option>
                  <option value="ADDRESS">ADDRESS</option>
                </select>
              </label>
            </div>
          </section>

          {err ? (
            <p className="text-sm text-rose-700" role="alert">
              {err}{" "}
              <Link className="underline" href="/login">
                Sign in
              </Link>{" "}
              (Manager+).
            </p>
          ) : null}

          {loading ? <p className="text-sm text-slate-600">Loading team performance…</p> : null}

          {!loading && overview && overview.count === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
              No individual scorecard lines found for FY {overview.fiscalYear}. Assign KPIs in the Plan phase first.
            </p>
          ) : null}

          {!loading && overview && overview.count > 0 && flatGroups.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
              No KPI lines match the current search or filters.
            </p>
          ) : null}

          {!loading && overview && pageSections.length > 0 ? (
            <div className="scroll-mt-24 space-y-5" {...tabPanelProps("manager-review-period", view, "manager-review-queue")}>
              {pageSections.map((section, sectionIdx) => {
                const style = PERSPECTIVE_STYLES[section.perspective];
                return (
                  <section
                    key={`${section.perspective}-${sectionIdx}`}
                    className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}
                  >
                    <header className={`flex items-center justify-between px-4 py-3 ${style.header}`}>
                      <h2 className={`flex items-center gap-2 text-lg font-semibold ${style.pillText}`}>
                        <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                        {PERSP_LABEL[section.perspective]}
                      </h2>
                      <span className={`text-sm ${style.pillText}`}>
                        {section.groups.length} KPI{section.groups.length === 1 ? "" : "s"} on this page
                      </span>
                    </header>

                    <div className={`space-y-3 p-4 ${style.surface}`}>
                      <p className="text-xs text-slate-600">
                        Showing {viewLabel} achievement %, weighted score, and KRI for each line. Open Details for
                        months, evidence, and preliminary reviews.
                      </p>
                      {section.groups.map((group) => (
                        <KpiGroupCard
                          key={group.groupKey}
                          group={group}
                          view={view}
                          defaultOpen={group.employees.length <= 3}
                          reviewSummaries={reviewSummaries}
                          notificationByScorecard={notificationSummary?.byScorecard ?? {}}
                          expandedScorecardId={expandedScorecardId}
                          onToggleDetails={(id) =>
                            setExpandedScorecardId((current) => (current === id ? null : id))
                          }
                          onReviewsChanged={onReviewsChanged}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : null}

          {!loading && overview && flatGroups.length > 0 ? (
            <nav
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm"
              aria-label="Pagination"
            >
              <span className="text-slate-600">
                Page <span className="font-medium tabular-nums">{currentPage}</span> of{" "}
                <span className="font-medium tabular-nums">{totalPages}</span>
                {" · "}
                {flatGroups.length} KPI line{flatGroups.length === 1 ? "" : "s"}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    setExpandedScorecardId(null);
                  }}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    setExpandedScorecardId(null);
                  }}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </nav>
          ) : null}
        </>
      ) : null}

      {activeTab === "midyear-decisions" ? (
        <section
          id="manager-midyear-decisions"
          className="scroll-mt-24 rounded-xl border border-sky-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Half-year performance decisions (M1–6)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Submit Reward, IDP, or PIP recommendations based on half-year moderated scores for your team.
            </p>
          </div>
          <ActPerformanceDecisionsPanel
            fiscalYearId={fyId || undefined}
            reviewPhase="MidYear"
            showWorkflowHelp={false}
          />
        </section>
      ) : null}

      {activeTab === "yearend-decisions" ? (
        <section
          id="manager-yearend-decisions"
          className="scroll-mt-24 rounded-xl border border-violet-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Year-end performance decisions</h2>
            <p className="mt-1 text-sm text-slate-600">
              Submit Reward, IDP, or PIP recommendations based on cumulative moderated scores for your team.
            </p>
          </div>
          <ActPerformanceDecisionsPanel
            fiscalYearId={fyId || undefined}
            reviewPhase="YearEnd"
            showWorkflowHelp={false}
          />
        </section>
      ) : null}
      </div>
    </div>
  );
}
