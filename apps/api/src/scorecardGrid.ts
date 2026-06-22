import {
  BalancedScorecardPerspective,
  Measure,
  type IndividualScorecardSelfAssessment,
  type Prisma
} from "@prisma/client";
import { prisma } from "./prisma.js";
import { rollupInitiativeTargetOutputs, type KriStatus } from "./calculation.js";
import { corporateKpiAppliesToDepartment, listDepartmentIdsForAll, realInitiativesForCorporate } from "./kpiScope.js";
import { ensureViewerScorecardForKpiLine } from "./scorecardEnsure.js";
import {
  combineMonthSeries,
  computeScorecardMetrics,
  effectiveModeratedWeight,
  isPublishedModeratedScorecard,
  rollupIndividualMonths,
  rollupIndividualMonthsForDepartmentKpi,
  rollupModeratedIndividualMonths,
  rollupModeratedIndividualMonthsForDepartmentKpi,
  scorecardToModeratedMonths,
  scorecardToMonths
} from "./sharedKpiPerformance.js";
import {
  hasModeratedMonthVariance,
  monthsForVarianceView,
  periodTotalForVarianceView,
  type ModerationVarianceView
} from "./moderationVariance.js";

const PERSPECTIVE_ORDER: BalancedScorecardPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

const DEPARTMENT_PERSPECTIVE_TARGETS: Record<BalancedScorecardPerspective, number> = {
  Financial: 15,
  Customer: 20,
  InternalProcess: 55,
  LearningAndGrowth: 10
};

/** Auto-assigned perspective weights for the moderated corporate scorecard. */
export const CORPORATE_MODERATED_PERSPECTIVE_TARGETS: Record<BalancedScorecardPerspective, number> = {
  Financial: 15,
  Customer: 15,
  InternalProcess: 60,
  LearningAndGrowth: 10
};

export type ScorecardPerformanceDto = {
  scorecardId: string | null;
  departmentKpiId: string | null;
  status: string | null;
  updatedAt: string | null;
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
  kri: {
    q1: KriStatus;
    q2: KriStatus;
    q3: KriStatus;
    q4: KriStatus;
    cumulative: KriStatus;
  };
  readOnlyMonths?: boolean;
};

export type IndividualGridPerformanceView = "self" | "moderated" | "moderation" | "check";

export type ScorecardGridRowDto = {
  rowKey: string;
  rowType: "parent" | "child";
  corporateKpiId: string;
  initiativeId: string | null;
  departmentKpiId: string | null;
  no: number;
  srNo: string | null;
  strategicObjective: string | null;
  specificObjective: string | null;
  department: string;
  measure: Measure;
  targetOutput: number;
  weight: number;
  perspective: BalancedScorecardPerspective;
  kpiTitle: string;
  initiativeTitle: string | null;
  assignmentId: string | null;
  performance: ScorecardPerformanceDto | null;
  /** Self-evaluated performance shown alongside moderated values in the moderation portal. */
  selfPerformance?: ScorecardPerformanceDto | null;
};

export type ScorecardGridResponse = {
  level: "individual" | "department" | "corporate";
  fiscalYearId: string;
  userId?: string;
  departmentId?: string;
  targetUser?: {
    id: string;
    name: string;
    isActive: boolean;
    processingFrozen: boolean;
  };
  rows: ScorecardGridRowDto[];
};

const monthsToRecord = (months: number[]) => ({
  month1: months[0] ?? 0,
  month2: months[1] ?? 0,
  month3: months[2] ?? 0,
  month4: months[3] ?? 0,
  month5: months[4] ?? 0,
  month6: months[5] ?? 0,
  month7: months[6] ?? 0,
  month8: months[7] ?? 0,
  month9: months[8] ?? 0,
  month10: months[9] ?? 0,
  month11: months[10] ?? 0,
  month12: months[11] ?? 0
});

const buildPerformanceDto = (
  months: number[],
  measure: Measure,
  targetOutput: number,
  weight: number,
  scorecardId: string | null = null,
  departmentKpiId: string | null = null,
  status: string | null = null,
  readOnlyMonths = false,
  updatedAt: Date | null = null
): ScorecardPerformanceDto => {
  const metrics = computeScorecardMetrics(months, measure, targetOutput, weight);
  return {
    scorecardId,
    departmentKpiId,
    status,
    updatedAt: updatedAt?.toISOString() ?? null,
    ...monthsToRecord(months),
    ...metrics,
    readOnlyMonths
  };
};

