"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { AdoptedActScorecardBanner, type AdoptedActDecision } from "@/components/AdoptedActScorecardBanner";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import {
  groupScorecardRowsByParent,
  paginateScorecardGroups,
  type ScorecardRowGroup
} from "@/lib/scorecardTableLayout";
import {
  buildCheckModeratedPerspectiveAggregates,
  buildSelfPerspectiveAggregates,
  isPublishedModeratedPerformance,
  QUADRANT_TOTAL_CARDS,
  sumGrandAggregate,
  weightedForPerformanceTab,
  type Perspective
} from "@/lib/perspective-aggregates";
import {
  fmtDiff,
  diffClass,
  fmtScore as fmt,
  PERSP_LABEL,
  PERSPECTIVE_ORDER,
  PERSPECTIVE_STYLES,
  QUADRANT_SCORE_CELL,
  QUADRANT_TOTALS_GRID
} from "@/lib/quadrant-totals";
import { StatusBadge } from "@/components/StatusBadge";

type QuadrantViewTab = "all" | Perspective;

type Me = { id: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };
type UserOption = {
  id: string;
  name: string;
  department?: { id: string; name: string } | null;
};

type PerformanceTab = "Q1" | "Q2" | "Q3" | "Q4" | "all" | "cumulative";
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";

type ScorecardPerformance = {
  scorecardId: string | null;
  status: string | null;
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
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
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kri: { q1: KriStatus; q2: KriStatus; q3: KriStatus; q4: KriStatus; cumulative: KriStatus };
};

type ScorecardGridRow = {
  rowKey: string;
  rowType: "parent" | "child";
  corporateKpiId?: string;
  departmentKpiId?: string | null;
  no: number;
  srNo?: string | null;
  strategicObjective?: string | null;
  specificObjective?: string | null;
  kpiTitle: string;
  initiativeTitle: string | null;
  department: string;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: Perspective;
  performance: ScorecardPerformance | null;
  selfPerformance?: ScorecardPerformance | null;
};

type ScorecardGridResponse = { rows: ScorecardGridRow[]; userId?: string };

type AdoptedScorecardResponse = {
  adopted: boolean;
  fiscalYearId: string;
  userId: string;
  fiscalYear: { id: string; year: number } | null;
  user: { id: string; name: string; department: string | null } | null;
  decision: AdoptedActDecision | null;
};

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

type MonthKey = (typeof MONTH_KEYS)[number];

const PERFORMANCE_TABS: Array<{ key: PerformanceTab; label: string; hint?: string }> = [
  { key: "Q1", label: "Q1", hint: "M1–3" },
  { key: "Q2", label: "Q2", hint: "M4–6" },
  { key: "Q3", label: "Q3", hint: "M7–9" },
  { key: "Q4", label: "Q4", hint: "M10–12" },
  { key: "all", label: "All months", hint: "M1–12" },
  { key: "cumulative", label: "Cumulative" }
];

const QUARTER_MONTHS: Record<QuarterKey, MonthKey[]> = {
  Q1: ["month1", "month2", "month3"],
  Q2: ["month4", "month5", "month6"],
  Q3: ["month7", "month8", "month9"],
  Q4: ["month10", "month11", "month12"]
};

const isQuarterTab = (tab: PerformanceTab): tab is QuarterKey =>
  tab === "Q1" || tab === "Q2" || tab === "Q3" || tab === "Q4";

const moderationStatusLabel = (status: string | null | undefined) => {
  switch (status) {
    case "Draft":
      return "Not self evaluated";
    case "Submitted":
      return "Awaiting moderation";
    case "Moderated":
      return "Moderated";
    case "Approved":
      return "Approved";
    case "Locked":
      return "Locked";
    default:
      return status ?? "—";
  }
};

