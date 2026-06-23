"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { achievementPercentClass, deriveAchievementStatus, kriStatusClass } from "@/lib/kri";
import {
  groupScorecardRowsByParent,
  paginateScorecardGroups
} from "@/lib/scorecardTableLayout";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadRollupScorecardPdf, type PerformanceTab as PdfPerformanceTab } from "@/lib/scorecardPdfBuilder";

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";
type PerformanceTab = QuarterKey | "cumulative";

type ScorecardPerformance = {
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
  pendingProcessOwner?: boolean;
  rollupSource?: string;
};

type ScorecardGridRow = {
  rowKey: string;
  rowType: "parent" | "child";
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
};

type ScorecardGridResponse = {
  level: "corporate" | "department";
  fiscalYearId: string;
  performanceSignal?: "self" | "moderated";
  rows: ScorecardGridRow[];
};

export type ScorecardPerformanceGridLevel = "corporate" | "department";

export type ScorecardPerformanceGridProps = {
  level: ScorecardPerformanceGridLevel;
  fiscalYearId: string;
  departmentId?: string;
  fiscalYearLabel?: string;
  departmentName?: string;
  strategicPeriodLabel?: string;
};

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

function lineTitle(row: ScorecardGridRow) {
  return row.initiativeTitle ? `${row.kpiTitle} — ${row.initiativeTitle}` : row.kpiTitle;
}

function RollupBadge({ performance }: { performance: ScorecardPerformance | null }) {
  if (!performance) return null;
  if (performance.pendingProcessOwner) {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
        Pending process owner
      </span>
    );
  }
  if (performance.rollupSource === "canonical") {
    return (
      <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-medium text-cyan-900">
        Financial SSOT
      </span>
    );
  }
  return null;
}