export const redistributePerspectiveWeights = (
  rows: { id: string; perspective: BalancedScorecardPerspective; weight: number }[],
  perspectiveTargets: Record<BalancedScorecardPerspective, number> = DEPARTMENT_PERSPECTIVE_TARGETS
): Record<string, number> => {
  const byId: Record<string, number> = {};
  for (const perspective of PERSPECTIVE_ORDER) {
    const perspectiveRows = rows.filter((r) => r.perspective === perspective);
    if (perspectiveRows.length === 0) continue;
    const target = perspectiveTargets[perspective];
    const originalTotal = perspectiveRows.reduce((sum, row) => sum + Number(row.weight || 0), 0);
    if (originalTotal > 0) {
      let assigned = 0;
      perspectiveRows.forEach((row, index) => {
        const raw = (Number(row.weight || 0) / originalTotal) * target;
        const normalized = index === perspectiveRows.length - 1 ? target - assigned : Number(raw.toFixed(4));
        byId[row.id] = Number(normalized.toFixed(4));
        assigned += byId[row.id];
      });
    } else {
      const even = Number((target / perspectiveRows.length).toFixed(4));
      let assigned = 0;
      perspectiveRows.forEach((row, index) => {
        const normalized = index === perspectiveRows.length - 1 ? target - assigned : even;
        byId[row.id] = Number(normalized.toFixed(4));
        assigned += byId[row.id];
      });
    }
  }
  return byId;
};

const lineTitle = (corporateTitle: string, initiativeTitle?: string | null) =>
  initiativeTitle ? `${corporateTitle} — ${initiativeTitle}` : corporateTitle;

async function scorecardForAssignment(
  assignment: {
    id: string;
    departmentKpiId: string;
    fiscalYearId: string;
    scorecards: IndividualScorecardSelfAssessment[];
  },
  userId: string
): Promise<IndividualScorecardSelfAssessment | null> {
  const existing = assignment.scorecards[0];
  if (existing) return existing;
  return ensureViewerScorecardForKpiLine({
    departmentKpiId: assignment.departmentKpiId,
    fiscalYearId: assignment.fiscalYearId,
    viewerUserId: userId
  });
}

const normalizeFinancialMonths = (rows: Array<{ month: number; value: number }>) => {
  const monthMap = new Map<number, number>();
  for (const row of rows) {
    monthMap.set(row.month, row.value);
  }
  return Array.from({ length: 12 }, (_unused, idx) => monthMap.get(idx + 1) ?? 0);
};

const effectiveSelfWeight = (
  scorecard: IndividualScorecardSelfAssessment | null | undefined,
  assignmentWeight: number
): number => {
  if (!scorecard) return assignmentWeight;
  if (scorecard.weight > 0) return scorecard.weight;
  return assignmentWeight;
};

async function performanceFromIndividualScorecard(input: {
  departmentKpiId: string;
  measure: Measure;
  targetOutput: number;
  weight: number;
  scorecard?: IndividualScorecardSelfAssessment | null;
  readOnlyMonths?: boolean;
  useModeratedMonths?: boolean;
  moderatedFallbackToSelf?: boolean;
}): Promise<ScorecardPerformanceDto | null> {
  if (!input.scorecard) return null;
  const months = input.useModeratedMonths
    ? scorecardToModeratedMonths(input.scorecard, {
        fallbackToSelf: input.moderatedFallbackToSelf !== false
      })
    : scorecardToMonths(input.scorecard);
  const effectiveWeight = input.useModeratedMonths
    ? effectiveModeratedWeight(input.scorecard)
    : effectiveSelfWeight(input.scorecard, input.weight);
  return buildPerformanceDto(
    months,
    input.measure,
    input.targetOutput,
    effectiveWeight,
    input.scorecard.id,
    input.departmentKpiId,
    input.scorecard.status,
    input.readOnlyMonths ?? false,
    input.scorecard.updatedAt
  );
}

async function performanceFromDepartmentKpiLine(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  measure: Measure;
  targetOutput: number;
  weight: number;
}): Promise<ScorecardPerformanceDto> {
  const months = await rollupIndividualMonthsForDepartmentKpi(
    input.departmentKpiId,
    input.fiscalYearId,
    input.measure
  );
  return buildPerformanceDto(
    months,
    input.measure,
    input.targetOutput,
    input.weight,
    null,
    input.departmentKpiId
  );
}

