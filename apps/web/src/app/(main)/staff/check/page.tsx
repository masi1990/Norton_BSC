"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { StatusBadge } from "@/components/StatusBadge";

type Me = { id: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };
type UserOption = {
  id: string;
  name: string;
  department?: { id: string; name: string } | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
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
  no: number;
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

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

const fmtDiff = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
};

const diffClass = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "text-slate-400";
  if (value > 0) return "text-emerald-700";
  return "text-rose-700";
};

type PerspectiveAggregate = {
  weight: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeWeighted: number;
};

const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  cumulativeWeighted: 0
});

const addPerformanceToAggregate = (
  bucket: PerspectiveAggregate,
  perf: ScorecardPerformance | null | undefined
) => {
  if (!perf) return;
  bucket.q1Weighted += Number(perf.q1Weighted) || 0;
  bucket.q2Weighted += Number(perf.q2Weighted) || 0;
  bucket.q3Weighted += Number(perf.q3Weighted) || 0;
  bucket.q4Weighted += Number(perf.q4Weighted) || 0;
  bucket.cumulativeWeighted += Number(perf.cumulativeWeighted) || 0;
};

const buildModeratedPerspectiveAggregates = (
  rows: ScorecardGridRow[]
): Record<Perspective, PerspectiveAggregate> => {
  const agg: Record<Perspective, PerspectiveAggregate> = {
    Financial: emptyPerspectiveAggregate(),
    Customer: emptyPerspectiveAggregate(),
    InternalProcess: emptyPerspectiveAggregate(),
    LearningAndGrowth: emptyPerspectiveAggregate()
  };
  for (const row of rows) {
    if (row.rowType !== "parent") continue;
    const bucket = agg[row.perspective];
    bucket.weight += Number(row.weight) || 0;
    addPerformanceToAggregate(bucket, row.performance);
  }
  return agg;
};

const buildSelfPerspectiveAggregates = (
  rows: ScorecardGridRow[]
): Record<Perspective, PerspectiveAggregate> => {
  const agg: Record<Perspective, PerspectiveAggregate> = {
    Financial: emptyPerspectiveAggregate(),
    Customer: emptyPerspectiveAggregate(),
    InternalProcess: emptyPerspectiveAggregate(),
    LearningAndGrowth: emptyPerspectiveAggregate()
  };
  for (const row of rows) {
    if (row.rowType === "parent") {
      agg[row.perspective].weight += Number(row.weight) || 0;
      continue;
    }
    addPerformanceToAggregate(agg[row.perspective], row.selfPerformance);
  }
  return agg;
};

const sumGrandAggregate = (
  perspectiveAggregates: Record<Perspective, PerspectiveAggregate>
): PerspectiveAggregate =>
  PERSPECTIVE_ORDER.reduce<PerspectiveAggregate>(
    (total, perspective) => {
      const row = perspectiveAggregates[perspective];
      total.weight += row.weight;
      total.q1Weighted += row.q1Weighted;
      total.q2Weighted += row.q2Weighted;
      total.q3Weighted += row.q3Weighted;
      total.q4Weighted += row.q4Weighted;
      total.cumulativeWeighted += row.cumulativeWeighted;
      return total;
    },
    emptyPerspectiveAggregate()
  );

