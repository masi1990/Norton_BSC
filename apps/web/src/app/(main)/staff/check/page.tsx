"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  kriForPerformancePeriod,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { AdoptedActScorecardBanner, type AdoptedActDecision } from "@/components/AdoptedActScorecardBanner";
import { IndividualCardSignatureSection } from "@/components/IndividualCardSignatureSection";
import type { IndividualCardSignatureRecord } from "@/components/DigitalSignaturePad";
import { SIGNATURE_SCOPE_LABEL } from "@/lib/signatureScope";
import type { PerformanceReviewPhase } from "@/lib/performanceReviewBands";
import { tabPanelProps } from "@/lib/accessibleTabs";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import { ScorecardAchievementPercent } from "@/components/ScorecardAchievementPercent";
import { ScorecardTargetOutput } from "@/components/ScorecardTargetOutput";
import { linePerformanceDisplay } from "@/lib/proRataPerformanceDisplay";
import {
  formatScorecardWeightLabel,
  groupScorecardRowsByParent,
  paginateScorecardGroups,
  parentHasChildRowsByKey,
  type ScorecardRowGroup
} from "@/lib/scorecardTableLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadModeratedScorecardPdf } from "@/lib/scorecardPdfBuilder";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import {
  IndividualPerformancePeriodTabs,
  IndividualPerformanceSourceLegend
} from "@/components/IndividualPerformancePeriodTabs";
import {
  ACT_PERIOD_TABS,
  CHECK_DEFAULT_PERIOD,
  CHECK_PERIOD_TABS,
  MONTH_KEYS,
  type IndividualPerformancePeriod,
  type MonthKey,
  periodMetricsFromPerformance,
  periodWeightedFromPerformance,
  quadrantCardsForPhase,
  visibleMonthsForPeriod,
  isQuarterPeriod
} from "@/lib/individualPerformanceMetrics";
import { HalfYearLiveSummary } from "@/components/HalfYearLiveSummary";
import { ScorecardToolbar } from "@/components/ScorecardToolbar";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { portalChipClass, portalTabClass } from "@/lib/portalButtonStyles";
import { highlightJumpTarget } from "@/lib/sectionJumpHighlight";
import {
  DEFAULT_LINE_FILTERS,
  filterScorecardRows,
  type ScorecardLineFilterState
} from "@/lib/scorecardLineFilters";

type Me = { id: string; name: string; role: string };

const CHECK_ACCEPTANCE_TABS = [
  {
    key: "halfYear" as const,
    label: SIGNATURE_SCOPE_LABEL.MidYearModerated,
    hint: "M1–6",
    description: "Sign to acknowledge moderated performance for months 1–6."
  },
  {
    key: "cumulative" as const,
    label: SIGNATURE_SCOPE_LABEL.YearEndModerated,
    hint: "Full year",
    description: "Sign to acknowledge moderated performance for the full fiscal year."
  }
] as const;

type Fy = { id: string; year: number; isActive?: boolean };
type UserOption = {
  id: string;
  name: string;
  department?: { id: string; name: string } | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type PerformanceTab = IndividualPerformancePeriod;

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
  reviewPhase?: "MidYear" | "YearEnd";
  reviewPhaseLabel?: string;
  userId: string;
  fiscalYear: { id: string; year: number } | null;
  user: { id: string; name: string; department: string | null } | null;
  decision: AdoptedActDecision | null;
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
  halfYearWeighted: number;
  cumulativeWeighted: number;
};

const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  halfYearWeighted: 0,
  cumulativeWeighted: 0
});

