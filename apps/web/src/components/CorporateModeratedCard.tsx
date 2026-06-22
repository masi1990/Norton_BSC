"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { apiJson } from "@/lib/api";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass
} from "@/lib/kri";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import {
  flattenScorecardRowGroups,
  frozenCellLayout,
  frozenColumnEdgeStyle,
  frozenTierHint,
  groupScorecardRowsByParent,
  paginateScorecardGroups,
  resolveScorecardFreezeTier,
  type ScorecardFreezeTier
} from "@/lib/scorecardTableLayout";
import {
  buildModeratedPerspectiveAggregates,
  QUADRANT_TOTAL_CARDS,
  sumGrandAggregate,
  weightedForPerformanceTab,
  type Perspective
} from "@/lib/perspective-aggregates";
import {
  fmtScore as fmt,
  PERSP_LABEL,
  PERSPECTIVE_ORDER,
  PERSPECTIVE_STYLES,
  QUADRANT_SCORE_CELL,
  QUADRANT_TOTALS_GRID
} from "@/lib/quadrant-totals";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { varianceViewMonthLabel, varianceViewPeriodLabel } from "@/lib/moderation-variance";
import {
  CorporateCardApprovalDetails,
  CorporateCardApprovalWorkflow,
  corporateApprovalStatusLabel,
  type CorporateModeratedCardApprovalRecord
} from "@/components/CorporateCardApprovalSection";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadCorporateModeratedCardPdf } from "@/lib/scorecardPdfBuilder";
import type { ScorecardPrintMetadata } from "@/lib/scorecardPrintHeader";

type PerformanceView = "Q1" | "Q2" | "Q3" | "Q4" | "cumulative";
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";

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
};

type ScorecardGridRow = {
  rowKey: string;
  rowType: "parent" | "child";
  corporateKpiId?: string;
  initiativeId?: string | null;
  no: number;
  srNo?: string | null;
  kpiTitle: string;
  initiativeTitle: string | null;
  department: string;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: Perspective;
  specificObjective?: string | null;
  strategicObjective?: string | null;
  departmentKpiId?: string | null;
  performance: ScorecardPerformance | null;
};

type EmployeeKpiVariance = {
  groupKey: string;
  corporateKpiId: string;
  initiativeId: string | null;
  kpiNo: number;
  kpiTitle: string;
  perspective: Perspective;
  measure?: string;
  employeeCount: number;
  minPeriodTotal: number;
  maxPeriodTotal: number;
  employees: Array<{
    userId: string;
    userName: string;
    periodTotal: number;
    monthsInView?: number[];
  }>;
};

export type CorporateModeratedResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  rows: ScorecardGridRow[];
  perspectiveTargets: Record<Perspective, number>;
  variances: EmployeeKpiVariance[];
  varianceView: PerformanceView;
};

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

type MonthKey = (typeof MONTH_KEYS)[number];

const QUARTER_CONFIG: Record<
  QuarterKey,
  {
    months: MonthKey[];
    totalKey: keyof ScorecardPerformance;
    achieveKey: keyof ScorecardPerformance;
    weightedKey: keyof ScorecardPerformance;
  }
> = {
  Q1: { months: ["month1", "month2", "month3"], totalKey: "q1Total", achieveKey: "q1Achieve", weightedKey: "q1Weighted" },
  Q2: { months: ["month4", "month5", "month6"], totalKey: "q2Total", achieveKey: "q2Achieve", weightedKey: "q2Weighted" },
  Q3: { months: ["month7", "month8", "month9"], totalKey: "q3Total", achieveKey: "q3Achieve", weightedKey: "q3Weighted" },
  Q4: { months: ["month10", "month11", "month12"], totalKey: "q4Total", achieveKey: "q4Achieve", weightedKey: "q4Weighted" }
};