async function rollupPerformance(input: {
  fiscalYearId: string;
  departmentKpiWhere: Prisma.DepartmentKPICascadedWhereInput;
  measure: Measure;
  targetOutput: number;
  weight: number;
  useCanonicalFinancialValues?: boolean;
  corporateKpiId?: string;
}): Promise<ScorecardPerformanceDto> {
  if (input.useCanonicalFinancialValues && input.corporateKpiId) {
    const fvs = await prisma.financialKPIValue.findMany({ where: { corporateKpiId: input.corporateKpiId } });
    const months = normalizeFinancialMonths(fvs);
    return buildPerformanceDto(months, input.measure, input.targetOutput, input.weight, null, null, null, true);
  }
  const months = await rollupIndividualMonths(input.fiscalYearId, input.departmentKpiWhere, input.measure);
  return buildPerformanceDto(months, input.measure, input.targetOutput, input.weight);
}

async function rollupModeratedPerformance(input: {
  fiscalYearId: string;
  departmentKpiWhere: Prisma.DepartmentKPICascadedWhereInput;
  measure: Measure;
  targetOutput: number;
  weight: number;
  useCanonicalFinancialValues?: boolean;
  corporateKpiId?: string;
}): Promise<ScorecardPerformanceDto> {
  if (input.useCanonicalFinancialValues && input.corporateKpiId) {
    const fvs = await prisma.financialKPIValue.findMany({ where: { corporateKpiId: input.corporateKpiId } });
    const months = normalizeFinancialMonths(fvs);
    return buildPerformanceDto(months, input.measure, input.targetOutput, input.weight, null, null, null, true);
  }
  const months = await rollupModeratedIndividualMonths(
    input.fiscalYearId,
    input.departmentKpiWhere,
    input.measure
  );
  return buildPerformanceDto(months, input.measure, input.targetOutput, input.weight, null, null, null, true);
}

async function parentPerformanceFromChildren(
  childPerformances: ScorecardPerformanceDto[],
  measure: Measure,
  targetOutput: number,
  weight: number
): Promise<ScorecardPerformanceDto | null> {
  if (childPerformances.length === 0) return null;
  const months = combineMonthSeries(
    childPerformances.map((p) => [
      p.month1, p.month2, p.month3, p.month4, p.month5, p.month6,
      p.month7, p.month8, p.month9, p.month10, p.month11, p.month12
    ]),
    measure
  );
  const dto = buildPerformanceDto(months, measure, targetOutput, weight);
  // The parent line must equal the sum of its child KPI lines, otherwise the
  // quadrant roll-ups disagree with the visible lines: recomputing achievement
  // on combined months only matches when every child shares the same
  // target-to-weight ratio.
  const sumChildren = (pick: (p: ScorecardPerformanceDto) => number) =>
    childPerformances.reduce((total, p) => total + (Number(pick(p)) || 0), 0);
  const achieveFromWeighted = (weightedScore: number) =>
    weight > 0 ? (weightedScore / weight) * 100 : 0;
  dto.q1Weighted = sumChildren((p) => p.q1Weighted);
  dto.q2Weighted = sumChildren((p) => p.q2Weighted);
  dto.q3Weighted = sumChildren((p) => p.q3Weighted);
  dto.q4Weighted = sumChildren((p) => p.q4Weighted);
  dto.cumulativeWeighted = sumChildren((p) => p.cumulativeWeighted);
  dto.q1Achieve = achieveFromWeighted(dto.q1Weighted);
  dto.q2Achieve = achieveFromWeighted(dto.q2Weighted);
  dto.q3Achieve = achieveFromWeighted(dto.q3Weighted);
  dto.q4Achieve = achieveFromWeighted(dto.q4Weighted);
  dto.cumulativeAchieve = achieveFromWeighted(dto.cumulativeWeighted);
  return dto;
}