function PerformanceMetricsRow({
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
  const perf = row.performance;
  const quarter = isQuarterTab(performanceTab) ? performanceTab : null;
  const total = quarter
    ? perf?.[`${quarter.toLowerCase()}Total` as "q1Total"] ?? 0
    : perf?.cumulativeTotal ?? 0;
  const achieve = quarter
    ? perf?.[`${quarter.toLowerCase()}Achieve` as "q1Achieve"] ?? 0
    : perf?.cumulativeAchieve ?? 0;
  const weighted = quarter
    ? perf?.[`${quarter.toLowerCase()}Weighted` as "q1Weighted"] ?? 0
    : perf?.cumulativeWeighted ?? 0;
  const kri = deriveAchievementStatus(Number(achieve));

  return (
    <tr className={nested ? "bg-white/70" : "bg-white"}>
      <td className={`p-2 ${nested ? "pl-8" : ""}`}>
        <div className="font-medium text-slate-900">{lineTitle(row)}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <span>{row.department}</span>
          <RollupBadge performance={perf} />
        </div>
      </td>
      <td className="p-2 tabular-nums text-slate-700">{row.targetOutput}</td>
      <td className="p-2 tabular-nums text-slate-700">{row.weight.toFixed(1)}%</td>
      {!perf ? (
        <td colSpan={performanceTab === "cumulative" ? 7 : visibleMonths.length + 4} className="p-2 text-xs text-slate-400">
          No roll-up data
        </td>
      ) : (
        <>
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
          <td className="p-2">
            <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(kri)}`}>
              {kri}
            </span>
          </td>
          <td className="p-2 tabular-nums">
            <span className={achievementPercentClass(Number(achieve))}>{fmt(Number(achieve))}%</span>
          </td>
          <td className="p-2 tabular-nums">
            <ScorecardWeightedScore
              weighted={Number(weighted)}
              achievePercent={Number(achieve)}
              weight={row.weight}
              className="font-medium"
            />
          </td>
        </>
      )}
    </tr>
  );
}

function KpiGroupTable({
  parent,
  childRows,
  performanceTab,
  visibleMonths
}: {
  parent: ScorecardGridRow;
  childRows: ScorecardGridRow[];
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
}) {
  const [open, setOpen] = useState(childRows.length === 0);

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="p-2 font-medium">
              {childRows.length > 0 ? (
                <button
                  type="button"
                  className="text-left font-medium text-slate-700 hover:text-slate-900"
                  onClick={() => setOpen((value) => !value)}
                >
                  {open ? "▾" : "▸"} KPI line
                </button>
              ) : (
                "KPI line"
              )}
            </th>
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
                <th className="p-2 font-medium">Q1 Wtd</th>
                <th className="p-2 font-medium">Q2 Wtd</th>
                <th className="p-2 font-medium">Q3 Wtd</th>
                <th className="p-2 font-medium">Q4 Wtd</th>
              </>
            ) : (
              <th className="p-2 font-medium">Total</th>
            )}
            <th className="p-2 font-medium">KRI</th>
            <th className="p-2 font-medium">Achieve</th>
            <th className="p-2 font-medium">Weighted</th>
          </tr>
        </thead>
        <tbody>
          <PerformanceMetricsRow row={parent} performanceTab={performanceTab} visibleMonths={visibleMonths} />
          {open
            ? childRows.map((child) => (
                <PerformanceMetricsRow
                  key={child.rowKey}
                  row={child}
                  performanceTab={performanceTab}
                  visibleMonths={visibleMonths}
                  nested
                />
              ))
            : null}
        </tbody>
      </table>
    </div>
  );
}

export function ScorecardPerformanceGrid({
  level,
  fiscalYearId,
  departmentId,
  fiscalYearLabel,
  departmentName,
  strategicPeriodLabel
}: ScorecardPerformanceGridProps) {
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>("Q1");
  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });

  const loadGrid = useCallback(async () => {
    if (!fiscalYearId) return;
    if (level === "department" && !departmentId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ level, fiscalYearId });
      if (level === "department" && departmentId) {
        params.set("departmentId", departmentId);
      }
      const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
      setGrid(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load performance roll-up");
      setGrid(null);
    } finally {
      setLoading(false);
    }
  }, [departmentId, fiscalYearId, level]);

  useEffect(() => {
    void Promise.resolve().then(() => loadGrid());
  }, [loadGrid]);

  useEffect(() => {
    setPerspectivePages({
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    });
  }, [fiscalYearId, departmentId, level]);

  const visibleMonths: MonthKey[] = useMemo(() => {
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

  const perspectiveWeightedTotals = useMemo(() => {
    const totals: Record<Perspective, number> = {
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    };
    const quarter = isQuarterTab(performanceTab) ? performanceTab : null;
    for (const row of grid?.rows ?? []) {
      if (row.rowType !== "parent" || !row.performance) continue;
      const weighted = quarter
        ? row.performance[`${quarter.toLowerCase()}Weighted` as "q1Weighted"]
        : row.performance.cumulativeWeighted;
      totals[row.perspective] += Number(weighted) || 0;
    }
    return totals;
  }, [grid?.rows, performanceTab]);

  const activeTabLabel = PERFORMANCE_TABS.find((tab) => tab.key === performanceTab)?.label ?? performanceTab;
  const levelTitle = level === "corporate" ? "Corporate performance roll-up" : "Department performance roll-up";

  const handleExportPdf = useCallback(() => {
    if (!grid || grid.rows.length === 0) return;
    const scopeLabel = level === "corporate" ? "Corporate" : (departmentName ?? "Department");
    downloadRollupScorecardPdf({
      fileName: `${scopeLabel.replace(/\s+/g, "-")}-performance-FY${fiscalYearLabel?.replace(/\D/g, "") ?? fiscalYearId}`,
      metadata: {
        title: levelTitle,
        subtitle: grid.performanceSignal === "moderated" ? "Official moderated roll-up" : undefined,
        quarter: activeTabLabel,
        userName: scopeLabel,
        department: level === "department" ? (departmentName ?? "—") : "Organisation",
        strategicPeriod: strategicPeriodLabel ?? "—",
        fiscalYear: fiscalYearLabel ?? "—"
      },
      groupedByPerspective,
      performanceTab: performanceTab as PdfPerformanceTab
    });
  }, [
    activeTabLabel,
    departmentName,
    fiscalYearId,
    fiscalYearLabel,
    grid,
    groupedByPerspective,
    level,
    levelTitle,
    performanceTab,
    strategicPeriodLabel
  ]);

  if (level === "department" && !departmentId) {
    return <p className="text-sm text-slate-600">Select a department to view performance roll-up.</p>;
  }

  if (!fiscalYearId) {
    return <p className="text-sm text-slate-600">Select a fiscal year to view performance roll-up.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
        {PERFORMANCE_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setPerformanceTab(tab.key)}
            className={
              performanceTab === tab.key
                ? "rounded-md bg-cyan-800 px-3 py-1.5 text-sm font-medium text-white"
                : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            }
          >
            {tab.label}
            {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
          </button>
        ))}
        </div>
        {grid && grid.rows.length > 0 ? (
          <ScorecardPdfExportButton onExport={handleExportPdf} documentTitle={`Export ${levelTitle} PDF`} />
        ) : null}
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loading ? <p className="text-sm text-slate-600">Loading performance roll-up…</p> : null}

      {!loading && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Quadrant weighted totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            Official roll-up using moderated actuals
            {grid.performanceSignal === "self" ? " (self-evaluated preview)" : ""}
            {grid.performanceSignal === "moderated" || !grid.performanceSignal
              ? " — falls back to self values until lines are moderated."
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              return (
                <span key={perspective} className={`inline-flex items-center gap-1.5 ${style.pillText}`}>
                  <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}:{" "}
                  <span className="font-semibold tabular-nums">{fmt(perspectiveWeightedTotals[perspective])}</span>
                </span>
              );
            })}
          </div>
        </section>
      ) : null}

      {!loading && grid
        ? PERSPECTIVE_ORDER.map((perspective) => {
            const allRows = groupedByPerspective.get(perspective) ?? [];
            const kpiGroups = groupScorecardRowsByParent(allRows);
            const page = perspectivePages[perspective] ?? 0;
            const pagedGroups = paginateScorecardGroups(kpiGroups, page);
            const style = PERSPECTIVE_STYLES[perspective];
            return (
              <section
                key={perspective}
                className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}
              >
                <header className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${style.header}`}>
                  <h3 className={`flex items-center gap-2 text-lg font-semibold ${style.pillText}`}>
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[perspective]}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`text-sm ${style.pillText}`}>
                      {kpiGroups.length} KPI line{kpiGroups.length === 1 ? "" : "s"}
                    </span>
                    {kpiGroups.length > 0 ? (
                      <ScorecardKpiPager
                        page={page}
                        totalItems={kpiGroups.length}
                        onPageChange={(nextPage) =>
                          setPerspectivePages((prev) => ({ ...prev, [perspective]: nextPage }))
                        }
                      />
                    ) : null}
                  </div>
                </header>
                <div className={`space-y-3 p-4 ${style.surface}`}>
                  {kpiGroups.length === 0 ? (
                    <p className={`text-sm ${style.pillText}`}>No KPI lines in this quadrant.</p>
                  ) : (
                    pagedGroups.map((group) => (
                      <KpiGroupTable
                        key={group.parent.rowKey}
                        parent={group.parent}
                        childRows={group.children}
                        performanceTab={performanceTab}
                        visibleMonths={visibleMonths}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })
        : null}

      {!loading && grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No KPI lines with performance data for this selection.</p>
      ) : null}
    </div>
  );
}
