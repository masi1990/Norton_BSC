"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { apiJson } from "@/lib/api";
import {
  BSC_PERSPECTIVE_ACCENT,
  BSC_PERSPECTIVE_LABELS,
  BSC_PERSPECTIVE_ORDER,
  BSC_PERSPECTIVE_SHORT_LABELS,
  BSC_PERSPECTIVE_TARGET_WEIGHTS,
  type BscPerspective
} from "@/lib/bscPerspectives";
import { kriForPerformancePeriod, kriStatusClass } from "@/lib/kri";
import {
  groupScorecardRowsByParent,
  paginateScorecardGroups,
  type ScorecardFreezeTier,
  type ScorecardRowGroup
} from "@/lib/scorecardTableLayout";
import { scorecardIdentityCellProps } from "@/lib/scorecardIdentityCell";
import { useScorecardObjectivePin } from "@/lib/useScorecardObjectivePin";
import { useTableContainerWidth } from "@/lib/useTableContainerWidth";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import { ScorecardToolbar } from "@/components/ScorecardToolbar";
import {
  DEFAULT_LINE_FILTERS,
  filterScorecardRows,
  type ScorecardLineFilterState
} from "@/lib/scorecardLineFilters";
import {
  ROLLUP_PERIOD_TABS,
  type IndividualPerformancePeriod,
  visibleMonthsForPeriod as visibleMonthsForPerformancePeriod,
  isQuarterPeriod as isPerformanceQuarter,
  quadrantCardsForPhase,
  periodWeightedFromPerformance,
  type PerspectiveWeightedSlice
} from "@/lib/individualPerformanceMetrics";
import { ScorecardObjectivePinControl } from "@/components/ScorecardObjectivePinControl";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import { ScorecardAchievementPercent } from "@/components/ScorecardAchievementPercent";
import { ScorecardTargetOutput } from "@/components/ScorecardTargetOutput";
import { linePerformanceDisplay } from "@/lib/proRataPerformanceDisplay";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadRollupScorecardPdf, type PerformanceTab as PdfPerformanceTab } from "@/lib/scorecardPdfBuilder";

type Perspective = BscPerspective;
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";
type PerformanceTab = IndividualPerformancePeriod;

type ScorecardPerformance = {
  status?: string | null;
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
  performanceSignal?: "self" | "moderated";
  fiscalYearLabel?: string;
  departmentName?: string;
  strategicPeriodLabel?: string;
  defaultPerformanceTab?: PerformanceTab;
  anchorPrefix?: string;
};

const PERSPECTIVE_ORDER = BSC_PERSPECTIVE_ORDER;
const PERSP_LABEL = BSC_PERSPECTIVE_SHORT_LABELS;
const PERSPECTIVE_FULL_LABEL = BSC_PERSPECTIVE_LABELS;
const PERSPECTIVE_ACCENT = BSC_PERSPECTIVE_ACCENT;
const PERSPECTIVE_TARGET_WEIGHTS = BSC_PERSPECTIVE_TARGET_WEIGHTS;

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

const PERFORMANCE_TABS = ROLLUP_PERIOD_TABS;

const isQuarterTab = (tab: PerformanceTab): tab is QuarterKey => isPerformanceQuarter(tab);

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

type PerspectiveAggregate = PerspectiveWeightedSlice & { weight: number };

const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  halfYearWeighted: 0,
  cumulativeWeighted: 0
});

const buildPerspectiveAggregates = (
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
    const perf = row.performance;
    if (!perf) continue;
    bucket.q1Weighted += Number(perf.q1Weighted) || 0;
    bucket.q2Weighted += Number(perf.q2Weighted) || 0;
    bucket.q3Weighted += Number(perf.q3Weighted) || 0;
    bucket.q4Weighted += Number(perf.q4Weighted) || 0;
    bucket.halfYearWeighted += periodWeightedFromPerformance(perf, "halfYear", Number(row.weight) || 0, {
      measure: row.measure,
      annualTarget: row.targetOutput
    });
    bucket.cumulativeWeighted += Number(perf.cumulativeWeighted) || 0;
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
      total.halfYearWeighted += row.halfYearWeighted;
      total.cumulativeWeighted += row.cumulativeWeighted;
      return total;
    },
    emptyPerspectiveAggregate()
  );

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

