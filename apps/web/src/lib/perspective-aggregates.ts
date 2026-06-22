import type { QuadrantViewKey } from "@/lib/quadrant-totals";

export type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export type PerformanceSlice = {
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeWeighted: number;
};

export type PerspectiveAggregate = {
  weight: number;
} & PerformanceSlice;

export type ScorecardAggregateRow = {
  rowType: "parent" | "child";
  perspective: Perspective;
  weight: number;
  departmentKpiId?: string | null;
  performance?: PerformanceSlice | null;
  selfPerformance?: PerformanceSlice | null;
};

export const PERSPECTIVE_AGGREGATE_ORDER: readonly Perspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

export const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  cumulativeWeighted: 0
});

export const emptyPerspectiveAggregateMap = (): Record<Perspective, PerspectiveAggregate> => ({
  Financial: emptyPerspectiveAggregate(),
  Customer: emptyPerspectiveAggregate(),
  InternalProcess: emptyPerspectiveAggregate(),
  LearningAndGrowth: emptyPerspectiveAggregate()
});

const addPerformanceToAggregate = (
  bucket: PerspectiveAggregate,
  perf: PerformanceSlice | null | undefined
) => {
  if (!perf) return;
  bucket.q1Weighted += Number(perf.q1Weighted) || 0;
  bucket.q2Weighted += Number(perf.q2Weighted) || 0;
  bucket.q3Weighted += Number(perf.q3Weighted) || 0;
  bucket.q4Weighted += Number(perf.q4Weighted) || 0;
  bucket.cumulativeWeighted += Number(perf.cumulativeWeighted) || 0;
};

/** Roll up moderated (or Do-phase self) weighted scores from parent KPI lines. */
export const buildModeratedPerspectiveAggregates = (
  rows: ScorecardAggregateRow[]
): Record<Perspective, PerspectiveAggregate> => {
  const agg = emptyPerspectiveAggregateMap();
  for (const row of rows) {
    if (row.rowType !== "parent") continue;
    const bucket = agg[row.perspective];
    bucket.weight += Number(row.weight) || 0;
    addPerformanceToAggregate(bucket, row.performance);
  }
  return agg;
};

/**
 * Roll up self-evaluated weighted scores.
 * Standalone KPIs store self performance on the parent row; multi-initiative KPIs use child rows.
 */
export const buildSelfPerspectiveAggregates = (
  rows: ScorecardAggregateRow[]
): Record<Perspective, PerspectiveAggregate> => {
  const agg = emptyPerspectiveAggregateMap();
  for (const row of rows) {
    if (row.rowType === "parent") {
      agg[row.perspective].weight += Number(row.weight) || 0;
      if (row.departmentKpiId) {
        addPerformanceToAggregate(agg[row.perspective], row.selfPerformance);
      }
      continue;
    }
    addPerformanceToAggregate(agg[row.perspective], row.selfPerformance);
  }
  return agg;
};

export const sumGrandAggregate = (
  perspectiveAggregates: Record<Perspective, PerspectiveAggregate>
): PerspectiveAggregate =>
  PERSPECTIVE_AGGREGATE_ORDER.reduce<PerspectiveAggregate>(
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

export type PerformanceTab = "Q1" | "Q2" | "Q3" | "Q4" | "all" | "cumulative";

export const PERFORMANCE_MONTH_KEYS = [
  "month1",
  "month2",
  "month3",
  "month4",
  "month5",
  "month6",
  "month7",
  "month8",
  "month9",
  "month10",
  "month11",
  "month12"
] as const;

export type PerformanceMonthKey = (typeof PERFORMANCE_MONTH_KEYS)[number];

export type ModerationAwarePerformance = PerformanceSlice & {
  status?: string | null;
} & Partial<Record<PerformanceMonthKey, number>>;

const PUBLISHED_MODERATED_STATUSES = new Set(["Moderated", "Approved", "Locked"]);

/** True when moderated months are published (matches the Check scorecard line UI). */
export function isPublishedModeratedPerformance(
  perf: ModerationAwarePerformance | null | undefined
): boolean {
  if (!perf) return false;
  if (PUBLISHED_MODERATED_STATUSES.has(perf.status ?? "")) return true;
  return PERFORMANCE_MONTH_KEYS.some((key) => Number(perf[key]) !== 0);
}

export type CheckModeratedAggregateRow = ScorecardAggregateRow & {
  performance?: ModerationAwarePerformance | null;
};

/**
 * Check/Act moderated roll-up: sum standalone parents and initiative children that have
 * published moderated values. Parent rollups for multi-initiative KPIs are excluded
 * so totals match the visible moderated rows.
 */
export const buildCheckModeratedPerspectiveAggregates = (
  rows: CheckModeratedAggregateRow[]
): Record<Perspective, PerspectiveAggregate> => {
  const agg = emptyPerspectiveAggregateMap();
  for (const row of rows) {
    if (row.rowType === "parent") {
      agg[row.perspective].weight += Number(row.weight) || 0;
      if (row.departmentKpiId && isPublishedModeratedPerformance(row.performance)) {
        addPerformanceToAggregate(agg[row.perspective], row.performance);
      }
      continue;
    }
    if (isPublishedModeratedPerformance(row.performance)) {
      addPerformanceToAggregate(agg[row.perspective], row.performance);
    }
  }
  return agg;
};

export const weightedForPerformanceTab = (
  aggregate: PerspectiveAggregate,
  tab: PerformanceTab
): number => {
  switch (tab) {
    case "Q1":
      return aggregate.q1Weighted;
    case "Q2":
      return aggregate.q2Weighted;
    case "Q3":
      return aggregate.q3Weighted;
    case "Q4":
      return aggregate.q4Weighted;
    case "all":
    case "cumulative":
      return aggregate.cumulativeWeighted;
    default:
      return aggregate.cumulativeWeighted;
  }
};

export const QUADRANT_TOTAL_CARDS: Array<{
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

export const quadrantViewKeyFromTab = (tab: PerformanceTab): QuadrantViewKey => {
  if (tab === "all") return "allMonths";
  if (tab === "cumulative") return "cumulative";
  return tab;
};