export async function loadIndividualScorecardGrid(
  userId: string,
  fiscalYearId: string,
  options?: { performanceView?: IndividualGridPerformanceView }
): Promise<ScorecardGridResponse> {
  const performanceView = options?.performanceView ?? "self";
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { userId, fiscalYearId, isActive: true },
    include: {
      scorecards: true,
      departmentKpi: {
        include: {
          corporateKpi: { include: { initiatives: { orderBy: { sortOrder: "asc" } } } },
          department: true,
          initiative: true
        }
      }
    },
    orderBy: { departmentKpi: { corporateKpi: { no: "asc" } } }
  });

  const grouped = new Map<string, typeof assignments>();
  for (const row of assignments) {
    const corpId = row.departmentKpi.corporateKpiId;
    const existing = grouped.get(corpId) ?? [];
    grouped.set(corpId, [...existing, row]);
  }

  const rows: ScorecardGridRowDto[] = [];
  for (const [, group] of grouped) {
    const representative = group[0];
    const corp = representative.departmentKpi.corporateKpi;
    const realInitiativeList = realInitiativesForCorporate(corp, corp.initiatives);
    const realInitiativeIds = new Set(realInitiativeList.map((row) => row.id));
    const isStandaloneKpi = realInitiativeList.length === 0;
    const parentTarget = isStandaloneKpi
      ? group[0]?.targetOutput ?? 0
      : rollupInitiativeTargetOutputs(
          corp.measure,
          group
            .filter((assignment) => {
              const initiative = assignment.departmentKpi.initiative;
              return initiative && realInitiativeIds.has(initiative.id);
            })
            .map((assignment) => assignment.targetOutput)
        );

    const childPerformances: ScorecardPerformanceDto[] = [];
    let parentWeight = 0;
    for (const assignment of group) {
      if (!isStandaloneKpi) {
        const initiative = assignment.departmentKpi.initiative;
        if (!initiative || !realInitiativeIds.has(initiative.id)) {
          continue;
        }
      }
      const sc = await scorecardForAssignment(assignment, userId);
      const lineWeight = effectiveSelfWeight(sc, assignment.weight);
      parentWeight += lineWeight;
      const perf = await performanceFromIndividualScorecard({
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        weight: lineWeight,
        scorecard: sc,
        readOnlyMonths: performanceView === "moderated" || corp.useCanonicalFinancialValues,
        useModeratedMonths: performanceView !== "self",
        moderatedFallbackToSelf: performanceView !== "moderated"
      });
      if (perf) childPerformances.push(perf);
    }

    const standaloneAssignment = isStandaloneKpi ? group[0] : null;
    let parentPerformance: ScorecardPerformanceDto | null;
    let parentSelfPerformance: ScorecardPerformanceDto | null | undefined;
    if (isStandaloneKpi && standaloneAssignment) {
      const sc = await scorecardForAssignment(standaloneAssignment, userId);
      const standaloneWeight = effectiveSelfWeight(sc, standaloneAssignment.weight);
      parentWeight = standaloneWeight;
      const standaloneBase = {
        departmentKpiId: standaloneAssignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: standaloneAssignment.targetOutput,
        weight: standaloneWeight,
        scorecard: sc
      };
      if (performanceView === "moderation") {
        parentPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: true,
          readOnlyMonths: false
        });
      } else if (performanceView === "moderated") {
        parentPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: false,
          readOnlyMonths: true
        });
      } else if (performanceView === "check") {
        parentSelfPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          readOnlyMonths: true
        });
        parentPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: false,
          readOnlyMonths: true
        });
      } else {
        parentPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          readOnlyMonths: corp.useCanonicalFinancialValues
        });
      }
    } else {
      parentPerformance = await parentPerformanceFromChildren(
        childPerformances,
        corp.measure,
        parentTarget,
        parentWeight
      );
    }

    rows.push({
      rowKey: `parent::${corp.id}`,
      rowType: "parent",
      corporateKpiId: corp.id,
      initiativeId: null,
      departmentKpiId: standaloneAssignment?.departmentKpiId ?? null,
      no: corp.no,
      srNo: corp.srNo,
      strategicObjective: corp.strategicObjective,
      specificObjective: corp.specificObjective,
      department: representative.departmentKpi.department.name,
      measure: corp.measure,
      targetOutput: parentTarget,
      weight: parentWeight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: standaloneAssignment?.id ?? null,
      performance: parentPerformance,
      selfPerformance: parentSelfPerformance
    });

    if (isStandaloneKpi) {
      continue;
    }

    for (const assignment of group) {
      const initiative = assignment.departmentKpi.initiative;
      if (!initiative || !realInitiativeIds.has(initiative.id)) {
        continue;
      }
      const sc = await scorecardForAssignment(assignment, userId);
      const lineWeight = effectiveSelfWeight(sc, assignment.weight);
      const childBase = {
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        weight: lineWeight,
        scorecard: sc
      };

      let performance: ScorecardPerformanceDto | null = null;
      let selfPerformance: ScorecardPerformanceDto | null | undefined;

      if (performanceView === "moderation") {
        selfPerformance = await performanceFromIndividualScorecard({
          ...childBase,
          readOnlyMonths: true
        });
        performance = await performanceFromIndividualScorecard({
          ...childBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: true,
          readOnlyMonths: false
        });
      } else if (performanceView === "moderated") {
        performance = await performanceFromIndividualScorecard({
          ...childBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: false,
          readOnlyMonths: true
        });
      } else if (performanceView === "check") {
        selfPerformance = await performanceFromIndividualScorecard({
          ...childBase,
          readOnlyMonths: true
        });
        performance = await performanceFromIndividualScorecard({
          ...childBase,
          useModeratedMonths: true,
          moderatedFallbackToSelf: false,
          readOnlyMonths: true
        });
      } else {
        performance = await performanceFromIndividualScorecard({
          ...childBase,
          readOnlyMonths: corp.useCanonicalFinancialValues
        });
      }

      rows.push({
        rowKey: `child::${assignment.id}`,
        rowType: "child",
        corporateKpiId: corp.id,
        initiativeId: assignment.departmentKpi.corporateKpiInitiativeId,
        departmentKpiId: assignment.departmentKpiId,
        no: corp.no,
        srNo: corp.srNo,
        strategicObjective: corp.strategicObjective,
        specificObjective: corp.specificObjective,
        department: assignment.departmentKpi.department.name,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        weight: lineWeight,
        perspective: corp.perspective,
        kpiTitle: lineTitle(corp.title, initiative?.title),
        initiativeTitle: initiative?.title ?? null,
        assignmentId: assignment.id,
        performance,
        selfPerformance
      });
    }
  }

  rows.sort((a, b) => {
    if (a.no !== b.no) return a.no - b.no;
    if (a.rowType !== b.rowType) return a.rowType === "parent" ? -1 : 1;
    return (a.initiativeTitle ?? "").localeCompare(b.initiativeTitle ?? "");
  });

  const targetUserRow = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, isActive: true }
  });

  return {
    level: "individual",
    fiscalYearId,
    userId,
    targetUser: targetUserRow
      ? {
          id: targetUserRow.id,
          name: targetUserRow.name,
          isActive: targetUserRow.isActive,
          processingFrozen: targetUserRow.isActive === false
        }
      : undefined,
    rows
  };
}