const identityCellProps = (
  columnIndex: number,
  tier: ScorecardFreezeTier,
  options: { isHeader?: boolean; background: string; extraClassName?: string }
): { className: string; style?: CSSProperties } => {
  const layout = frozenCellLayout(columnIndex, tier, {
    isHeader: options.isHeader,
    top: options.isHeader ? 0 : undefined
  });
  const pad = tier === "compact" || tier === "minimal" ? "p-1" : "p-1.5 sm:p-2";
  const base = `${pad} align-top text-xs sm:text-sm ${options.background} ${options.extraClassName ?? ""}`.trim();
  if (!layout.frozen) {
    return { className: base };
  }
  return {
    className: `sticky ${base}`,
    style: {
      left: layout.left,
      width: layout.width,
      minWidth: layout.width,
      maxWidth: layout.width,
      zIndex: layout.zIndex,
      top: options.isHeader ? 0 : undefined,
      ...frozenColumnEdgeStyle(layout.isLastFrozen)
    }
  };
};

function varianceKeyForRow(row: ScorecardGridRow): string {
  const corpId = row.corporateKpiId ?? "";
  if (row.rowType === "parent") return `${corpId}:`;
  return `${corpId}:${row.initiativeId ?? ""}`;
}

export function CorporateModeratedCard({
  fiscalYearId,
  performanceView,
  quadrant,
  approval: approvalProp,
  fixedSnapshot,
  adoptedMode = false,
  showApprovalBanner = false,
  enablePdfExport = false,
  pdfTitle = "Moderated corporate scorecard",
  onApprovalUpdated
}: {
  fiscalYearId: string;
  performanceView: PerformanceView;
  quadrant: "all" | Perspective;
  approval?: CorporateModeratedCardApprovalRecord | null;
  fixedSnapshot?: CorporateModeratedResponse | null;
  adoptedMode?: boolean;
  showApprovalBanner?: boolean;
  enablePdfExport?: boolean;
  pdfTitle?: string;
  onApprovalUpdated?: (approval: CorporateModeratedCardApprovalRecord) => void;
}) {
  const [data, setData] = useState<CorporateModeratedResponse | null>(fixedSnapshot ?? null);
  const [approval, setApproval] = useState<CorporateModeratedCardApprovalRecord | null>(approvalProp ?? null);
  const [loading, setLoading] = useState(!adoptedMode && !fixedSnapshot);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [pinLabels, setPinLabels] = useState(true);
  const [tableContainerWidth, setTableContainerWidth] = useState(0);
  const tableScrollObserverRef = useRef<ResizeObserver | null>(null);
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });

  const load = useCallback(async () => {
    if (!fiscalYearId || adoptedMode) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        fiscalYearId,
        varianceView: performanceView
      });
      const response = await apiJson<CorporateModeratedResponse>(
        `/api/moderation/corporate-scorecard?${params.toString()}`
      );
      setData(response);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load corporate moderated scorecard");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fiscalYearId, performanceView, adoptedMode]);

  const loadApproval = useCallback(async () => {
    if (!fiscalYearId || adoptedMode || approvalProp) return;
    try {
      const row = await apiJson<CorporateModeratedCardApprovalRecord>(
        `/api/corporate-moderated-card/approval?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setApproval(row);
    } catch {
      setApproval(null);
    }
  }, [fiscalYearId, adoptedMode, approvalProp]);

  useEffect(() => {
    if (approvalProp) setApproval(approvalProp);
  }, [approvalProp]);

  useEffect(() => {
    if (fixedSnapshot) setData(fixedSnapshot);
  }, [fixedSnapshot]);

  useEffect(() => {
    if (adoptedMode) return;
    void Promise.resolve().then(() => load());
  }, [load, adoptedMode]);

  useEffect(() => {
    if (showApprovalBanner) void Promise.resolve().then(() => loadApproval());
  }, [loadApproval, showApprovalBanner]);

  useEffect(() => {
    setPerspectivePages({
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    });
  }, [fiscalYearId, performanceView, quadrant]);

  const freezeTier = useMemo(
    () =>
      resolveScorecardFreezeTier(tableContainerWidth, {
        pinLabels,
        wideMonthView: false
      }),
    [pinLabels, tableContainerWidth]
  );
  const freezeTierMessage = frozenTierHint(freezeTier);

  const attachTableScrollRef = useCallback((node: HTMLDivElement | null) => {
    if (tableScrollObserverRef.current) {
      tableScrollObserverRef.current.disconnect();
      tableScrollObserverRef.current = null;
    }
    if (!node) return;
    const updateWidth = () => setTableContainerWidth(node.clientWidth);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    tableScrollObserverRef.current = observer;
  }, []);

  useEffect(
    () => () => {
      tableScrollObserverRef.current?.disconnect();
    },
    []
  );

  const varianceByGroupKey = useMemo(() => {
    const map = new Map<string, EmployeeKpiVariance>();
    for (const row of data?.variances ?? []) {
      map.set(row.groupKey, row);
    }
    return map;
  }, [data?.variances]);

  const groupedByPerspective = useMemo(() => {
    const map = new Map<Perspective, ScorecardGridRow[]>();
    for (const p of PERSPECTIVE_ORDER) map.set(p, []);
    for (const row of data?.rows ?? []) {
      const list = map.get(row.perspective) ?? [];
      list.push(row);
      map.set(row.perspective, list);
    }
    return map;
  }, [data?.rows]);

  const perspectiveAggregates = useMemo(
    () => buildModeratedPerspectiveAggregates(data?.rows ?? []),
    [data?.rows]
  );

  const grandAggregate = useMemo(() => sumGrandAggregate(perspectiveAggregates), [perspectiveAggregates]);

  const visiblePerspectives = useMemo(() => {
    if (quadrant === "all") return [...PERSPECTIVE_ORDER];
    return [quadrant];
  }, [quadrant]);

  if (loading && !data) {
    return <p className="text-sm text-slate-600">Loading moderated corporate scorecard…</p>;
  }

  if (error) {
    return <p className="text-sm text-rose-700">{error}</p>;
  }

  if (!data) return null;

  const performanceTab =
    performanceView === "cumulative" ? "cumulative" : performanceView;

  const pdfMetadata: ScorecardPrintMetadata = {
    title: pdfTitle,
    quarter: performanceView === "cumulative" ? "Cumulative" : performanceView,
    userName: "Organisation",
    department: "Corporate",
    fiscalYear: `FY ${data.fiscalYear}`,
    managerApprovedAt: approval?.managerApprovedAt ?? null,
    managerApprovedBy: approval?.managerApprovedBy?.name ?? null,
    ceoApprovedAt: approval?.ceoApprovedAt ?? null,
    ceoApprovedBy: approval?.ceoApprovedBy?.name ?? null
  };

  const handleExportPdf = () => {
    if (!data?.rows.length) return;
    downloadCorporateModeratedCardPdf({
      fileName: `${pdfTitle.replace(/\s+/g, "-")}-FY${data.fiscalYear}`,
      metadata: pdfMetadata,
      rows: data.rows.map((row) => ({
        rowType: row.rowType,
        no: row.no,
        srNo: row.srNo ?? null,
        strategicObjective: row.strategicObjective ?? null,
        specificObjective: row.specificObjective ?? null,
        department: row.department,
        measure: row.measure,
        targetOutput: row.targetOutput,
        weight: row.weight,
        perspective: row.perspective,
        kpiTitle: row.kpiTitle,
        initiativeTitle: row.initiativeTitle,
        performance: row.performance
      })),
      performanceTab
    });
  };

  const handleApprove = async () => {
    if (!approval) return;
    setApproving(true);
    setError(null);
    try {
      const updated = await apiJson<CorporateModeratedCardApprovalRecord>(
        `/api/corporate-moderated-card/approval/${approval.id}/approve`,
        { method: "POST" }
      );
      setApproval(updated);
      onApprovalUpdated?.(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approval failed");
    } finally {
      setApproving(false);
    }
  };

  const canApprove = approval?.canManagerApprove || approval?.canCeoApprove;

  const renderKri = (achievementPercent: number) => {
    const status = deriveAchievementStatus(achievementPercent);
    return (
      <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(status)}`}>
        {status}
      </span>
    );
  };

  const renderAchievement = (value: number) => (
    <span className={achievementPercentClass(value)}>{fmt(value)}%</span>
  );

  const renderPerformanceCells = (row: ScorecardGridRow) => {
    const perf = row.performance;
    const lineWeight = Number(row.weight) || 0;
    const emptyCell = (key: string) => (
      <td key={key} className="p-1.5 tabular-nums text-slate-300 sm:p-2">
        —
      </td>
    );

    if (!perf) {
      if (performanceView === "cumulative") {
        return (
          <>
            {emptyCell("q1w")}
            {emptyCell("q2w")}
            {emptyCell("q3w")}
            {emptyCell("q4w")}
            {emptyCell("kri")}
            {emptyCell("ach")}
            {emptyCell("cw")}
          </>
        );
      }
      const q = QUARTER_CONFIG[performanceView as QuarterKey];
      return (
        <>
          {q.months.map((k, i) => emptyCell(`m-${i}`))}
          {emptyCell("total")}
          {emptyCell("kri")}
          {emptyCell("ach")}
          {emptyCell("w")}
        </>
      );
    }

    if (performanceView === "cumulative") {
      return (
        <>
          <td className="p-1.5 tabular-nums sm:p-2">{fmt(perf.q1Weighted)}</td>
          <td className="p-1.5 tabular-nums sm:p-2">{fmt(perf.q2Weighted)}</td>
          <td className="p-1.5 tabular-nums sm:p-2">{fmt(perf.q3Weighted)}</td>
          <td className="p-1.5 tabular-nums sm:p-2">{fmt(perf.q4Weighted)}</td>
          <td className="p-1.5 sm:p-2">{renderKri(Number(perf.cumulativeAchieve))}</td>
          <td className="p-1.5 tabular-nums sm:p-2">{renderAchievement(Number(perf.cumulativeAchieve))}</td>
          <td className="p-1.5 sm:p-2">
            <ScorecardWeightedScore
              weighted={Number(perf.cumulativeWeighted)}
              achievePercent={Number(perf.cumulativeAchieve)}
              weight={lineWeight}
              className="font-medium"
            />
          </td>
        </>
      );
    }

    const q = QUARTER_CONFIG[performanceView as QuarterKey];
    const total = Number(perf[q.totalKey]);
    const achieve = Number(perf[q.achieveKey]);
    const weighted = Number(perf[q.weightedKey]);

    return (
      <>
        {q.months.map((key) => (
          <td key={key} className="min-w-[3.25rem] p-1 tabular-nums text-slate-700 sm:p-1.5">
            {fmt(Number(perf[key]))}
          </td>
        ))}
        <td className="p-1.5 tabular-nums font-medium sm:p-2">{fmt(total)}</td>
        <td className="p-1.5 sm:p-2">{renderKri(achieve)}</td>
        <td className="p-1.5 tabular-nums sm:p-2">{renderAchievement(achieve)}</td>
        <td className="p-1.5 sm:p-2">
          <ScorecardWeightedScore
            weighted={weighted}
            achievePercent={achieve}
            weight={lineWeight}
            className="font-medium"
          />
        </td>
      </>
    );
  };

  return (
    <div className="space-y-5">
      {(showApprovalBanner || enablePdfExport) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          {showApprovalBanner && approval ? (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">
                {corporateApprovalStatusLabel(approval.status)}
              </p>
              <div className="mt-2">
                <CorporateCardApprovalWorkflow status={approval.status} />
              </div>
            </div>
          ) : (
            <div />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {showApprovalBanner && canApprove ? (
              <button
                type="button"
                disabled={approving}
                onClick={() => void handleApprove()}
                className="rounded-md bg-violet-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-900 disabled:opacity-50"
              >
                {approving
                  ? "Approving…"
                  : approval?.canCeoApprove
                    ? "CEO adopt"
                    : "Manager approve"}
              </button>
            ) : null}
            {enablePdfExport ? (
              <ScorecardPdfExportButton
                onExport={handleExportPdf}
                label="Export PDF"
                disabled={!data.rows.length}
              />
            ) : null}
          </div>
        </div>
      )}

      {showApprovalBanner && approval ? <CorporateCardApprovalDetails approval={approval} /> : null}
      <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-violet-950">
              {adoptedMode ? "CEO-adopted corporate scorecard" : "Moderated corporate scorecard"}
            </h2>
            <p className="mt-1 text-sm text-violet-900/90">
              {adoptedMode
                ? "View-only snapshot after CEO adoption. Targets come from the corporate card; weights use the standard quadrant split."
                : "View-only roll-up of published moderated employee performance. Targets come from the corporate card; weights are auto-assigned per quadrant (Financial 15%, Customer 15%, Internal process 60%, Learning & growth 10%). Self-evaluated results are not shown."}
            </p>
          </div>
          {enablePdfExport && !showApprovalBanner ? (
            <ScorecardPdfExportButton
              onExport={handleExportPdf}
              label="Export PDF"
              disabled={!data.rows.length}
            />
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-violet-900">
          <span className="font-semibold">Perspective targets:</span>
          {PERSPECTIVE_ORDER.map((perspective) => (
            <span key={perspective}>
              {PERSP_LABEL[perspective]}{" "}
              <span className="tabular-nums font-medium">
                {(data.perspectiveTargets[perspective] ?? 0).toFixed(0)}%
              </span>
            </span>
          ))}
        </div>
      </section>

      {data.variances.length > 0 && !adoptedMode ? (
        <section className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <h2 className="text-sm font-semibold text-rose-950">
            Employee performance variance ({data.variances.length} KPI{data.variances.length === 1 ? "" : "s"})
          </h2>
          <p className="mt-1 text-sm text-rose-900">
            These KPI lines have employees with different moderated monthly values (
            {varianceViewMonthLabel(performanceView)}). % achievement can differ when targets and weights vary by
            job description — compare actual M1–M12 on{" "}
            <Link href="/moderation/employees" className="font-medium text-rose-800 underline">
              Employee moderation
            </Link>
            .
          </p>
          <ul className="mt-3 space-y-2">
            {data.variances.map((v) => (
              <li
                key={v.groupKey}
                className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm text-slate-800"
              >
                <span className="font-medium text-slate-900">
                  KPI {v.kpiNo}: {v.kpiTitle}
                </span>
                <span className="ml-2 text-rose-800">
                  {v.employeeCount} employees · {varianceViewPeriodLabel(performanceView)}{" "}
                  {fmt(v.minPeriodTotal)} – {fmt(v.maxPeriodTotal)}
                </span>
                <p className="mt-1 text-xs text-slate-600">
                  {v.employees
                    .map((e) => {
                      const months =
                        e.monthsInView && e.monthsInView.length > 0
                          ? ` [${e.monthsInView.map((m) => fmt(m)).join(", ")}]`
                          : "";
                      return `${e.userName} (${fmt(e.periodTotal)}${months})`;
                    })
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Quadrant totals</h2>
        <p className="mt-1 text-sm text-slate-600">
          Moderated weighted scores by quadrant, rolled up from parent KPI lines.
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
          {QUADRANT_TOTAL_CARDS.filter((card) => card.key !== "all").map((card) => (
            <div key={card.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-sm font-semibold text-slate-900">
                {card.label}
                {card.hint ? <span className="ml-1 text-xs font-normal text-slate-500">({card.hint})</span> : null}
                <span className="ml-1 text-xs font-normal text-slate-500">weighted</span>
              </p>
              <div
                className={`mt-2 ${QUADRANT_TOTALS_GRID} border-b border-slate-200 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500`}
              >
                <span>Quadrant</span>
                <span className={QUADRANT_SCORE_CELL}>Moderated</span>
              </div>
              {PERSPECTIVE_ORDER.map((perspective) => {
                const style = PERSPECTIVE_STYLES[perspective];
                const tabKey = card.key === "cumulative" ? "cumulative" : (card.key as PerformanceView);
                const value = weightedForPerformanceTab(perspectiveAggregates[perspective], tabKey as "Q1");
                return (
                  <div key={perspective} className={`${QUADRANT_TOTALS_GRID} py-1.5 text-sm`}>
                    <span className={`inline-flex items-center gap-1.5 ${style.pillText}`}>
                      <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                      {PERSP_LABEL[perspective]}
                    </span>
                    <span className={`${QUADRANT_SCORE_CELL} tabular-nums font-medium text-violet-900`}>
                      {fmt(value)}
                    </span>
                  </div>
                );
              })}
              <div className={`${QUADRANT_TOTALS_GRID} border-t border-slate-200 pt-2 text-sm font-semibold`}>
                <span>Grand total</span>
                <span className={`${QUADRANT_SCORE_CELL} tabular-nums text-violet-950`}>
                  {fmt(card.value(grandAggregate))}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {visiblePerspectives.map((perspective) => {
        const style = PERSPECTIVE_STYLES[perspective];
        const allRows = groupedByPerspective.get(perspective) ?? [];
        const groups = groupScorecardRowsByParent(allRows);
        const page = perspectivePages[perspective] ?? 0;
        const pageGroups = paginateScorecardGroups(groups, page);
        const rows = flattenScorecardRowGroups(pageGroups);
        const parentCount = groups.length;
        const headerBg = style.header;
        if (groups.length === 0) return null;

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
                  {parentCount} KPI{parentCount === 1 ? "" : "s"}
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
            <div className={`border-t ${style.border} px-3 py-2 ${style.surface}`}>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={pinLabels}
                  onChange={(e) => setPinLabels(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Pin Strategic Objective and Specific objective when scrolling
              </label>
              {freezeTierMessage ? <p className="mt-1 text-xs text-slate-500">{freezeTierMessage}</p> : null}
            </div>
            <div
              ref={attachTableScrollRef}
              role="region"
              tabIndex={0}
              aria-label={`${PERSP_LABEL[perspective]} moderated corporate scorecard`}
              className={`max-h-[min(70vh,42rem)] overflow-auto overscroll-x-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 ${style.surface}`}
              style={{ WebkitOverflowScrolling: "touch" }}
            >
              <table
                className={`w-full border-separate border-spacing-0 text-left text-sm ${
                  performanceView === "cumulative" ? "min-w-[1100px]" : "min-w-[980px]"
                }`}
              >
                <thead className={`sticky top-0 z-30 ${headerBg}`}>
                  <tr>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      No.
                    </th>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      SR No.
                    </th>
                    <th scope="col" {...identityCellProps(2, freezeTier, { isHeader: true, background: headerBg })}>
                      Strategic Objective
                    </th>
                    <th scope="col" {...identityCellProps(3, freezeTier, { isHeader: true, background: headerBg })}>
                      Specific objective
                    </th>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      Department
                    </th>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      Measure
                    </th>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      Target Output
                    </th>
                    <th scope="col" className="p-1.5 align-top sm:p-2">
                      Weight
                    </th>
                    {performanceView === "cumulative" ? (
                      <>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Q1 weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Q2 weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Q3 weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Q4 weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          KRI
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          % Achievement
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Cumulative weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Evidence
                        </th>
                      </>
                    ) : (
                      <>
                        {QUARTER_CONFIG[performanceView as QuarterKey].months.map((key) => (
                          <th
                            key={key}
                            scope="col"
                            className="min-w-[3.25rem] p-1 sm:p-1.5"
                            title={`Month ${key.replace("month", "")}`}
                          >
                            M{key.replace("month", "")}
                          </th>
                        ))}
                        <th scope="col" className="p-1.5 sm:p-2">
                          {performanceView} total
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          KRI
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          % Achievement
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          {performanceView} weighted
                        </th>
                        <th scope="col" className="p-1.5 sm:p-2">
                          Evidence
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const isChild = row.rowType === "child";
                    const parentCell = isChild ? "" : "font-bold text-slate-900";
                    const frozenBg = isChild ? style.surface : "bg-white";
                    const rowVariance = varianceByGroupKey.get(varianceKeyForRow(row));
                    return (
                      <Fragment key={row.rowKey}>
                        {rowVariance ? (
                          <tr className="border-t border-rose-200 bg-rose-50/80">
                            <td colSpan={99} className="px-2 py-1 text-xs text-rose-900">
                              Employee monthly variance ({varianceViewMonthLabel(performanceView)}):{" "}
                              {rowVariance.employeeCount} employees · {fmt(rowVariance.minPeriodTotal)} –{" "}
                              {fmt(rowVariance.maxPeriodTotal)} ·{" "}
                              <Link href="/moderation/employees" className="font-medium underline">
                                Review on employee moderation
                              </Link>
                            </td>
                          </tr>
                        ) : null}
                        <tr
                          className={`border-t align-top ${
                            isChild
                              ? "border-white/60 bg-white/40"
                              : "border-slate-300/80 bg-white font-bold shadow-sm"
                          } ${rowVariance ? "border-l-4 border-l-rose-400" : ""}`}
                        >
                          <td className={`p-1.5 align-top sm:p-2 ${isChild ? "text-slate-400" : parentCell}`}>
                            {isChild ? "" : row.no}
                          </td>
                          <td className={`p-1.5 align-top sm:p-2 ${isChild ? "text-slate-400" : parentCell}`}>
                            {isChild ? "" : row.srNo || "—"}
                          </td>
                          <td
                            {...identityCellProps(2, freezeTier, {
                              background: frozenBg,
                              extraClassName: isChild ? "text-slate-400" : parentCell
                            })}
                          >
                            {isChild ? (
                              ""
                            ) : (
                              <span
                                className={`block break-words leading-snug ${freezeTier === "compact" || freezeTier === "minimal" ? "line-clamp-3" : ""}`}
                                title={row.strategicObjective || undefined}
                              >
                                {row.strategicObjective || "—"}
                              </span>
                            )}
                          </td>
                          <td
                            {...identityCellProps(3, freezeTier, {
                              background: frozenBg,
                              extraClassName: isChild ? "font-normal text-slate-800" : parentCell
                            })}
                          >
                            {isChild ? (
                              <div className="flex items-start gap-1.5 pl-2 font-normal sm:gap-2 sm:pl-4">
                                <span className="shrink-0 text-slate-400" aria-hidden="true">
                                  ↳
                                </span>
                                <span
                                  className={`break-words leading-snug ${freezeTier === "compact" || freezeTier === "minimal" ? "line-clamp-3" : ""}`}
                                  title={row.initiativeTitle || row.specificObjective || row.kpiTitle}
                                >
                                  {row.initiativeTitle || row.specificObjective || row.kpiTitle}
                                </span>
                              </div>
                            ) : (
                              <span
                                className={`block break-words leading-snug ${freezeTier === "compact" || freezeTier === "minimal" ? "line-clamp-3" : ""}`}
                                title={row.specificObjective || row.kpiTitle}
                              >
                                {row.specificObjective || row.kpiTitle}
                              </span>
                            )}
                          </td>
                          <td
                            className={`p-1.5 align-top sm:p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}
                          >
                            <span className="block break-words leading-snug">{row.department}</span>
                          </td>
                          <td
                            className={`p-1.5 align-top sm:p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}
                          >
                            <span className="block break-words leading-snug">{row.measure}</span>
                          </td>
                          <td
                            className={`p-1.5 align-top tabular-nums sm:p-2 ${isChild ? "font-normal" : parentCell}`}
                          >
                            {fmt(row.targetOutput)}
                          </td>
                          <td
                            className={`p-1.5 align-top tabular-nums sm:p-2 ${isChild ? "font-normal" : parentCell}`}
                          >
                            {row.weight.toFixed(1)}%
                          </td>
                          {renderPerformanceCells(row)}
                          <td className="p-1.5 sm:p-2">
                            <span className="text-xs text-slate-400" title="Evidence is attached on individual employee scorecards">
                              —
                            </span>
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
