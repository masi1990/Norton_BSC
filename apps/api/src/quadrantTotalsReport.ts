import type { IndividualScorecardSelfAssessment, KpiAggregationMode, Measure } from "#prisma";
import {
  achievementTargetFromAssignment,
  computeScorecardMetrics,
  effectiveModeratedWeight,
  scorecardToModeratedMonths,
  scorecardToMonths,
  type ComputedScorecardMetrics
} from "./sharedKpiPerformance.js";
import { halfYearWeightedScore, halfYearYtdAchievePercent } from "./calculation.js";

export const BSC_PERSPECTIVES = ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"] as const;
export type BscPerspective = (typeof BSC_PERSPECTIVES)[number];

export const QUADRANT_VIEW_KEYS = ["Q1", "Q2", "Q3", "Q4", "halfYear", "allMonths", "cumulative"] as const;
export type QuadrantViewKey = (typeof QUADRANT_VIEW_KEYS)[number];

type WeightedKey = "q1Weighted" | "q2Weighted" | "q3Weighted" | "q4Weighted" | "cumulativeWeighted";

export const QUADRANT_VIEWS: Array<{
  key: QuadrantViewKey;
  label: string;
  hint?: string;
  weightedKey?: WeightedKey;
  combineWeightedKeys?: WeightedKey[];
}> = [
  { key: "Q1", label: "Q1", hint: "M1–3", weightedKey: "q1Weighted" },
  { key: "Q2", label: "Q2", hint: "M4–6", weightedKey: "q2Weighted" },
  { key: "Q3", label: "Q3", hint: "M7–9", weightedKey: "q3Weighted" },
  { key: "Q4", label: "Q4", hint: "M10–12", weightedKey: "q4Weighted" },
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6"
  },
  { key: "allMonths", label: "All months", hint: "M1–12", weightedKey: "cumulativeWeighted" },
  { key: "cumulative", label: "Cumulative", weightedKey: "cumulativeWeighted" }
];

export type QuadrantPerspectiveRow = {
  perspective: BscPerspective;
  self: number;
  moderated: number;
  delta: number;
};

export type QuadrantTotalsSlice = {
  perspectives: QuadrantPerspectiveRow[];
  all: { self: number; moderated: number; delta: number };
};

export type QuadrantEmployeeRow = {
  userId: string;
  userName: string;
  department: string;
  byView: Record<QuadrantViewKey, QuadrantTotalsSlice>;
};

export type QuadrantTotalsReport = {
  views: Array<{
    key: QuadrantViewKey;
    label: string;
    hint?: string;
    organization: QuadrantTotalsSlice;
  }>;
  employees: QuadrantEmployeeRow[];
  employeeCount: number;
};

type ScorecardWithRelations = IndividualScorecardSelfAssessment & {
  individualKpi: {
    userId: string;
    user: {
      name: string;
      email?: string | null;
      department?: { name: string } | null;
      role?: { name: string } | null;
    };
    departmentKpi: {
      targetOutput: number;
      corporateKpiInitiativeId: string | null;
      department: { name: string };
      corporateKpi: { perspective: string; measure: Measure; aggregationMode: KpiAggregationMode };
    };
  };
};

const emptyPerspectiveMap = (): Record<BscPerspective, number> => ({
  Financial: 0,
  Customer: 0,
  InternalProcess: 0,
  LearningAndGrowth: 0
});

const roundWeighted = (value: number) => Number(value.toFixed(2));

const weightedForView = (
  metrics: ComputedScorecardMetrics,
  view: (typeof QUADRANT_VIEWS)[number],
  weight: number,
  months: number[],
  measure: Measure,
  targetOutput: number
) => {
  if (view.key === "halfYear") {
    return halfYearWeightedScore(halfYearYtdAchievePercent(months, measure, targetOutput), weight);
  }
  if (view.combineWeightedKeys) {
    return view.combineWeightedKeys.reduce(
      (sum, key) => sum + (Number(metrics[key]) || 0),
      0
    );
  }
  return Number(metrics[view.weightedKey!]) || 0;
};

const buildSlice = (
  selfByPerspective: Record<BscPerspective, number>,
  moderatedByPerspective: Record<BscPerspective, number>
): QuadrantTotalsSlice => {
  const perspectives = BSC_PERSPECTIVES.map((perspective) => {
    const self = roundWeighted(selfByPerspective[perspective]);
    const moderated = roundWeighted(moderatedByPerspective[perspective]);
    return { perspective, self, moderated, delta: roundWeighted(moderated - self) };
  });
  const allSelf = roundWeighted(
    BSC_PERSPECTIVES.reduce((sum, perspective) => sum + selfByPerspective[perspective], 0)
  );
  const allModerated = roundWeighted(
    BSC_PERSPECTIVES.reduce((sum, perspective) => sum + moderatedByPerspective[perspective], 0)
  );
  return {
    perspectives,
    all: {
      self: allSelf,
      moderated: allModerated,
      delta: roundWeighted(allModerated - allSelf)
    }
  };
};

const employeeSortScore = (
  employee: QuadrantEmployeeRow,
  view: QuadrantViewKey,
  perspective?: BscPerspective | "all"
) => {
  const slice = employee.byView[view];
  if (perspective && perspective !== "all") {
    const row = slice.perspectives.find((item) => item.perspective === perspective);
    return row?.moderated ?? 0;
  }
  return slice.all.moderated;
};