function PerformanceMetricCells({
  row,
  performanceTab,
  visibleMonths
}: {
  row: ScorecardGridRow;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
}) {
  const perf = row.performance;
  const kri = perf
    ? kriForPerformancePeriod(perf, performanceTab, row.targetOutput, row.measure, {
        lineWeight: row.weight,
        suppressCumulativeKri: performanceTab === "cumulative"
      })
    : "ADDRESS";

  if (!perf) {
    return (
      <td
        colSpan={performanceTab === "cumulative" ? 7 : visibleMonths.length + 4}
        className="px-3 py-3 text-xs text-slate-400"
      >
        No roll-up data
      </td>
    );
  }

  const display =
    performanceTab === "cumulative"
      ? linePerformanceDisplay(perf, "cumulative", row.targetOutput, row.weight, row.measure)
      : linePerformanceDisplay(perf, performanceTab, row.targetOutput, row.weight, row.measure);
  const total = display?.total ?? 0;
  const weighted = display?.weighted ?? 0;
  const achieve = display?.achieve ?? 0;

  return (
    <>
      {performanceTab !== "cumulative" && visibleMonths.length > 0
        ? visibleMonths.map((key) => (
            <td key={key} className="whitespace-nowrap px-2 py-3 text-xs tabular-nums text-slate-700">
              {fmt(Number(perf[key]))}
            </td>
          ))
        : null}
      {performanceTab === "cumulative" ? (
        <>
          <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums text-slate-700">{fmt(perf.q1Weighted)}</td>
          <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums text-slate-700">{fmt(perf.q2Weighted)}</td>
          <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums text-slate-700">{fmt(perf.q3Weighted)}</td>
          <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums text-slate-700">{fmt(perf.q4Weighted)}</td>
        </>
      ) : (
        <td className="whitespace-nowrap px-2 py-3 text-xs font-medium tabular-nums text-slate-800">{fmt(Number(total))}</td>
      )}
      <td className="whitespace-nowrap px-2 py-3">
        <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(kri)}`}>
          {kri ?? "—"}
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums">
        <ScorecardAchievementPercent
          achievePercent={Number(achieve)}
          uncappedAchievePercent={display?.uncappedAchieve}
          compact
        />
      </td>
      <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums">
        <ScorecardWeightedScore
          weighted={Number(weighted)}
          achievePercent={Number(achieve)}
          weight={row.weight}
          className="font-medium"
          compact
        />
      </td>
    </>
  );
}

function corporatePerformanceColCount(performanceTab: PerformanceTab, visibleMonths: MonthKey[]) {
  if (performanceTab === "cumulative") return 7;
  return visibleMonths.length + 4;
}

function monthColumnCount(performanceTab: PerformanceTab, visibleMonths: MonthKey[]) {
  if (performanceTab === "cumulative") return 4;
  return visibleMonths.length;
}

function corporateTableMinWidth(performanceTab: PerformanceTab, visibleMonths: MonthKey[]) {
  const monthCols = monthColumnCount(performanceTab, visibleMonths);
  return 1180 + monthCols * 72;
}

const objectiveTextClamp = (tier: ScorecardFreezeTier) =>
  tier === "compact" || tier === "minimal" ? "line-clamp-3" : "";

function CorporateKpiPerspectiveSection({
  perspective,
  kpiGroups,
  performanceTab,
  visibleMonths,
  expandedRows,
  onToggleExpand,
  freezeTier,
  pinObjectives,
  onPinObjectivesChange
}: {
  perspective: Perspective;
  kpiGroups: ScorecardRowGroup<ScorecardGridRow>[];
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
  expandedRows: Record<string, boolean>;
  onToggleExpand: (rowKey: string) => void;
  freezeTier: ScorecardFreezeTier;
  pinObjectives: boolean;
  onPinObjectivesChange: (pinned: boolean) => void;
}) {
  const perfColSpan = corporatePerformanceColCount(performanceTab, visibleMonths) + 1;

  return (
    <article
      className={`overflow-hidden rounded-lg border border-slate-200 border-l-4 bg-white ${PERSPECTIVE_ACCENT[perspective]}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
        <div>
          <h3 className="font-semibold text-slate-900">{PERSPECTIVE_FULL_LABEL[perspective]}</h3>
          <p className="text-xs text-slate-500">
            Target weight share {PERSPECTIVE_TARGET_WEIGHTS[perspective]}% · auto-distributed across{" "}
            {kpiGroups.length} line{kpiGroups.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
            {kpiGroups.length} line{kpiGroups.length === 1 ? "" : "s"}
          </span>
          <ScorecardObjectivePinControl
            variant="button"
            pinned={pinObjectives}
            onPinnedChange={onPinObjectivesChange}
          />
        </div>
      </header>
      {kpiGroups.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">No KPI lines in this perspective for the selected fiscal year.</p>
      ) : (
        <div
          className="overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={`${PERSPECTIVE_FULL_LABEL[perspective]} performance table`}
        >
          <table
            className="w-full table-auto text-left text-sm"
            style={{ minWidth: corporateTableMinWidth(performanceTab, visibleMonths) }}
          >
            <colgroup>
              <col className="w-10" />
              <col className="w-14" />
              <col style={{ minWidth: "12rem" }} />
              <col style={{ minWidth: "14rem" }} />
              <col style={{ minWidth: "8rem" }} />
              <col className="w-14" />
              <col className="w-20" />
              <col className="w-20" />
              {performanceTab !== "cumulative" && visibleMonths.length > 0
                ? visibleMonths.map((key) => <col key={key} style={{ minWidth: "4.5rem" }} />)
                : null}
              {performanceTab === "cumulative" ? (
                <>
                  <col style={{ minWidth: "4.5rem" }} />
                  <col style={{ minWidth: "4.5rem" }} />
                  <col style={{ minWidth: "4.5rem" }} />
                  <col style={{ minWidth: "4.5rem" }} />
                </>
              ) : (
                <col style={{ minWidth: "4.5rem" }} />
              )}
              <col style={{ minWidth: "3.5rem" }} />
              <col style={{ minWidth: "4.5rem" }} />
              <col style={{ minWidth: "4.5rem" }} />
              <col style={{ minWidth: "6rem" }} />
            </colgroup>
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-2 py-2.5 text-left font-semibold">No.</th>
                <th scope="col" className="px-2 py-2.5 text-left font-semibold">SR</th>
                <th
                  scope="col"
                  {...scorecardIdentityCellProps(2, freezeTier, { isHeader: true, background: "bg-slate-50" })}
                >
                  Strategic objective
                </th>
                <th
                  scope="col"
                  {...scorecardIdentityCellProps(3, freezeTier, { isHeader: true, background: "bg-slate-50" })}
                >
                  Specific objective / indicator
                </th>
                <th className="px-2 py-2.5 text-left font-semibold">Department</th>
                <th className="px-2 py-2.5 text-left font-semibold">Wt.</th>
                <th className="px-2 py-2.5 text-left font-semibold">Measure</th>
                <th className="px-2 py-2.5 text-left font-semibold">Target</th>
                {performanceTab !== "cumulative" && visibleMonths.length > 0
                  ? visibleMonths.map((key) => (
                      <th key={key} className="whitespace-nowrap px-2 py-2.5 text-left font-semibold">
                        M{MONTH_KEYS.indexOf(key) + 1}
                      </th>
                    ))
                  : null}
                {performanceTab === "cumulative" ? (
                  <>
                    <th className="px-3 py-2.5 text-left font-semibold">Q1 Wtd</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Q2 Wtd</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Q3 Wtd</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Q4 Wtd</th>
                  </>
                ) : (
                  <th className="px-3 py-2.5 text-left font-semibold">Total</th>
                )}
                <th className="px-3 py-2.5 text-left font-semibold">KRI</th>
                <th className="px-3 py-2.5 text-left font-semibold">Achieve</th>
                <th className="px-3 py-2.5 text-left font-semibold">Weighted</th>
                <th className="px-3 py-2.5 text-left font-semibold">Initiatives</th>
              </tr>
            </thead>
            <tbody>
              {kpiGroups.map((group) => {
                const { parent, children } = group;
                const expanded = !!expandedRows[parent.rowKey];
                const childCount = children.length;
                return (
                  <Fragment key={parent.rowKey}>
                    <tr className="border-b border-slate-100 align-top hover:bg-slate-50/60">
                      <td className="px-3 py-3 font-semibold tabular-nums text-slate-900">{parent.no}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">{parent.srNo || "—"}</td>
                      <td {...scorecardIdentityCellProps(2, freezeTier, { background: "bg-white" })}>
                        <span className={`block break-words text-slate-800 ${objectiveTextClamp(freezeTier)}`}>
                          {parent.strategicObjective || "—"}
                        </span>
                      </td>
                      <td {...scorecardIdentityCellProps(3, freezeTier, { background: "bg-white" })}>
                        <span className={`block break-words text-slate-800 ${objectiveTextClamp(freezeTier)}`}>
                          {parent.specificObjective || parent.kpiTitle}
                        </span>
                      </td>
                      <td className="break-words px-3 py-3 text-slate-700">{parent.department}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-800">{parent.weight.toFixed(1)}</td>
                      <td className="px-3 py-3 text-slate-700">{parent.measure}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-800">{parent.targetOutput}</td>
                      <PerformanceMetricCells
                        row={parent}
                        performanceTab={performanceTab}
                        visibleMonths={visibleMonths}
                      />
                      <td className="px-3 py-3">
                        {childCount > 0 ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900"
                            onClick={() => onToggleExpand(parent.rowKey)}
                          >
                            {expanded ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="underline">
                              {childCount} {expanded ? "hide" : "show"}
                            </span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                    {expanded && childCount > 0 ? (
                      <tr className="border-b border-slate-100 bg-slate-50/50">
                        <td className="px-3 py-3" colSpan={8 + perfColSpan}>
                          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                            <table className="w-full min-w-[960px] table-fixed text-left text-xs">
                              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                                <tr>
                                  <th className="px-3 py-2 font-semibold">Initiative</th>
                                  <th className="px-3 py-2 font-semibold">Target</th>
                                  <th className="px-3 py-2 font-semibold">Department</th>
                                  <th className="px-3 py-2 font-semibold">Wt.</th>
                                  {performanceTab !== "cumulative" && visibleMonths.length > 0
                                    ? visibleMonths.map((key) => (
                                        <th key={key} className="px-3 py-2 font-semibold">
                                          M{MONTH_KEYS.indexOf(key) + 1}
                                        </th>
                                      ))
                                    : null}
                                  {performanceTab === "cumulative" ? (
                                    <>
                                      <th className="px-3 py-2 font-semibold">Q1 Wtd</th>
                                      <th className="px-3 py-2 font-semibold">Q2 Wtd</th>
                                      <th className="px-3 py-2 font-semibold">Q3 Wtd</th>
                                      <th className="px-3 py-2 font-semibold">Q4 Wtd</th>
                                    </>
                                  ) : (
                                    <th className="px-3 py-2 font-semibold">Total</th>
                                  )}
                                  <th className="px-3 py-2 font-semibold">KRI</th>
                                  <th className="px-3 py-2 font-semibold">Achieve</th>
                                  <th className="px-3 py-2 font-semibold">Weighted</th>
                                </tr>
                              </thead>
                              <tbody>
                                {children.map((child) => (
                                  <tr key={child.rowKey} className="border-b border-slate-100">
                                    <td className="px-3 py-2 text-slate-800">
                                      <div>{child.initiativeTitle ?? child.kpiTitle}</div>
                                      <RollupBadge performance={child.performance} />
                                    </td>
                                    <td className="px-3 py-2 tabular-nums text-slate-700">{child.targetOutput}</td>
                                    <td className="px-3 py-2 text-slate-700">{child.department}</td>
                                    <td className="px-3 py-2 tabular-nums text-slate-700">{child.weight.toFixed(1)}</td>
                                    <PerformanceMetricCells
                                      row={child}
                                      performanceTab={performanceTab}
                                      visibleMonths={visibleMonths}
                                    />
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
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
  const display =
    perf && performanceTab !== "all"
      ? linePerformanceDisplay(perf, performanceTab, row.targetOutput, row.weight, row.measure)
      : null;
  const total = display?.total ?? perf?.cumulativeTotal ?? 0;
  const achieve = display?.achieve ?? perf?.cumulativeAchieve ?? 0;
  const weighted = display?.weighted ?? perf?.cumulativeWeighted ?? 0;
  const kri = perf
    ? kriForPerformancePeriod(perf, performanceTab, row.targetOutput, row.measure, {
        lineWeight: row.weight,
        suppressCumulativeKri: performanceTab === "cumulative"
      })
    : "ADDRESS";

  return (
    <tr className={nested ? "bg-white/70" : "bg-white"}>
      <td className={`p-2 ${nested ? "pl-8" : ""}`}>
        <div className="font-medium text-slate-900">{lineTitle(row)}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <span>{row.department}</span>
          <RollupBadge performance={perf} />
        </div>
      </td>
      <td className="p-2 tabular-nums text-slate-700">
        <ScorecardTargetOutput annualTarget={row.targetOutput} period={performanceTab === "all" ? null : performanceTab} compact />
      </td>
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
              {kri ?? "—"}
            </span>
          </td>
          <td className="p-2 tabular-nums">
            <ScorecardAchievementPercent
              achievePercent={Number(achieve)}
              uncappedAchievePercent={display?.uncappedAchieve}
              compact
            />
          </td>
          <td className="p-2 tabular-nums">
            <ScorecardWeightedScore
              weighted={Number(weighted)}
              achievePercent={Number(achieve)}
              weight={row.weight}
              className="font-medium"
              compact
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
  performanceSignal,
  fiscalYearLabel,
  departmentName,
  strategicPeriodLabel,
  defaultPerformanceTab = "halfYear",
  anchorPrefix = "rollup"
}: ScorecardPerformanceGridProps) {
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>(defaultPerformanceTab);
  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [lineFilters, setLineFilters] = useState<ScorecardLineFilterState>(DEFAULT_LINE_FILTERS);
  const loadSeqRef = useRef(0);
  const { containerWidth, attachTableContainerRef } = useTableContainerWidth();
  const { pinObjectives, setPinObjectives, freezeTier, freezeTierMessage } = useScorecardObjectivePin({
    containerWidth,
    wideMonthView: performanceTab === "halfYear"
  });

  const loadGrid = useCallback(async () => {
    if (!fiscalYearId) return;
    if (level === "department" && !departmentId) return;
    const loadSeq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ level, fiscalYearId });
      if (level === "department" && departmentId) {
        params.set("departmentId", departmentId);
      }
      if (performanceSignal) {
        params.set("performanceSignal", performanceSignal);
      }
      const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
      if (loadSeq !== loadSeqRef.current) return;
      setGrid(data);
    } catch (e) {
      if (loadSeq !== loadSeqRef.current) return;
      setError(e instanceof Error ? e.message : "Failed to load performance roll-up");
      setGrid(null);
    } finally {
      if (loadSeq === loadSeqRef.current) setLoading(false);
    }
  }, [departmentId, fiscalYearId, level, performanceSignal]);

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
    setExpandedRows({});
  }, [fiscalYearId, departmentId, level, defaultPerformanceTab, performanceSignal]);

  useEffect(() => {
    setPerformanceTab(defaultPerformanceTab);
  }, [defaultPerformanceTab, fiscalYearId]);

  useEffect(() => {
    setLineFilters(DEFAULT_LINE_FILTERS);
  }, [fiscalYearId, departmentId, level, performanceSignal]);

  const visibleMonths: MonthKey[] = useMemo(
    () => visibleMonthsForPerformancePeriod(performanceTab) as MonthKey[],
    [performanceTab]
  );

  const filteredRows = useMemo(
    () => filterScorecardRows(grid?.rows ?? [], lineFilters),
    [grid?.rows, lineFilters]
  );

  const groupedByPerspective = useMemo(() => {
    const map = new Map<Perspective, ScorecardGridRow[]>();
    for (const p of PERSPECTIVE_ORDER) map.set(p, []);
    for (const row of filteredRows) {
      const list = map.get(row.perspective) ?? [];
      list.push(row);
      map.set(row.perspective, list);
    }
    return map;
  }, [filteredRows]);

  const perspectiveAggregates = useMemo(
    () => buildPerspectiveAggregates(grid?.rows ?? []),
    [grid?.rows]
  );

  const grandAggregate = useMemo(
    () => sumGrandAggregate(perspectiveAggregates),
    [perspectiveAggregates]
  );

  const quadrantTotalCards = useMemo(() => quadrantCardsForPhase("do"), []);

  const activeTabLabel = PERFORMANCE_TABS.find((tab) => tab.key === performanceTab)?.label ?? performanceTab;
  const signalLabel = performanceSignal === "self" ? "self-assessment" : "moderated";
  const levelTitle =
    level === "corporate"
      ? `Corporate ${signalLabel} performance roll-up`
      : `Department ${signalLabel} performance roll-up`;

  const handleExportPdf = useCallback(() => {
    if (!grid || grid.rows.length === 0) return;
    const scopeLabel = level === "corporate" ? "Corporate" : (departmentName ?? "Department");
    downloadRollupScorecardPdf({
      fileName: `${scopeLabel.replace(/\s+/g, "-")}-performance-FY${fiscalYearLabel?.replace(/\D/g, "") ?? fiscalYearId}`,
      metadata: {
        title: levelTitle,
        subtitle:
          grid.performanceSignal === "self"
            ? "Raw self-assessment roll-up"
            : grid.performanceSignal === "moderated"
              ? "Official moderated roll-up"
              : undefined,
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
      <ScorecardToolbar
        filters={lineFilters}
        onChange={setLineFilters}
        onSearch={() => {
          const el = document.getElementById(`${anchorPrefix}-scorecard-lines`);
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        resultCount={filteredRows.length}
        totalCount={grid?.rows.length ?? 0}
        showStatusFilter={false}
      />

      <section id={`${anchorPrefix}-performance-period`} className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" tabIndex={-1}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Performance period</h2>
          {grid && grid.rows.length > 0 ? (
            <ScorecardPdfExportButton onExport={handleExportPdf} documentTitle={`Export ${levelTitle} PDF`} />
          ) : null}
        </div>
        <div className="mt-3">
          <IndividualPerformancePeriodTabs
            tabs={PERFORMANCE_TABS}
            active={performanceTab}
            onChange={setPerformanceTab}
            accent="cyan"
            idPrefix={`${anchorPrefix}-${level}-period`}
          />
        </div>
      </section>

      <ScorecardObjectivePinControl
        pinned={pinObjectives}
        onPinnedChange={setPinObjectives}
        freezeTierMessage={freezeTierMessage}
      />

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loading ? <p className="text-sm text-slate-600">Loading performance roll-up…</p> : null}

      {grid && grid.rows.length > 0 ? (
        <section
          id={`${anchorPrefix}-quadrant-totals`}
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <h2 className="text-lg font-semibold text-slate-900">Quadrant totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            Weighted scores per balanced-scorecard quadrant, rolled up from parent KPI lines for the selected data
            source.
            {grid.performanceSignal === "self" ? " (Self-evaluated preview.)" : ""}
            {grid.performanceSignal === "moderated" || !grid.performanceSignal
              ? " Official roll-up uses moderated actuals where available."
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Total weight:</span>
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const hasLines = (groupedByPerspective.get(perspective) ?? []).some((r) => r.rowType === "parent");
              return (
                <span key={perspective} className="inline-flex items-center gap-1.5">
                  <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}{" "}
                  <span className="tabular-nums font-medium">
                    {hasLines ? `${perspectiveAggregates[perspective].weight.toFixed(1)}%` : "—"}
                  </span>
                </span>
              );
            })}
            <span className="font-semibold text-slate-900 tabular-nums">
              All: {grandAggregate.weight.toFixed(1)}%
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quadrantTotalCards.map((card) => (
              <div key={card.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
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
                        <span className={`tabular-nums ${hasLines ? "text-slate-800" : "text-slate-300"}`}>
                          {hasLines ? fmt(card.value(perspectiveAggregates[perspective])) : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1.5 text-xs font-semibold text-slate-900">
                  <span>All quadrants</span>
                  <span className="tabular-nums">{fmt(card.value(grandAggregate))}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {grid
        ? level === "corporate" ? (
            <section
              id={`${anchorPrefix}-scorecard-lines`}
              className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
              tabIndex={-1}
            >
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                <h2 className="text-lg font-semibold text-slate-900">KPI lines by perspective</h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  All corporate KPI lines with {grid.performanceSignal === "self" ? "raw self-assessment" : "moderated"} performance roll-up. Weights are auto-distributed within each
                  perspective (Financial 15%, Customer 15%, Internal Business 60%, Learning 10%).
                </p>
              </div>
              <div ref={attachTableContainerRef} className="space-y-4 p-5">
                {PERSPECTIVE_ORDER.map((perspective) => {
                  const allRows = groupedByPerspective.get(perspective) ?? [];
                  const kpiGroups = groupScorecardRowsByParent(allRows);
                  return (
                    <CorporateKpiPerspectiveSection
                      key={perspective}
                      perspective={perspective}
                      kpiGroups={kpiGroups}
                      performanceTab={performanceTab}
                      visibleMonths={visibleMonths}
                      expandedRows={expandedRows}
                      onToggleExpand={(rowKey) =>
                        setExpandedRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))
                      }
                      freezeTier={freezeTier}
                      pinObjectives={pinObjectives}
                      onPinObjectivesChange={setPinObjectives}
                    />
                  );
                })}
              </div>
            </section>
          ) : (
            <div id={`${anchorPrefix}-scorecard-lines`} className="scroll-mt-24 space-y-4" tabIndex={-1}>
            {PERSPECTIVE_ORDER.map((perspective) => {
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
          })}
            </div>
          )
        : null}

      {grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No KPI lines with performance data for this selection.</p>
      ) : null}
    </div>
  );
}