export async function loadDepartmentScorecardGrid(
  departmentId: string,
  fiscalYearId: string
): Promise<ScorecardGridResponse> {
  const allDeptIds = await listDepartmentIdsForAll();
  const allKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      owningDepartment: true,
      applicableDepartments: true,
      initiatives: { orderBy: { sortOrder: "asc" }, include: { department: true } }
    },
    orderBy: { no: "asc" }
  });
  const filtered = allKpis.filter((k) =>
    corporateKpiAppliesToDepartment(
      { id: k.id, applicabilityScope: k.applicabilityScope, applicableDepartments: k.applicableDepartments },
      departmentId,
      allDeptIds
    )
  );
  const weightByKpiId = redistributePerspectiveWeights(
    filtered.map((k) => ({ id: k.id, perspective: k.perspective, weight: k.weight }))
  );

  const rows: ScorecardGridRowDto[] = [];
  for (const corp of filtered) {
    const weight = weightByKpiId[corp.id] ?? corp.weight;
    const deptName =
      corp.owningDepartment?.name ??
      corp.initiatives.find((i) => i.departmentId === departmentId)?.department?.name ??
      "—";

    const initiatives = corp.initiatives.filter(
      (i) => !i.departmentId || i.departmentId === departmentId
    );
    const displayInitiatives = realInitiativesForCorporate(corp, initiatives);

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const initiative of displayInitiatives) {
      const deptKpi = await prisma.departmentKPICascaded.findFirst({
        where: { corporateKpiId: corp.id, departmentId, corporateKpiInitiativeId: initiative.id }
      });
      if (!deptKpi) continue;
      const initiativeWeight = displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const perf = await performanceFromDepartmentKpiLine({
        departmentKpiId: deptKpi.id,
        fiscalYearId,
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      if (perf) childPerformances.push(perf);
    }

    let parentPerformance: ScorecardPerformanceDto | null;
    const parentTarget =
      displayInitiatives.length > 0
        ? rollupInitiativeTargetOutputs(
            corp.measure,
            displayInitiatives.map((initiative) => Number(initiative.targetOutput ?? 0))
          )
        : corp.targetOutput;
    if (displayInitiatives.length > 0) {
      parentPerformance = await parentPerformanceFromChildren(
        childPerformances,
        corp.measure,
        parentTarget,
        weight
      );
    } else {
      parentPerformance = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, departmentId },
        measure: corp.measure,
        targetOutput: corp.targetOutput,
        weight,
        useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
        corporateKpiId: corp.id
      });
    }

    rows.push({
      rowKey: `parent::${corp.id}`,
      rowType: "parent",
      corporateKpiId: corp.id,
      initiativeId: null,
      departmentKpiId: null,
      no: corp.no,
      srNo: corp.srNo,
      strategicObjective: corp.strategicObjective,
      specificObjective: corp.specificObjective,
      department: deptName,
      measure: corp.measure,
      targetOutput: parentTarget,
      weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of displayInitiatives) {
      const deptKpi = await prisma.departmentKPICascaded.findFirst({
        where: { corporateKpiId: corp.id, departmentId, corporateKpiInitiativeId: initiative.id }
      });
      const initiativeWeight = displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const performance = deptKpi
        ? await performanceFromDepartmentKpiLine({
            departmentKpiId: deptKpi.id,
            fiscalYearId,
            measure: corp.measure,
            targetOutput: initiative.targetOutput,
            weight: initiativeWeight
          })
        : buildPerformanceDto(Array(12).fill(0), corp.measure, initiative.targetOutput, initiativeWeight);

      rows.push({
        rowKey: `child::${corp.id}::${initiative.id}`,
        rowType: "child",
        corporateKpiId: corp.id,
        initiativeId: initiative.id,
        departmentKpiId: deptKpi?.id ?? null,
        no: corp.no,
        srNo: corp.srNo,
        strategicObjective: corp.strategicObjective,
        specificObjective: corp.specificObjective,
        department: initiative.department?.name ?? deptName,
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        perspective: corp.perspective,
        kpiTitle: lineTitle(corp.title, initiative.title),
        initiativeTitle: initiative.title,
        assignmentId: null,
        performance
      });
    }
  }

  return { level: "department", fiscalYearId, departmentId, rows };
}