const QUADRANT_TOTAL_CARDS: Array<{
  key: string;
  label: string;
  hint?: string;
  value: (aggregate: PerspectiveAggregate) => number;
}> = [
  { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
  { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
  { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
  { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
  {
    key: "all",
    label: "All months",
    hint: "M1–12",
    value: (a) => a.cumulativeWeighted
  },
  { key: "cumulative", label: "Cumulative", value: (a) => a.cumulativeWeighted }
];

/** Fixed width for Self / Moderated / Delta so columns align across all cards. */
const QUADRANT_TOTALS_GRID = "grid grid-cols-[1fr_4rem_4rem_4rem] gap-x-2";
const QUADRANT_SCORE_CELL = "w-16 shrink-0 text-right tabular-nums";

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
      <td className="p-2 tabular-nums font-medium">{fmt(Number(weighted))}</td>
    </tr>
  );
}

function KpiLineCard({
  row,
  performanceTab,
  visibleMonths
}: {
  row: ScorecardGridRow;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
}) {
  const selfPerf = row.selfPerformance;
  const modPerf = row.performance;
  const hasModerated =
    modPerf &&
    (["Moderated", "Approved", "Locked"].includes(modPerf.status ?? "") ||
      MONTH_KEYS.some((key) => Number(modPerf[key]) !== 0));

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-100 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">KPI {row.no}</p>
            <h3 className="font-semibold text-slate-900">{row.initiativeTitle ?? row.kpiTitle}</h3>
            <p className="mt-1 text-xs text-slate-500">
              {row.department} · {row.measure}
            </p>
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

export default function StaffCheckPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>("Q1");
  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loadingGrid, setLoadingGrid] = useState(false);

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
      setSelectedUserId(user.id);
      setFyId((prev) => {
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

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
    void Promise.resolve().then(() => loadGrid());
  }, [fyId, me, loadGrid]);

  const visibleMonths: MonthKey[] = useMemo(() => {
    if (performanceTab === "all") return [...MONTH_KEYS];
    if (isQuarterTab(performanceTab)) return QUARTER_MONTHS[performanceTab];
    return [];
  }, [performanceTab]);

  const groupedByPerspective = useMemo(() => {
    const map = new Map<Perspective, ScorecardGridRow[]>();
    for (const p of PERSPECTIVE_ORDER) map.set(p, []);
    for (const row of grid?.rows ?? []) {
      if (row.rowType !== "child") continue;
      const list = map.get(row.perspective) ?? [];
      list.push(row);
      map.set(row.perspective, list);
    }
    return map;
  }, [grid?.rows]);

  const groupedAllByPerspective = useMemo(() => {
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
    () => buildModeratedPerspectiveAggregates(grid?.rows ?? []),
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
      <section className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">PDCA · Check</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Individual moderated scorecard</h1>
        <p className="mt-2 text-sm text-slate-600">
          Read-only comparison of your self-evaluated monthly performance and the moderated results after
          calibration. To edit self-evaluated months, use the{" "}
          <Link href="/staff" className="font-medium text-cyan-800 underline">
            Individual workspace (Do)
          </Link>
          .
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" aria-label="Scorecard view">
          <span className="rounded-md bg-amber-800 px-3 py-2 text-sm font-medium text-white">
            Individual moderated scorecard
          </span>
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

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loadingGrid ? <p className="text-sm text-slate-600">Loading scorecard lines…</p> : null}

      {!loadingGrid && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Quadrant totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            Weighted scores per balanced-scorecard quadrant, rolled up from parent KPI lines, for every performance
            view at once. Self-evaluated and moderated totals are shown side by side.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Total weight:</span>
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const hasLines = (groupedAllByPerspective.get(perspective) ?? []).some(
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
                    const hasLines = (groupedAllByPerspective.get(perspective) ?? []).some(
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

      {!loadingGrid && grid
        ? PERSPECTIVE_ORDER.map((perspective) => {
            const rows = groupedByPerspective.get(perspective) ?? [];
            if (rows.length === 0) return null;
            const style = PERSPECTIVE_STYLES[perspective];
            return (
              <section
                key={perspective}
                className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}
              >
                <header className={`flex items-center justify-between px-4 py-3 ${style.header}`}>
                  <h2 className={`flex items-center gap-2 text-lg font-semibold ${style.pillText}`}>
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[perspective]}
                  </h2>
                  <span className={`text-sm ${style.pillText}`}>
                    {rows.length} KPI line{rows.length === 1 ? "" : "s"}
                  </span>
                </header>
                <div className={`space-y-3 p-4 ${style.surface}`}>
                  {rows.map((row) => (
                    <KpiLineCard
                      key={row.rowKey}
                      row={row}
                      performanceTab={performanceTab}
                      visibleMonths={visibleMonths}
                    />
                  ))}
                </div>
              </section>
            );
          })
        : null}

      {!loadingGrid && grid && (grid.rows.filter((r) => r.rowType === "child").length === 0) ? (
        <p className="text-sm text-slate-600">No individual scorecard lines for this selection.</p>
      ) : null}
    </div>
  );
}