const addPerformanceToAggregate = (
  bucket: PerspectiveAggregate,
  perf: ScorecardPerformance | null | undefined,
  lineWeight: number,
  context?: { measure?: string; annualTarget?: number }
) => {
  if (!perf) return;
  bucket.q1Weighted += Number(perf.q1Weighted) || 0;
  bucket.q2Weighted += Number(perf.q2Weighted) || 0;
  bucket.q3Weighted += Number(perf.q3Weighted) || 0;
  bucket.q4Weighted += Number(perf.q4Weighted) || 0;
  bucket.halfYearWeighted += periodWeightedFromPerformance(perf, "halfYear", lineWeight, context);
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
    addPerformanceToAggregate(bucket, row.performance, Number(row.weight) || 0, {
      measure: row.measure,
      annualTarget: row.targetOutput
    });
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
      if (row.selfPerformance) {
        addPerformanceToAggregate(agg[row.perspective], row.selfPerformance, Number(row.weight) || 0, {
          measure: row.measure,
          annualTarget: row.targetOutput
        });
      }
      continue;
    }
    addPerformanceToAggregate(agg[row.perspective], row.selfPerformance, Number(row.weight) || 0, {
      measure: row.measure,
      annualTarget: row.targetOutput
    });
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

  if (!perf) {
    return (
      <tr className={rowClass}>
        <td colSpan={20} className="p-2 text-xs text-slate-400">
          {label} — no data
        </td>
      </tr>
    );
  }

  const display = linePerformanceDisplay(perf, performanceTab, row.targetOutput, row.weight, row.measure);
  const total = display?.total ?? 0;
  const achieve = display?.achieve ?? 0;
  const weighted = display?.weighted ?? 0;
  const kri = kriForPerformancePeriod(perf, performanceTab, row.targetOutput, row.measure, {
    lineWeight: row.weight,
    suppressCumulativeKri: performanceTab === "cumulative"
  });

  return (
    <tr className={rowClass}>
      <td className={`p-2 text-xs ${labelClass}`}>{label}</td>
      <td className="p-2 tabular-nums text-slate-700">
        <ScorecardTargetOutput
          annualTarget={row.targetOutput}
          period={performanceTab === "all" ? null : performanceTab}
          compact
        />
      </td>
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
      <td className="p-2">
        <ScorecardWeightedScore
          weighted={Number(weighted)}
          achievePercent={Number(achieve)}
          weight={row.weight}
          className="font-medium"
          compact
        />
      </td>
    </tr>
  );
}