function PerformanceRow({
  label,
  perf,
  row,
  performanceTab,
  visibleMonths,
  tone
}: {
  label: string;
  perf: ScorecardPerformance | null | undefined;
  row: ScorecardGridRow;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
  tone: "self" | "moderated";
}) {
  const rowClass =
    tone === "self" ? "border-t border-slate-100 bg-slate-50/80" : "border-t border-violet-100 bg-violet-50/50";
  const labelClass = tone === "self" ? "font-semibold text-slate-600" : "font-semibold text-violet-900";

  const renderKri = (achievementPercent: number) => {
    const kri = deriveAchievementStatus(achievementPercent);
    return (
      <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(kri)}`}>
        {kri}
      </span>
    );
  };

  if (!perf) {
    return (
      <tr className={rowClass}>
        <td colSpan={20} className="p-2 text-xs text-slate-400">
          {label} — no data
        </td>
      </tr>
    );
  }

  const quarter = isQuarterTab(performanceTab) ? performanceTab : null;
  const total = quarter
    ? perf[`${quarter.toLowerCase()}Total` as "q1Total"]
    : perf.cumulativeTotal;
  const achieve = quarter
    ? perf[`${quarter.toLowerCase()}Achieve` as "q1Achieve"]
    : perf.cumulativeAchieve;
  const weighted = quarter
    ? perf[`${quarter.toLowerCase()}Weighted` as "q1Weighted"]
    : perf.cumulativeWeighted;

  return (
    <tr className={rowClass}>
      <td className={`p-2 text-xs ${labelClass}`}>{label}</td>
      <td className="p-2 tabular-nums text-slate-700">{row.targetOutput}</td>
      <td className="p-2 tabular-nums text-slate-700">{row.weight.toFixed(1)}%</td>
      {performanceTab !== "cumulative" && visibleMonths.length > 0
        ? visibleMonths.map((key) => (
            <td key={key} className="p-2 tabular-nums text-slate-700">
              {fmt(Number(perf[key]))}
            </td>
          ))
        : null}
      {performanceTab === "cumulative" ? (
        <>
          <td className="p-2 tabular-nums">{fmt(perf.q1Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q2Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q3Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q4Weighted)}</td>
        </>
      ) : (
        <td className="p-2 tabular-nums font-medium">{fmt(Number(total))}</td>
      )}
      <td className="p-2">{renderKri(Number(achieve))}</td>
      <td className="p-2 tabular-nums">
        <span className={achievementPercentClass(Number(achieve))}>{fmt(Number(achieve))}%</span>
      </td>
      <td className="p-2">
        <ScorecardWeightedScore
          weighted={Number(weighted)}
          achievePercent={Number(achieve)}
          weight={row.weight}
          className="font-medium"
        />
      </td>
    </tr>
  );
}

function KpiLineCard({
  row,
  performanceTab,
  visibleMonths,
  nested = false
}: {
  row: ScorecardGridRow;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
  nested?: boolean;
}) {
  const selfPerf = row.selfPerformance;
  const modPerf = row.performance;
  const hasModerated = isPublishedModeratedPerformance(modPerf);

  return (
    <article
      className={
        nested
          ? "overflow-hidden rounded-md border border-slate-200/80 bg-white/80"
          : "overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
      }
    >
      <header className={`border-b border-slate-100 ${nested ? "px-3 py-2" : "px-4 py-3"}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            {nested ? (
              <div className="flex items-start gap-2">
                <span className="text-slate-400" aria-hidden="true">
                  ↳
                </span>
                <div>
                  <h4 className="font-medium text-slate-900">{row.initiativeTitle ?? row.kpiTitle}</h4>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {row.department} · {row.measure} · Target {fmt(row.targetOutput)} · Weight{" "}
                    {row.weight.toFixed(1)}%
                  </p>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">KPI {row.no}</p>
                <h3 className="font-semibold text-slate-900">{row.initiativeTitle ?? row.kpiTitle}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {row.department} · {row.measure}
                </p>
              </>
            )}
          </div>
          <StatusBadge status={selfPerf?.status ?? modPerf?.status ?? "Draft"} />
        </div>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="p-2 font-medium">Source</th>
              <th className="p-2 font-medium">Target</th>
              <th className="p-2 font-medium">Weight</th>
              {performanceTab !== "cumulative" && visibleMonths.length > 0
                ? visibleMonths.map((key) => (
                    <th key={key} className="p-2 font-medium">
                      M{MONTH_KEYS.indexOf(key) + 1}
                    </th>
                  ))
                : null}
              {performanceTab === "cumulative" ? (
                <>
                  <th className="p-2 font-medium">Q1 wt</th>
                  <th className="p-2 font-medium">Q2 wt</th>
                  <th className="p-2 font-medium">Q3 wt</th>
                  <th className="p-2 font-medium">Q4 wt</th>
                </>
              ) : (
                <th className="p-2 font-medium">
                  {isQuarterTab(performanceTab) ? `${performanceTab} total` : "M1–12 total"}
                </th>
              )}
              <th className="p-2 font-medium">KRI</th>
              <th className="p-2 font-medium">Achieve %</th>
              <th className="p-2 font-medium">Weighted</th>
            </tr>
          </thead>
          <tbody>
            <PerformanceRow
              label="Self-evaluated"
              perf={selfPerf}
              row={row}
              performanceTab={performanceTab}
              visibleMonths={visibleMonths}
              tone="self"
            />
            <PerformanceRow
              label="Moderated"
              perf={hasModerated ? modPerf : null}
              row={row}
              performanceTab={performanceTab}
              visibleMonths={visibleMonths}
              tone="moderated"
            />
            {!hasModerated ? (
              <tr className="border-t border-violet-100 bg-violet-50/30">
                <td colSpan={20} className="p-2 text-xs text-violet-800">
                  Moderated values not published yet ({moderationStatusLabel(modPerf?.status)}).
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function KpiParentGroupCard({
  group,
  performanceTab,
  visibleMonths
}: {
  group: ScorecardRowGroup<ScorecardGridRow>;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
}) {
  const { parent, children } = group;
  const isStandalone = children.length === 0 && !!parent.departmentKpiId;
  const parentTitle = parent.specificObjective || parent.kpiTitle;

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              KPI {parent.no}
              {children.length > 0
                ? ` · ${children.length} initiative${children.length === 1 ? "" : "s"}`
                : null}
            </p>
            <h3 className="font-semibold text-slate-900">{parentTitle}</h3>
            {parent.strategicObjective ? (
              <p className="mt-1 text-xs text-slate-600">{parent.strategicObjective}</p>
            ) : null}
            <p className="mt-1 text-xs text-slate-500">
              {parent.department} · {parent.measure} · Target {fmt(parent.targetOutput)} · Weight{" "}
              {parent.weight.toFixed(1)}%
            </p>
          </div>
        </div>
      </header>
      <div className="space-y-3 p-4">
        {isStandalone ? (
          <KpiLineCard row={parent} performanceTab={performanceTab} visibleMonths={visibleMonths} />
        ) : (
          children.map((child) => (
            <KpiLineCard
              key={child.rowKey}
              row={child}
              performanceTab={performanceTab}
              visibleMonths={visibleMonths}
              nested
            />
          ))
        )}
      </div>
    </article>
  );
}

export default function StaffCheckPage() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isActView = pathname.includes("/staff/act");
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState(searchParams.get("fiscalYearId") ?? "");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState(searchParams.get("userId") ?? "");
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>("Q1");
  const [quadrantViewTab, setQuadrantViewTab] = useState<QuadrantViewTab>("all");
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });
  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loadingGrid, setLoadingGrid] = useState(false);
  const [adoption, setAdoption] = useState<AdoptedScorecardResponse | null>(null);
  const [loadingAdoption, setLoadingAdoption] = useState(false);
  const [bulkAllWorking, setBulkAllWorking] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);

  const isElevated = roleHasAtLeast(me?.role, "Manager");
  const viewingSelf = !!me && (me.id === selectedUserId || !selectedUserId);
  const selectedUser = users.find((u) => u.id === selectedUserId);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(user.role, "Manager");
      const [fyRows, userRows] = await Promise.all([
        apiJson<Fy[]>(`/api/ref/fiscal-years${elevated ? "?all=1" : ""}`),
        elevated ? apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[]) : Promise.resolve([] as UserOption[])
      ]);
      setMe(user);
      setFys(fyRows);
      setUsers(userRows);
      const urlUserId = searchParams.get("userId");
      setSelectedUserId(urlUserId && (urlUserId === user.id || elevated) ? urlUserId : user.id);
      setFyId((prev) => {
        const urlFy = searchParams.get("fiscalYearId");
        if (urlFy && fyRows.some((row) => row.id === urlFy)) return urlFy;
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  const loadAdoption = useCallback(async () => {
    if (!fyId) {
      setAdoption(null);
      return;
    }
    const userId = selectedUserId || me?.id;
    if (!userId) return;
    setLoadingAdoption(true);
    try {
      const params = new URLSearchParams({ fiscalYearId: fyId, userId });
      const data = await apiJson<AdoptedScorecardResponse>(
        `/api/act/adopted-scorecard?${params.toString()}`
      );
      setAdoption(data);
    } catch {
      setAdoption(null);
    } finally {
      setLoadingAdoption(false);
    }
  }, [fyId, me?.id, selectedUserId]);

  const loadGrid = useCallback(async () => {
    if (!fyId) {
      setGrid(null);
      return;
    }
    const userId = selectedUserId || me?.id;
    if (!userId) return;
    setLoadingGrid(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        level: "individual",
        fiscalYearId: fyId,
        userId,
        performanceView: "check"
      });
      const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
      setGrid(data);
    } catch (e) {
      setError((e as Error).message);
      setGrid(null);
    } finally {
      setLoadingGrid(false);
    }
  }, [fyId, me?.id, selectedUserId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  useEffect(() => {
    if (!fyId || !me) return;
    void Promise.resolve().then(() => loadAdoption());
  }, [fyId, me, loadAdoption, selectedUserId]);

  useEffect(() => {
    if (!fyId || !me) return;
    if (isActView && !adoption?.adopted && !loadingAdoption) {
      setGrid(null);
      return;
    }
    void Promise.resolve().then(() => loadGrid());
  }, [fyId, me, loadGrid, isActView, adoption?.adopted, loadingAdoption]);

  useEffect(() => {
    setPerspectivePages({
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    });
  }, [fyId, performanceTab, selectedUserId, quadrantViewTab]);

  const visiblePerspectives = useMemo(() => {
    if (quadrantViewTab === "all") return [...PERSPECTIVE_ORDER];
    return [quadrantViewTab];
  }, [quadrantViewTab]);

  const activePerformanceTabLabel =
    PERFORMANCE_TABS.find((tab) => tab.key === performanceTab)?.label ?? performanceTab;

  const runBulkSaveAllUsers = async () => {
    if (!fyId) return;
    setBulkAllWorking(true);
    setBulkMessage(null);
    setError(null);
    try {
      const data = await apiJson<{
        succeeded: number;
        failed: number;
        total: number;
        fiscalYear: number;
      }>("/api/moderation/bulk/months/fiscal-year", {
        method: "POST",
        body: JSON.stringify({
          fiscalYearId: fyId,
          copyFromSelf: true
        })
      });
      setBulkMessage(
        `Saved moderated performance for ${data.succeeded}/${data.total} scorecard lines (FY ${data.fiscalYear}).`
      );
      await loadGrid();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bulk save failed");
    } finally {
      setBulkAllWorking(false);
    }
  };

  const visibleMonths: MonthKey[] = useMemo(() => {
    if (performanceTab === "all") return [...MONTH_KEYS];
    if (isQuarterTab(performanceTab)) return QUARTER_MONTHS[performanceTab];
    return [];
  }, [performanceTab]);

  const groupedByPerspective = useMemo(() => {
    const map = new Map<Perspective, ScorecardGridRow[]>();
    for (const p of PERSPECTIVE_ORDER) map.set(p, []);
    for (const row of grid?.rows ?? []) {
      const list = map.get(row.perspective) ?? [];
      list.push(row);
      map.set(row.perspective, list);
    }
    return map;
  }, [grid?.rows]);

  const selfPerspectiveAggregates = useMemo(
    () => buildSelfPerspectiveAggregates(grid?.rows ?? []),
    [grid?.rows]
  );

  const moderatedPerspectiveAggregates = useMemo(
    () => buildCheckModeratedPerspectiveAggregates(grid?.rows ?? []),
    [grid?.rows]
  );

  const selfGrandAggregate = useMemo(
    () => sumGrandAggregate(selfPerspectiveAggregates),
    [selfPerspectiveAggregates]
  );

  const moderatedGrandAggregate = useMemo(
    () => sumGrandAggregate(moderatedPerspectiveAggregates),
    [moderatedPerspectiveAggregates]
  );

  const fiscalYearLabel = adoption?.fiscalYear ? `FY ${adoption.fiscalYear.year}` : "this fiscal year";
  const displayName =
    adoption?.user?.name ?? selectedUser?.name ?? (viewingSelf ? me?.name : "Employee") ?? "Employee";
  const showScorecardGrid = !isActView || adoption?.adopted;

  if (loading) {
    return <p className="text-sm text-slate-600">Loading individual moderated scorecard…</p>;
  }

  if (error && !grid) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
        <p className="font-medium">Could not load scorecard</p>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
        <p className="font-medium">Please sign in again.</p>
      </div>
    );
  }

  const normalizedRole = normalizeAppRole(me.role);
  if (!normalizedRole || !["Employee", "Manager", "CEO", "SystemAdmin"].includes(normalizedRole)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Individual moderated scorecard unavailable for your role.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section
        className={
          isActView
            ? "rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm"
            : "rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-sm"
        }
      >
        <p
          className={
            isActView
              ? "text-xs font-semibold uppercase tracking-wide text-emerald-800"
              : "text-xs font-semibold uppercase tracking-wide text-amber-800"
          }
        >
          PDCA · {isActView ? "Act" : "Check"}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          {isActView ? "CEO-adopted scorecard" : "Individual moderated scorecard"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {isActView ? (
            <>
              Your official performance record after CEO adoption of moderated results. Compare self-evaluated
              and moderated lines below; moderated values are the adopted record. During Check, see{" "}
              <Link href="/staff/check" className="font-medium text-amber-800 underline">
                moderated scorecard
              </Link>
              .
            </>
          ) : (
            <>
              Read-only comparison of your self-evaluated monthly performance and the moderated results after
              calibration. To edit self-evaluated months, use the{" "}
              <Link href="/staff" className="font-medium text-cyan-800 underline">
                Individual workspace (Do)
              </Link>
              . After CEO adoption, view the final record on{" "}
              <Link href="/staff/act" className="font-medium text-emerald-800 underline">
                Act scorecard
              </Link>
              .
            </>
          )}
        </p>
      </section>

      {adoption?.adopted && adoption.decision ? (
        <AdoptedActScorecardBanner
          decision={adoption.decision}
          employeeName={displayName}
          fiscalYearLabel={fiscalYearLabel}
          variant={isActView ? "full" : "banner"}
          actView={isActView}
        />
      ) : null}

      {isActView && !loadingAdoption && !adoption?.adopted ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Adoption pending</h2>
          <p className="mt-2 text-sm text-slate-600">
            {viewingSelf
              ? "Your CEO-adopted scorecard will appear here once the manager has submitted a performance decision and the CEO has adopted your moderated results."
              : `${displayName} does not yet have a CEO-adopted scorecard for ${fiscalYearLabel}.`}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {isElevated ? (
              <>
                Track decisions on{" "}
                <Link href="/executive" className="font-medium text-emerald-800 underline">
                  Executive decisions (Act)
                </Link>
                .
              </>
            ) : (
              <>
                You can still review moderated lines during Check on{" "}
                <Link href="/staff/check" className="font-medium text-amber-800 underline">
                  moderated scorecard
                </Link>
                .
              </>
            )}
          </p>
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" aria-label="Scorecard view">
          {isActView ? (
            <span className="rounded-md bg-emerald-800 px-3 py-2 text-sm font-medium text-white">
              CEO-adopted scorecard
            </span>
          ) : (
            <span className="rounded-md bg-amber-800 px-3 py-2 text-sm font-medium text-white">
              Individual moderated scorecard
            </span>
          )}
          {isActView ? (
            <Link
              href="/staff/check"
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
            >
              Check view
            </Link>
          ) : (
            <Link
              href="/staff/act"
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
            >
              Act view
            </Link>
          )}
        </nav>
        {!viewingSelf && selectedUser ? (
          <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Read-only view — <span className="font-medium">{selectedUser.name}</span>
            {selectedUser.department?.name ? ` · ${selectedUser.department.name}` : ""}.
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Filters</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Fiscal year</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={fyId}
              onChange={(e) => setFyId(e.target.value)}
            >
              {fys.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          {isElevated ? (
            <label className="text-sm">
              <span className="mb-1 block text-slate-700">Employee</span>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.department?.name ? ` · ${u.department.name}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </section>

      {isElevated && !isActView ? (
        <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-violet-950">Publish moderated performance (all users)</h2>
              <p className="mt-1 text-sm text-violet-900/90">
                Copies self-evaluated M1–M12 into moderated months for every eligible employee KPI line, then
                recalculates quarter totals, achievement %, and weighted scores. Use before reviewing the{" "}
                <Link href="/moderation" className="font-medium underline">
                  corporate moderated card
                </Link>
                .
              </p>
            </div>
            <button
              type="button"
              disabled={bulkAllWorking || !fyId}
              onClick={() => void runBulkSaveAllUsers()}
              className="shrink-0 rounded-md bg-violet-800 px-4 py-2 text-sm font-medium text-white hover:bg-violet-900 disabled:opacity-50"
            >
              {bulkAllWorking ? "Saving…" : "Save all users' moderated performance"}
            </button>
          </div>
          {bulkMessage ? <p className="mt-2 text-sm text-emerald-800">{bulkMessage}</p> : null}
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Performance view</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {PERFORMANCE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setPerformanceTab(tab.key)}
              className={
                performanceTab === tab.key
                  ? "rounded-md bg-amber-800 px-3 py-1.5 text-sm font-medium text-white"
                  : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              }
            >
              {tab.label}
              {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
            </button>
          ))}
        </div>
      </section>

      {showScorecardGrid && !loadingGrid && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Quadrant view</h2>
          <p className="mt-1 text-sm text-slate-600">
            Focus on one balanced-scorecard quadrant at a time.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuadrantViewTab("all")}
              className={
                quadrantViewTab === "all"
                  ? "rounded-md bg-amber-800 px-3 py-1.5 text-sm font-medium text-white"
                  : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              }
            >
              All quadrants
            </button>
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const parentCount = (groupedByPerspective.get(perspective) ?? []).filter(
                (r) => r.rowType === "parent"
              ).length;
              const isActive = quadrantViewTab === perspective;
              return (
                <button
                  key={perspective}
                  type="button"
                  onClick={() => setQuadrantViewTab(perspective)}
                  className={
                    isActive
                      ? `rounded-md border-2 px-3 py-1.5 text-sm font-medium ${style.border} ${style.header}`
                      : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                  }
                >
                  <span className={`inline-flex items-center gap-1.5 ${isActive ? style.pillText : ""}`}>
                    <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[perspective]}
                    <span className="text-xs opacity-80">({parentCount})</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loadingGrid && showScorecardGrid ? <p className="text-sm text-slate-600">Loading scorecard lines…</p> : null}

      {showScorecardGrid && !loadingGrid && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Quadrant totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            {isActView
              ? "CEO-adopted moderated weighted scores by quadrant. Self-evaluated totals are shown for comparison."
              : "Weighted scores per balanced-scorecard quadrant, rolled up from parent KPI lines, for every performance view at once. Self-evaluated and moderated totals are shown side by side."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Total weight:</span>
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const hasLines = (groupedByPerspective.get(perspective) ?? []).some(
                (r) => r.rowType === "parent"
              );
              return (
                <span key={perspective} className="inline-flex items-center gap-1.5">
                  <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}{" "}
                  <span className="tabular-nums font-medium">
                    {hasLines ? `${selfPerspectiveAggregates[perspective].weight.toFixed(1)}%` : "—"}
                  </span>
                </span>
              );
            })}
            <span className="font-semibold text-slate-900 tabular-nums">
              All: {selfGrandAggregate.weight.toFixed(1)}%
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {QUADRANT_TOTAL_CARDS.map((card) => (
              <div key={card.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-sm font-semibold text-slate-900">
                  {card.label}
                  {card.hint ? <span className="ml-1 text-xs font-normal text-slate-500">({card.hint})</span> : null}
                  <span className="ml-1 text-xs font-normal text-slate-500">weighted</span>
                </p>
                <div className={`mt-2 ${QUADRANT_TOTALS_GRID} border-b border-slate-200 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500`}>
                  <span>Quadrant</span>
                  <span className={QUADRANT_SCORE_CELL}>Self</span>
                  <span className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL} text-violet-800`}>
                    Moderated
                  </span>
                  <span className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL}`}>Delta</span>
                </div>
                <ul className="mt-1 space-y-1 text-xs">
                  {PERSPECTIVE_ORDER.map((perspective) => {
                    const style = PERSPECTIVE_STYLES[perspective];
                    const hasLines = (groupedByPerspective.get(perspective) ?? []).some(
                      (r) => r.rowType === "parent"
                    );
                    const selfValue = card.value(selfPerspectiveAggregates[perspective]);
                    const modValue = card.value(moderatedPerspectiveAggregates[perspective]);
                    const delta = modValue - selfValue;
                    return (
                      <li key={perspective} className={`${QUADRANT_TOTALS_GRID} items-center`}>
                        <span className={`inline-flex min-w-0 items-center gap-1.5 ${style.pillText}`}>
                          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${style.swatch}`} aria-hidden="true" />
                          {PERSP_LABEL[perspective]}
                        </span>
                        <span className={`${QUADRANT_SCORE_CELL} ${hasLines ? "text-slate-800" : "text-slate-300"}`}>
                          {hasLines ? fmt(selfValue) : "—"}
                        </span>
                        <span
                          className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL} ${hasLines ? "font-medium text-violet-900" : "text-slate-300"}`}
                        >
                          {hasLines ? fmt(modValue) : "—"}
                        </span>
                        <span
                          className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL} ${hasLines ? diffClass(delta) : "text-slate-300"}`}
                        >
                          {hasLines ? fmtDiff(delta) : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className={`mt-2 ${QUADRANT_TOTALS_GRID} items-center border-t border-slate-200 pt-1.5 text-xs font-semibold text-slate-900`}>
                  <span>All quadrants</span>
                  <span className={QUADRANT_SCORE_CELL}>{fmt(card.value(selfGrandAggregate))}</span>
                  <span className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL} text-violet-900`}>
                    {fmt(card.value(moderatedGrandAggregate))}
                  </span>
                  <span
                    className={`border-l border-slate-300 pl-2 ${QUADRANT_SCORE_CELL} ${diffClass(
                      card.value(moderatedGrandAggregate) - card.value(selfGrandAggregate)
                    )}`}
                  >
                    {fmtDiff(card.value(moderatedGrandAggregate) - card.value(selfGrandAggregate))}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {showScorecardGrid && !loadingGrid && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Self-evaluated quadrant totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            Total weighted score per quadrant from your self-evaluated entries — matches the{" "}
            <Link href="/staff" className="font-medium text-cyan-800 underline">
              Do workspace
            </Link>
            .
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {QUADRANT_TOTAL_CARDS.map((card) => (
              <div key={`self-${card.key}`} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-sm font-semibold text-slate-900">
                  {card.label}
                  {card.hint ? <span className="ml-1 text-xs font-normal text-slate-500">({card.hint})</span> : null}
                  <span className="ml-1 text-xs font-normal text-slate-500">weighted</span>
                </p>
                <ul className="mt-2 space-y-1 text-xs">
                  {PERSPECTIVE_ORDER.map((perspective) => {
                    const style = PERSPECTIVE_STYLES[perspective];
                    const hasLines = (groupedByPerspective.get(perspective) ?? []).some(
                      (r) => r.rowType === "parent"
                    );
                    return (
                      <li key={perspective} className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 ${style.pillText}`}>
                          <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                          {PERSP_LABEL[perspective]}
                        </span>
                        <span className={`tabular-nums ${hasLines ? "font-medium text-slate-800" : "text-slate-300"}`}>
                          {hasLines ? fmt(card.value(selfPerspectiveAggregates[perspective])) : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1.5 text-xs font-semibold text-slate-900">
                  <span>All quadrants</span>
                  <span className="tabular-nums">{fmt(card.value(selfGrandAggregate))}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {showScorecardGrid && !loadingGrid && grid
        ? visiblePerspectives.map((perspective) => {
            const allRows = groupedByPerspective.get(perspective) ?? [];
            const kpiGroups = groupScorecardRowsByParent(allRows);
            const parentCount = kpiGroups.length;
            const page = perspectivePages[perspective] ?? 0;
            const pagedGroups = paginateScorecardGroups(kpiGroups, page);
            const style = PERSPECTIVE_STYLES[perspective];
            const selfAggregate = selfPerspectiveAggregates[perspective];
            const modAggregate = moderatedPerspectiveAggregates[perspective];
            const selfWeighted = weightedForPerformanceTab(selfAggregate, performanceTab);
            const modWeighted = weightedForPerformanceTab(modAggregate, performanceTab);
            return (
              <section
                key={perspective}
                className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}
              >
                <header className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${style.header}`}>
                  <h2 className={`flex items-center gap-2 text-lg font-semibold ${style.pillText}`}>
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[perspective]}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`text-sm ${style.pillText}`}>
                      {parentCount} KPI line{parentCount === 1 ? "" : "s"}
                    </span>
                    {parentCount > 0 ? (
                      <ScorecardKpiPager
                        page={page}
                        totalItems={parentCount}
                        onPageChange={(nextPage) =>
                          setPerspectivePages((prev) => ({ ...prev, [perspective]: nextPage }))
                        }
                      />
                    ) : null}
                  </div>
                </header>
                <div className={`space-y-3 p-4 ${style.surface}`}>
                  {parentCount === 0 ? (
                    <p className={`text-sm ${style.pillText}`}>
                      {perspective === "LearningAndGrowth" ? (
                        <>
                          No Learning &amp; growth lines yet. Assign a corporate KPI in this quadrant with this
                          employee as responsible owner, then complete the individual card in Plan.
                        </>
                      ) : (
                        <>No KPI lines in this quadrant for the current selection.</>
                      )}
                    </p>
                  ) : (
                    pagedGroups.map((group) => (
                      <KpiParentGroupCard
                        key={group.parent.rowKey}
                        group={group}
                        performanceTab={performanceTab}
                        visibleMonths={visibleMonths}
                      />
                    ))
                  )}
                  {parentCount > 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Total weighted score · {activePerformanceTabLabel}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1">
                        <span className="text-slate-700">
                          Self:{" "}
                          <span className="font-semibold tabular-nums text-slate-900">{fmt(selfWeighted)}</span>
                        </span>
                        <span className="text-violet-800">
                          Moderated:{" "}
                          <span className="font-semibold tabular-nums">{fmt(modWeighted)}</span>
                        </span>
                        <span className={diffClass(modWeighted - selfWeighted)}>
                          Delta: {fmtDiff(modWeighted - selfWeighted)}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })
        : null}

      {showScorecardGrid && !loadingGrid && grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No individual scorecard lines for this selection.</p>
      ) : null}
    </div>
  );
}