export async function loadCorporateScorecardGrid(fiscalYearId: string): Promise<ScorecardGridResponse> {
  const allKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      owningDepartment: true,
      initiatives: { orderBy: { sortOrder: "asc" }, include: { department: true } }
    },
    orderBy: { no: "asc" }
  });

  const rows: ScorecardGridRowDto[] = [];
  for (const corp of allKpis) {
    const deptName = corp.owningDepartment?.name ?? "—";
    const initiatives = corp.initiatives;
    const displayInitiatives = realInitiativesForCorporate(corp, initiatives);

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const initiative of displayInitiatives) {
      const initiativeWeight = displayInitiatives.length > 0 ? corp.weight / displayInitiatives.length : corp.weight;
      const perf = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      childPerformances.push(perf);
    }

    const parentTarget =
      displayInitiatives.length > 0
        ? rollupInitiativeTargetOutputs(
            corp.measure,
            displayInitiatives.map((initiative) => Number(initiative.targetOutput ?? 0))
          )
        : corp.targetOutput;

    const parentPerformance =
      displayInitiatives.length > 0
        ? await parentPerformanceFromChildren(childPerformances, corp.measure, parentTarget, corp.weight)
        : await rollupPerformance({
            fiscalYearId,
            departmentKpiWhere: { corporateKpiId: corp.id },
            measure: corp.measure,
            targetOutput: corp.targetOutput,
            weight: corp.weight,
            useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
            corporateKpiId: corp.id
          });

    rows.push({
      rowKey: `parent::${corp.id}`,
      rowType: "parent",
      corporateKpiId: corp.id,
      initiativeId: null,
      departmentKpiId: null,
      no: corp.no,
      srNo: corp.srNo,
      strategicObjective: corp.strategicObjective,
      specificObjective: corp.specificObjective,
      department: deptName,
      measure: corp.measure,
      targetOutput: parentTarget,
      weight: corp.weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of displayInitiatives) {
      const initiativeWeight = displayInitiatives.length > 0 ? corp.weight / displayInitiatives.length : corp.weight;
      const performance = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      rows.push({
        rowKey: `child::${corp.id}::${initiative.id}`,
        rowType: "child",
        corporateKpiId: corp.id,
        initiativeId: initiative.id,
        departmentKpiId: null,
        no: corp.no,
        srNo: corp.srNo,
        strategicObjective: corp.strategicObjective,
        specificObjective: corp.specificObjective,
        department: initiative.department?.name ?? deptName,
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        perspective: corp.perspective,
        kpiTitle: lineTitle(corp.title, initiative.title),
        initiativeTitle: initiative.title,
        assignmentId: null,
        performance
      });
    }
  }

  return { level: "corporate", fiscalYearId, rows };
}