function KpiLineCard({
  row,
  performanceTab,
  visibleMonths,
  nested = false,
  moderatedLabel = "Moderated"
}: {
  row: ScorecardGridRow;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
  nested?: boolean;
  moderatedLabel?: string;
}) {
  const selfPerf = row.selfPerformance;
  const modPerf = row.performance;
  /** Same gate as moderation portal: show moderated row once self-evaluation is submitted. */
  const hasModerated =
    !!modPerf &&
    ["Submitted", "Moderated", "Approved", "Locked"].includes(modPerf.status ?? "");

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
                  {performanceTab === "halfYear"
                    ? "Half-year total"
                    : isQuarterPeriod(performanceTab)
                      ? `${performanceTab} total`
                      : "Period total"}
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
              label={moderatedLabel}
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
  visibleMonths,
  moderatedLabel = "Moderated"
}: {
  group: ScorecardRowGroup<ScorecardGridRow>;
  performanceTab: PerformanceTab;
  visibleMonths: MonthKey[];
  moderatedLabel?: string;
}) {
  const { parent, children } = group;
  const isStandalone = children.length === 0 && !!parent.departmentKpiId;
  const parentTitle = parent.specificObjective || parent.kpiTitle;
  const modPerf = parent.performance;
  const parentDisplay =
    modPerf && performanceTab !== "all"
      ? linePerformanceDisplay(modPerf, performanceTab, parent.targetOutput, parent.weight, parent.measure)
      : null;
  const parentAchieve = parentDisplay?.achieve;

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
              {parent.department} · {parent.measure} ·{" "}
              <ScorecardTargetOutput
                annualTarget={parent.targetOutput}
                period={performanceTab === "all" ? null : performanceTab}
                compact
              />{" "}
              · Weight {formatScorecardWeightLabel(parent, children.length > 0)}
            </p>
          </div>
          {!isStandalone && modPerf && parentDisplay && Number.isFinite(parentAchieve) ? (
            <div className="text-right text-xs">
              <p className="text-slate-500">Parent rollup (moderated)</p>
              <ScorecardAchievementPercent
                achievePercent={Number(parentAchieve)}
                uncappedAchievePercent={parentDisplay.uncappedAchieve}
                compact
                className="mt-0.5 items-end"
              />
            </div>
          ) : null}
        </div>
      </header>
      <div className="space-y-3 p-4">
        {isStandalone ? (
          <KpiLineCard
            row={parent}
            performanceTab={performanceTab}
            visibleMonths={visibleMonths}
            moderatedLabel={moderatedLabel}
          />
        ) : (
          children.map((child) => (
            <KpiLineCard
              key={child.rowKey}
              row={child}
              performanceTab={performanceTab}
              visibleMonths={visibleMonths}
              nested
              moderatedLabel={moderatedLabel}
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
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>(
    pathname.includes("/staff/act") ? "cumulative" : CHECK_DEFAULT_PERIOD
  );
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });
  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loadingGrid, setLoadingGrid] = useState(false);
  const [refreshingGrid, setRefreshingGrid] = useState(false);
  const [gridRefreshedAt, setGridRefreshedAt] = useState<Date | null>(null);
  const gridLoadSeqRef = useRef(0);
  const [lineFilters, setLineFilters] = useState<ScorecardLineFilterState>(DEFAULT_LINE_FILTERS);
  const [adoption, setAdoption] = useState<AdoptedScorecardResponse | null>(null);
  const [loadingAdoption, setLoadingAdoption] = useState(false);
  const [midYearSignature, setMidYearSignature] = useState<IndividualCardSignatureRecord | null>(null);
  const [yearEndSignature, setYearEndSignature] = useState<IndividualCardSignatureRecord | null>(null);
  const [acceptancePhase, setAcceptancePhase] = useState<PerformanceReviewPhase>("MidYear");
  const reviewPhase =
    searchParams.get("reviewPhase") === "MidYear" ? "MidYear" : "YearEnd";

  const isElevated = roleHasAtLeast(me?.role, "Manager");
  const viewingSelf = !!me && (me.id === selectedUserId || !selectedUserId);
  const fromApprovals = searchParams.get("from") === "approvals";
  const showBackToModeratedApprovals = fromApprovals && isElevated && !isActView;
  const selectedUser = users.find((u) => u.id === selectedUserId);
  const periodTabs = isActView ? ACT_PERIOD_TABS : CHECK_PERIOD_TABS;
  const quadrantTotalCards = useMemo(
    () => quadrantCardsForPhase(isActView ? "act" : "check"),
    [isActView]
  );

  useEffect(() => {
    if (!periodTabs.some((tab) => tab.key === performanceTab)) {
      setPerformanceTab(isActView ? "cumulative" : CHECK_DEFAULT_PERIOD);
    }
  }, [isActView, performanceTab, periodTabs]);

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
      const params = new URLSearchParams({ fiscalYearId: fyId, userId, reviewPhase });
      const data = await apiJson<AdoptedScorecardResponse>(
        `/api/act/adopted-scorecard?${params.toString()}`
      );
      setAdoption(data);
    } catch {
      setAdoption(null);
    } finally {
      setLoadingAdoption(false);
    }
  }, [fyId, me?.id, selectedUserId, reviewPhase]);

  const loadModeratedSignatures = useCallback(async () => {
    if (!fyId || !viewingSelf || isActView) {
      setMidYearSignature(null);
      setYearEndSignature(null);
      return;
    }
    const userId = selectedUserId || me?.id;
    if (!userId) return;
    try {
      const [mid, end] = await Promise.all([
        apiJson<IndividualCardSignatureRecord | null>(
          `/api/individual-card-signatures?userId=${encodeURIComponent(userId)}&fiscalYearId=${encodeURIComponent(fyId)}&reviewPhase=MidYear`
        ).catch(() => null),
        apiJson<IndividualCardSignatureRecord | null>(
          `/api/individual-card-signatures?userId=${encodeURIComponent(userId)}&fiscalYearId=${encodeURIComponent(fyId)}&reviewPhase=YearEnd`
        ).catch(() => null)
      ]);
      setMidYearSignature(mid);
      setYearEndSignature(end);
    } catch {
      setMidYearSignature(null);
      setYearEndSignature(null);
    }
  }, [fyId, isActView, me?.id, selectedUserId, viewingSelf]);

  useEffect(() => {
    void loadModeratedSignatures();
  }, [loadModeratedSignatures]);

  const loadGrid = useCallback(async (options?: { silent?: boolean }) => {
    if (!fyId) {
      setGrid(null);
      return;
    }
    const userId = selectedUserId || me?.id;
    if (!userId) return;
    const loadSeq = ++gridLoadSeqRef.current;
    if (options?.silent) {
      setRefreshingGrid(true);
    } else {
      setLoadingGrid(true);
      setError(null);
    }
    try {
      const params = new URLSearchParams({
        level: "individual",
        fiscalYearId: fyId,
        userId,
        performanceView: "check"
      });
      const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
      if (loadSeq !== gridLoadSeqRef.current) return;
      setGrid(data);
      setGridRefreshedAt(new Date());
    } catch (e) {
      if (loadSeq !== gridLoadSeqRef.current) return;
      if (!options?.silent) {
        setError((e as Error).message);
        setGrid(null);
      }
    } finally {
      if (loadSeq !== gridLoadSeqRef.current) return;
      if (options?.silent) {
        setRefreshingGrid(false);
      } else {
        setLoadingGrid(false);
      }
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
    if (isActView && !adoption?.adopted && !loadingAdoption && !isElevated) {
      setGrid(null);
      return;
    }
    void Promise.resolve().then(() => loadGrid());
  }, [fyId, me, loadGrid, isActView, adoption?.adopted, loadingAdoption, isElevated]);

  useEffect(() => {
    if (isActView || !fyId || !me) return;
    const refresh = () => void loadGrid({ silent: true });
    const intervalId = window.setInterval(refresh, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fyId, isActView, loadGrid, me, selectedUserId]);

  useEffect(() => {
    setPerspectivePages({
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    });
  }, [fyId, performanceTab, selectedUserId]);

  const visibleMonths: MonthKey[] = useMemo(
    () => visibleMonthsForPeriod(performanceTab),
    [performanceTab]
  );

  useEffect(() => {
    setLineFilters(DEFAULT_LINE_FILTERS);
  }, [fyId, selectedUserId, isActView]);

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

  const halfYearSelfWeighted = selfGrandAggregate.halfYearWeighted;
  const halfYearModeratedWeighted = moderatedGrandAggregate.halfYearWeighted;
  const yearEndSelfWeighted = selfGrandAggregate.cumulativeWeighted;
  const yearEndModeratedWeighted = moderatedGrandAggregate.cumulativeWeighted;
  const acceptancePeriodKey = acceptancePhase === "MidYear" ? "halfYear" : "cumulative";

  const fiscalYearLabel = adoption?.fiscalYear ? `FY ${adoption.fiscalYear.year}` : "this fiscal year";
  const displayName =
    adoption?.user?.name ?? selectedUser?.name ?? (viewingSelf ? me?.name : "Employee") ?? "Employee";
  const showScorecardGrid = !isActView || adoption?.adopted || isElevated;
  const actPreviewMode = isActView && !adoption?.adopted && isElevated;
  const moderatedRowLabel = isActView
    ? adoption?.adopted
      ? "CEO-adopted"
      : "Moderated (preview)"
    : "Moderated";
  const moderatedColumnLabel = isActView ? (adoption?.adopted ? "Adopted" : "Preview") : "Moderated";

  const jumpToKpiLines = () => {
    document.getElementById("check-kpi-lines")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const jumpSections = useMemo(
    () => [
      { id: "check-scope", label: "Scope" },
      { id: "workspace-filters", label: "Search" },
      ...(showScorecardGrid && grid && grid.rows.length > 0 && !isActView && !viewingSelf
        ? [{ id: "check-half-year-summary", label: "Half-year" }]
        : []),
      { id: "check-performance", label: "Period" },
      ...(showScorecardGrid && grid && grid.rows.length > 0
        ? [
            { id: "check-quadrant-totals", label: "Quadrants" },
            { id: "check-kpi-lines", label: "KPI lines", badge: String(filteredRows.length) }
          ]
        : []),
      ...(!isActView && viewingSelf ? [{ id: "check-acceptance", label: "Acceptance" }] : [])
    ],
    [filteredRows.length, grid, isActView, showScorecardGrid, viewingSelf]
  );

  const activeTabLabel = periodTabs.find((tab) => tab.key === performanceTab)?.label ?? performanceTab;
  const selectedFy = fys.find((fy) => fy.id === fyId);
  const printDepartment =
    adoption?.user?.department ??
    selectedUser?.department?.name ??
    grid?.rows.find((row) => row.department)?.department ??
    "—";

  const handleExportPdf = useCallback(() => {
    if (!grid || grid.rows.length === 0) return;
    downloadModeratedScorecardPdf({
      fileName: `moderated-scorecard-${displayName.replace(/\s+/g, "-")}-FY${selectedFy?.year ?? ""}`,
      metadata: {
        title: isActView ? "CEO-adopted scorecard" : "Individual moderated scorecard",
        subtitle: isActView ? "Act — adopted official record" : "Moderated official record",
        quarter: activeTabLabel,
        userName: displayName,
        department: printDepartment,
        strategicPeriod: "—",
        fiscalYear: selectedFy ? `FY ${selectedFy.year}` : "—"
      },
      groupedByPerspective,
      performanceTab
    });
  }, [
    activeTabLabel,
    displayName,
    grid,
    groupedByPerspective,
    isActView,
    performanceTab,
    printDepartment,
    selectedFy
  ]);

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
        {showBackToModeratedApprovals ? (
          <Link
            href={`/staff/check/approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
            className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-amber-800 hover:text-amber-950 hover:underline"
          >
            ← Back to moderated scorecard approvals
          </Link>
        ) : null}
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
        {!isActView && isElevated ? (
          <p className="mt-2 text-sm">
            <Link
              href={`/staff/check/approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
              className="font-medium text-amber-900 underline hover:text-amber-950"
            >
              Moderated scorecard approvals →
            </Link>
            {" · "}
            <Link
              href={`/individual-card-approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
              className="font-medium text-indigo-800 underline hover:text-indigo-900"
            >
              Individual card approvals (Plan) →
            </Link>
          </p>
        ) : null}
        <CascadeHelpCallout variant={isActView ? "act" : "check"} className="mt-3" />
      </section>

      {adoption?.adopted && adoption.decision ? (
        <AdoptedActScorecardBanner
          decision={adoption.decision}
          employeeName={displayName}
          fiscalYearLabel={fiscalYearLabel}
          reviewPhaseLabel={adoption.reviewPhaseLabel}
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

      <SectionJumpNav sections={jumpSections} accent={isActView ? "act" : "check"} />

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" aria-label="Scorecard view">
          {isActView ? (
            <span className={portalTabClass("act", true)}>CEO-adopted scorecard</span>
          ) : (
            <span className={portalTabClass("check", true)}>Individual moderated scorecard</span>
          )}
          {isActView ? (
            <Link href="/staff/check" className={portalTabClass("check", false)}>Check view</Link>
          ) : (
            <Link href="/staff/act" className={portalTabClass("act", false)}>Act view</Link>
          )}
        </nav>
        {!viewingSelf && selectedUser ? (
          <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Read-only view — <span className="font-medium">{selectedUser.name}</span>
            {selectedUser.department?.name ? ` · ${selectedUser.department.name}` : ""}.
          </p>
        ) : null}
      </section>

      <section
        id="check-scope"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-base font-semibold text-slate-900">Scope</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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

      <ScorecardToolbar
        filters={lineFilters}
        onChange={setLineFilters}
        onSearch={jumpToKpiLines}
        resultCount={filteredRows.length}
        totalCount={grid?.rows.length ?? 0}
      />

      {!isActView && showScorecardGrid && grid && grid.rows.length > 0 && !viewingSelf ? (
        <div id="check-half-year-summary" className="scroll-mt-24" tabIndex={-1}>
          <HalfYearLiveSummary
            selfWeighted={halfYearSelfWeighted}
            moderatedWeighted={halfYearModeratedWeighted}
            refreshing={refreshingGrid}
            refreshedAt={gridRefreshedAt}
          />
        </div>
      ) : null}

      {actPreviewMode ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <h2 className="font-semibold">Preview — not yet CEO-adopted</h2>
          <p className="mt-1 text-sm">
            Moderated values below are shown for manager review. The official Act record is published only after
            CEO adoption.
          </p>
        </section>
      ) : null}

      <section
        id="check-performance"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Performance view</h2>
          {showScorecardGrid && grid && grid.rows.length > 0 ? (
            <ScorecardPdfExportButton
              onExport={handleExportPdf}
              documentTitle="Export moderated scorecard PDF"
            />
          ) : null}
        </div>
        <div className="mt-4">
          <IndividualPerformancePeriodTabs
            tabs={periodTabs}
            active={performanceTab}
            onChange={setPerformanceTab}
            accent={isActView ? "emerald" : "amber"}
            idPrefix="staff-check-period"
          />
        </div>
        <div className="mt-4">
          <IndividualPerformanceSourceLegend variant={isActView ? "act" : "check"} />
        </div>
        {showScorecardGrid && grid && grid.rows.length > 0 ? (
          <nav className="mt-4 flex flex-wrap gap-1.5" aria-label="Quadrant jump links">
            {PERSPECTIVE_ORDER.map((perspective) => {
              const hasLines = (groupedByPerspective.get(perspective) ?? []).some((r) => r.rowType === "parent");
              if (!hasLines) return null;
              return (
                <button
                  key={perspective}
                  type="button"
                  className={portalChipClass(isActView ? "act" : "check", false)}
                  onClick={() => {
                    const id = `check-quadrant-${perspective}`;
                    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    highlightJumpTarget(id);
                  }}
                >
                  {PERSP_LABEL[perspective]}
                </button>
              );
            })}
          </nav>
        ) : null}
      </section>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loadingGrid && showScorecardGrid ? <p className="text-sm text-slate-600">Loading scorecard lines…</p> : null}

      {showScorecardGrid && grid && grid.rows.length > 0 ? (
        <section
          id="check-quadrant-totals"
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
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
            {quadrantTotalCards.map((card) => (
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
                    {moderatedColumnLabel}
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

      {showScorecardGrid && grid ? (
        <div id="check-kpi-lines" className="scroll-mt-24 space-y-4" tabIndex={-1}>
        {PERSPECTIVE_ORDER.map((perspective) => {
            const allRows = groupedByPerspective.get(perspective) ?? [];
            const kpiGroups = groupScorecardRowsByParent(allRows);
            const parentCount = kpiGroups.length;
            const page = perspectivePages[perspective] ?? 0;
            const pagedGroups = paginateScorecardGroups(kpiGroups, page);
            const style = PERSPECTIVE_STYLES[perspective];
            return (
              <section
                key={perspective}
                id={`check-quadrant-${perspective}`}
                className={`scroll-mt-24 overflow-hidden rounded-xl border ${style.border} shadow-sm`}
                tabIndex={-1}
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
                      No KPI lines in this quadrant for the current selection.
                    </p>
                  ) : (
                    pagedGroups.map((group) => (
                      <KpiParentGroupCard
                        key={group.parent.rowKey}
                        group={group}
                        performanceTab={performanceTab}
                        visibleMonths={visibleMonths}
                        moderatedLabel={moderatedRowLabel}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {showScorecardGrid && grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No individual scorecard lines for this selection.</p>
      ) : null}

      {!isActView && viewingSelf && me ? (
        <section
          id="check-acceptance"
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <h2 className="text-lg font-semibold text-slate-900">Moderated scorecard acceptance</h2>
          <p className="mt-1 text-sm text-slate-600">
            Half-year and year-end moderated scores each have a separate signature and approval workflow.
            After you sign, your manager and CEO approve on{" "}
            <Link href="/staff/check/approvals" className="font-medium text-amber-800 underline">
              Moderated scorecard approvals
            </Link>
            . This is separate from plan card sign-off on{" "}
            <Link href="/individual-scorecard" className="font-medium text-indigo-800 underline">
              Individual Card (Plan)
            </Link>
            .
          </p>
          <div className="mt-4">
            <IndividualPerformancePeriodTabs
              tabs={[...CHECK_ACCEPTANCE_TABS]}
              active={acceptancePeriodKey}
              onChange={(key) => setAcceptancePhase(key === "halfYear" ? "MidYear" : "YearEnd")}
              accent="amber"
              idPrefix="staff-check-acceptance"
              showPanel={false}
            />
          </div>
          <div
            {...tabPanelProps("staff-check-acceptance", acceptancePeriodKey, "staff-check-acceptance-panel")}
            className="mt-4 space-y-5"
          >
            {acceptancePhase === "MidYear" ? (
              <>
                {showScorecardGrid && grid && grid.rows.length > 0 ? (
                  <HalfYearLiveSummary
                    variant="halfYear"
                    selfWeighted={halfYearSelfWeighted}
                    moderatedWeighted={halfYearModeratedWeighted}
                    refreshing={refreshingGrid}
                    refreshedAt={gridRefreshedAt}
                  />
                ) : null}
                <IndividualCardSignatureSection
                  fiscalYearId={fyId}
                  userName={displayName}
                  department={selectedUser?.department?.name ?? "—"}
                  reviewPhase="MidYear"
                  scopeLabel={SIGNATURE_SCOPE_LABEL.MidYearModerated}
                  canSign={
                    !midYearSignature ||
                    midYearSignature.status === "PendingEmployee" ||
                    midYearSignature.status === "ReturnedForAmendments"
                  }
                  canResubmit={midYearSignature?.canResubmit ?? false}
                  signature={midYearSignature}
                  onSigned={setMidYearSignature}
                  onResubmitted={setMidYearSignature}
                  onApproved={setMidYearSignature}
                />
              </>
            ) : (
              <>
                {showScorecardGrid && grid && grid.rows.length > 0 ? (
                  <HalfYearLiveSummary
                    variant="yearEnd"
                    selfWeighted={yearEndSelfWeighted}
                    moderatedWeighted={yearEndModeratedWeighted}
                    refreshing={refreshingGrid}
                    refreshedAt={gridRefreshedAt}
                  />
                ) : null}
                <IndividualCardSignatureSection
                  fiscalYearId={fyId}
                  userName={displayName}
                  department={selectedUser?.department?.name ?? "—"}
                  reviewPhase="YearEnd"
                  scopeLabel={SIGNATURE_SCOPE_LABEL.YearEndModerated}
                  canSign={
                    !yearEndSignature ||
                    yearEndSignature.status === "PendingEmployee" ||
                    yearEndSignature.status === "ReturnedForAmendments"
                  }
                  canResubmit={yearEndSignature?.canResubmit ?? false}
                  signature={yearEndSignature}
                  onSigned={setYearEndSignature}
                  onResubmitted={setYearEndSignature}
                  onApproved={setYearEndSignature}
                />
              </>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