export const buildQuadrantTotalsReport = (
  scorecards: ScorecardWithRelations[],
  options?: {
    perspectiveFilter?: BscPerspective;
    sortView?: QuadrantViewKey;
    employeeLimit?: number;
  }
): QuadrantTotalsReport => {
  const sortView = options?.sortView ?? "cumulative";
  const perspectiveFilter = options?.perspectiveFilter;

  const orgSelf: Record<QuadrantViewKey, Record<BscPerspective, number>> = {
    Q1: emptyPerspectiveMap(),
    Q2: emptyPerspectiveMap(),
    Q3: emptyPerspectiveMap(),
    Q4: emptyPerspectiveMap(),
    halfYear: emptyPerspectiveMap(),
    allMonths: emptyPerspectiveMap(),
    cumulative: emptyPerspectiveMap()
  };
  const orgModerated: Record<QuadrantViewKey, Record<BscPerspective, number>> = {
    Q1: emptyPerspectiveMap(),
    Q2: emptyPerspectiveMap(),
    Q3: emptyPerspectiveMap(),
    Q4: emptyPerspectiveMap(),
    halfYear: emptyPerspectiveMap(),
    allMonths: emptyPerspectiveMap(),
    cumulative: emptyPerspectiveMap()
  };

  const employeeMap = new Map<
    string,
    {
      userId: string;
      userName: string;
      department: string;
      self: Record<QuadrantViewKey, Record<BscPerspective, number>>;
      moderated: Record<QuadrantViewKey, Record<BscPerspective, number>>;
    }
  >();

  for (const row of scorecards) {
    const corp = row.individualKpi.departmentKpi.corporateKpi;
    const perspective = corp.perspective as BscPerspective;
    if (!BSC_PERSPECTIVES.includes(perspective)) continue;

    const userId = row.individualKpi.userId;
    const userName = row.individualKpi.user.name;
    // Prefer the employee's home department (user profile) over KPI cascade department.
    const department =
      row.individualKpi.user.department?.name?.trim() ||
      row.individualKpi.departmentKpi.department.name;
    const deptKpi = row.individualKpi.departmentKpi;
    const achievementTarget = achievementTargetFromAssignment({
      aggregationMode: corp.aggregationMode,
      departmentKpiTarget: deptKpi.targetOutput,
      assignmentTarget: row.targetOutput,
      corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
    });

    const selfMonths = scorecardToMonths(row);
    const modMonths = scorecardToModeratedMonths(row, { fallbackToSelf: true });

    const selfMetrics = computeScorecardMetrics(
      selfMonths,
      corp.measure,
      achievementTarget,
      row.weight
    );
    const modMetrics = computeScorecardMetrics(
      modMonths,
      corp.measure,
      achievementTarget,
      effectiveModeratedWeight(row)
    );

    let employee = employeeMap.get(userId);
    if (!employee) {
      employee = {
        userId,
        userName,
        department,
        self: {
          Q1: emptyPerspectiveMap(),
          Q2: emptyPerspectiveMap(),
          Q3: emptyPerspectiveMap(),
          Q4: emptyPerspectiveMap(),
          halfYear: emptyPerspectiveMap(),
          allMonths: emptyPerspectiveMap(),
          cumulative: emptyPerspectiveMap()
        },
        moderated: {
          Q1: emptyPerspectiveMap(),
          Q2: emptyPerspectiveMap(),
          Q3: emptyPerspectiveMap(),
          Q4: emptyPerspectiveMap(),
          halfYear: emptyPerspectiveMap(),
          allMonths: emptyPerspectiveMap(),
          cumulative: emptyPerspectiveMap()
        }
      };
      employeeMap.set(userId, employee);
    }

    for (const view of QUADRANT_VIEWS) {
      const modWeight = effectiveModeratedWeight(row);
      const selfValue = weightedForView(
        selfMetrics,
        view,
        row.weight,
        selfMonths,
        corp.measure,
        achievementTarget
      );
      const modValue = weightedForView(
        modMetrics,
        view,
        modWeight,
        modMonths,
        corp.measure,
        achievementTarget
      );
      orgSelf[view.key][perspective] += selfValue;
      orgModerated[view.key][perspective] += modValue;
      employee.self[view.key][perspective] += selfValue;
      employee.moderated[view.key][perspective] += modValue;
    }
  }

  const views = QUADRANT_VIEWS.map((view) => ({
    key: view.key,
    label: view.label,
    hint: view.hint,
    organization: buildSlice(orgSelf[view.key], orgModerated[view.key])
  }));

  let employees: QuadrantEmployeeRow[] = Array.from(employeeMap.values()).map((employee) => ({
    userId: employee.userId,
    userName: employee.userName,
    department: employee.department,
    byView: Object.fromEntries(
      QUADRANT_VIEWS.map((view) => [
        view.key,
        buildSlice(employee.self[view.key], employee.moderated[view.key])
      ])
    ) as Record<QuadrantViewKey, QuadrantTotalsSlice>
  }));

  employees.sort(
    (a, b) =>
      employeeSortScore(b, sortView, perspectiveFilter) - employeeSortScore(a, sortView, perspectiveFilter) ||
      a.userName.localeCompare(b.userName)
  );

  const employeeCount = employees.length;
  if (options?.employeeLimit !== undefined && options.employeeLimit > 0) {
    employees = employees.slice(0, options.employeeLimit);
  }

  return { views, employees, employeeCount };
};