export type EmployeeKpiVariance = {
  groupKey: string;
  corporateKpiId: string;
  initiativeId: string | null;
  kpiNo: number;
  kpiTitle: string;
  perspective: BalancedScorecardPerspective;
  measure: Measure;
  employeeCount: number;
  minPeriodTotal: number;
  maxPeriodTotal: number;
  employees: Array<{
    userId: string;
    userName: string;
    periodTotal: number;
    monthsInView: number[];
  }>;
};

/** Detect KPI lines where assigned employees report different moderated monthly values. */
export async function collectEmployeeKpiVariances(
  fiscalYearId: string,
  view: ModerationVarianceView = "cumulative"
): Promise<EmployeeKpiVariance[]> {
  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: { fiscalYearId, isActive: true }
    },
    include: {
      individualKpi: {
        include: {
          user: true,
          departmentKpi: {
            include: {
              initiative: true,
              corporateKpi: true
            }
          }
        }
      }
    }
  });

  const byGroup = new Map<
    string,
    Array<{
      userId: string;
      userName: string;
      periodTotal: number;
      monthsInView: number[];
      measure: Measure;
      kpiNo: number;
      kpiTitle: string;
      perspective: BalancedScorecardPerspective;
      corporateKpiId: string;
      initiativeId: string | null;
    }>
  >();

  for (const row of scorecards) {
    if (!isPublishedModeratedScorecard(row)) continue;
    const corp = row.individualKpi.departmentKpi.corporateKpi;
    const initiative = row.individualKpi.departmentKpi.initiative;
    const initiativeId = row.individualKpi.departmentKpi.corporateKpiInitiativeId;
    const groupKey = `${corp.id}:${initiativeId ?? ""}`;
    const moderatedMonths = scorecardToModeratedMonths(row, { fallbackToSelf: false });
    const metrics = computeScorecardMetrics(
      moderatedMonths,
      corp.measure,
      row.targetOutput,
      effectiveModeratedWeight(row)
    );
    const monthsInView = monthsForVarianceView(moderatedMonths, view);
    const periodTotal = periodTotalForVarianceView(metrics, view);
    const list = byGroup.get(groupKey) ?? [];
    list.push({
      userId: row.individualKpi.userId,
      userName: row.individualKpi.user.name,
      periodTotal,
      monthsInView,
      measure: corp.measure,
      kpiNo: corp.no,
      kpiTitle: lineTitle(corp.title, initiative?.title),
      perspective: corp.perspective,
      corporateKpiId: corp.id,
      initiativeId
    });
    byGroup.set(groupKey, list);
  }

  const variances: EmployeeKpiVariance[] = [];
  for (const [groupKey, employees] of byGroup.entries()) {
    if (employees.length < 2) continue;
    const monthSeries = employees.map((employee) => employee.monthsInView);
    if (!hasModeratedMonthVariance(monthSeries)) continue;
    const periodTotals = employees.map((employee) => employee.periodTotal);
    const minPeriodTotal = Math.min(...periodTotals);
    const maxPeriodTotal = Math.max(...periodTotals);
    const first = employees[0]!;
    variances.push({
      groupKey,
      corporateKpiId: first.corporateKpiId,
      initiativeId: first.initiativeId,
      kpiNo: first.kpiNo,
      kpiTitle: first.kpiTitle,
      perspective: first.perspective,
      measure: first.measure,
      employeeCount: employees.length,
      minPeriodTotal: Number(minPeriodTotal.toFixed(4)),
      maxPeriodTotal: Number(maxPeriodTotal.toFixed(4)),
      employees: employees
        .map((employee) => ({
          userId: employee.userId,
          userName: employee.userName,
          periodTotal: Number(employee.periodTotal.toFixed(4)),
          monthsInView: employee.monthsInView.map((value) => Number(value.toFixed(4)))
        }))
        .sort((a, b) => a.userName.localeCompare(b.userName))
    });
  }

  return variances.sort((a, b) => a.kpiNo - b.kpiNo || a.kpiTitle.localeCompare(b.kpiTitle));
}

export type CorporateModeratedScorecardResponse = ScorecardGridResponse & {
  perspectiveTargets: Record<BalancedScorecardPerspective, number>;
  variances: EmployeeKpiVariance[];
  varianceView: "Q1" | "Q2" | "Q3" | "Q4" | "cumulative";
};

/** View-only corporate scorecard rolled up from published moderated employee performance. */
export async function loadCorporateModeratedScorecardGrid(
  fiscalYearId: string,
  options?: { varianceView?: "Q1" | "Q2" | "Q3" | "Q4" | "cumulative" }
): Promise<CorporateModeratedScorecardResponse> {
  const varianceView = options?.varianceView ?? "cumulative";
  const allKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      owningDepartment: true,
      initiatives: { orderBy: { sortOrder: "asc" }, include: { department: true } }
    },
    orderBy: { no: "asc" }
  });

  const weightByKpiId = redistributePerspectiveWeights(
    allKpis.map((k) => ({ id: k.id, perspective: k.perspective, weight: k.weight })),
    CORPORATE_MODERATED_PERSPECTIVE_TARGETS
  );

  const rows: ScorecardGridRowDto[] = [];
  for (const corp of allKpis) {
    const weight = weightByKpiId[corp.id] ?? corp.weight;
    const deptName = corp.owningDepartment?.name ?? "—";
    const initiatives = corp.initiatives;
    const displayInitiatives = realInitiativesForCorporate(corp, initiatives);

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const initiative of displayInitiatives) {
      const initiativeWeight = displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const perf = await rollupModeratedPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      childPerformances.push(perf);
    }

    const parentTarget =
      displayInitiatives.length > 0
        ? rollupInitiativeTargetOutputs(
            corp.measure,
            displayInitiatives.map((initiative) => Number(initiative.targetOutput ?? 0))
          )
        : corp.targetOutput;

    const parentPerformance =
      displayInitiatives.length > 0
        ? await parentPerformanceFromChildren(childPerformances, corp.measure, parentTarget, weight)
        : await rollupModeratedPerformance({
            fiscalYearId,
            departmentKpiWhere: { corporateKpiId: corp.id },
            measure: corp.measure,
            targetOutput: corp.targetOutput,
            weight,
            useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
            corporateKpiId: corp.id
          });

    rows.push({
      rowKey: `parent::${corp.id}`,
      rowType: "parent",
      corporateKpiId: corp.id,
      initiativeId: null,
      departmentKpiId: null,
      no: corp.no,
      srNo: corp.srNo,
      strategicObjective: corp.strategicObjective,
      specificObjective: corp.specificObjective,
      department: deptName,
      measure: corp.measure,
      targetOutput: parentTarget,
      weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of displayInitiatives) {
      const initiativeWeight = displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const performance = await rollupModeratedPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      rows.push({
        rowKey: `child::${corp.id}::${initiative.id}`,
        rowType: "child",
        corporateKpiId: corp.id,
        initiativeId: initiative.id,
        departmentKpiId: null,
        no: corp.no,
        srNo: corp.srNo,
        strategicObjective: corp.strategicObjective,
        specificObjective: corp.specificObjective,
        department: initiative.department?.name ?? deptName,
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        perspective: corp.perspective,
        kpiTitle: lineTitle(corp.title, initiative.title),
        initiativeTitle: initiative.title,
        assignmentId: null,
        performance
      });
    }
  }

  const variances = await collectEmployeeKpiVariances(fiscalYearId, varianceView);

  return {
    level: "corporate",
    fiscalYearId,
    rows,
    perspectiveTargets: { ...CORPORATE_MODERATED_PERSPECTIVE_TARGETS },
    variances,
    varianceView
  };
}
