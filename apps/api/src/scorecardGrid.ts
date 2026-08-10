import {
  BalancedScorecardPerspective,
  KpiAggregationMode,
  Measure,
  type IndividualScorecardSelfAssessment,
  type Prisma
} from "#prisma";
import { prisma } from "./prisma.js";
import type { KriStatus } from "./calculation.js";
import { corporateKpiAppliesToDepartment, listDepartmentIdsForAll, realInitiativesForCorporate } from "./kpiScope.js";
import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "./financialKpi.js";
import { ensureViewerScorecardForKpiLine } from "./scorecardEnsure.js";
import {
  combineMonthSeries,
  computeScorecardMetrics,
  effectiveModeratedWeight,
  isSharedOutcomeLine,
  monthsHaveEntries,
  OFFICIAL_PERFORMANCE_SIGNAL,
  resolveLineOwnerUserId,
  rollupDepartmentKpiMonths,
  scorecardMonthsReadOnly,
  rollupIndividualMonths,
  rollupIndividualMonthsForDepartmentKpi,
  scorecardToModeratedMonths,
  scorecardToMonths,
  achievementTargetFromAssignment,
  type LineMonthEntryContext,
  type PerformanceSignal,
  type RollupCorpKpiContext
} from "./sharedKpiPerformance.js";
import { redistributePerspectiveWeights } from "./perspectiveWeightDistribution.js";
import { effectiveSelfWeight } from "./scorecardWeights.js";
import { compareSrNoThenNo } from "./srNoSort.js";
import {
  ensureStandardsProcessOwnerForUserAssignments,
  resolveStandardsLineTcManagerUserId
} from "./standardsKpi.js";

function assignmentRowMeta(
  corp: {
    aggregationMode: KpiAggregationMode;
    isStandardsKpi: boolean;
    standardsKpiKind: string | null;
    technicalCommittee: { id: string; code: string; name: string } | null;
  },
  assignment?: { isProcessOwner: boolean }
) {
  const base = {
    aggregationMode: corp.aggregationMode,
    isProcessOwner: assignment?.isProcessOwner ?? false
  };
  if (!corp.isStandardsKpi) {
    return base;
  }
  return {
    ...base,
    isStandardsKpi: true,
    standardsKpiKind: corp.standardsKpiKind,
    technicalCommittee: corp.technicalCommittee
      ? { id: corp.technicalCommittee.id, code: corp.technicalCommittee.code, name: corp.technicalCommittee.name }
      : null
  };
}

function lineMonthEntryContext(
  corp: {
    ownerUserId?: string | null;
    technicalCommittee?: { tcManagerUserId?: string | null } | null;
    technicalCommitteeId?: string | null;
  },
  initiative:
    | {
        ownerUserId?: string | null;
        technicalCommittee?: { tcManagerUserId?: string | null } | null;
        technicalCommitteeId?: string | null;
      }
    | null
    | undefined,
  teamSize: number
): LineMonthEntryContext {
  return {
    lineOwnerUserId: resolveLineOwnerUserId(corp, initiative),
    tcManagerUserId: resolveStandardsLineTcManagerUserId(corp, initiative),
    teamSize
  };
}

async function loadLineTeamSizes(
  departmentKpiIds: string[],
  fiscalYearId: string
): Promise<Map<string, number>> {
  if (departmentKpiIds.length === 0) return new Map();
  const grouped = await prisma.individualKPICascaded.groupBy({
    by: ["departmentKpiId"],
    where: { departmentKpiId: { in: departmentKpiIds }, fiscalYearId, isActive: true },
    _count: { _all: true }
  });
  return new Map(grouped.map((row) => [row.departmentKpiId, row._count._all]));
}

function corpRollupContext(
  corp: {
    id: string;
    aggregationMode: KpiAggregationMode;
    measure: Measure;
    targetOutput: number;
    useCanonicalFinancialValues: boolean;
  },
  targetOutput = corp.targetOutput,
  corporateKpiInitiativeId?: string | null
): RollupCorpKpiContext {
  return {
    aggregationMode: corp.aggregationMode,
    measure: corp.measure,
    targetOutput,
    useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
    corporateKpiId: corp.id,
    corporateKpiInitiativeId
  };
}

export type ScorecardPerformanceDto = {
  scorecardId: string | null;
  departmentKpiId: string | null;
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
  kri: {
    q1: KriStatus;
    q2: KriStatus;
    q3: KriStatus;
    q4: KriStatus;
    cumulative: KriStatus;
  };
  readOnlyMonths?: boolean;
  pendingProcessOwner?: boolean;
  rollupSource?: string;
  version?: number;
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
  isStandardsKpi?: boolean;
  standardsKpiKind?: string | null;
  isProcessOwner?: boolean;
  technicalCommittee?: { id: string; code: string; name: string } | null;
  aggregationMode?: KpiAggregationMode;
};

export type ScorecardGridResponse = {
  level: "individual" | "department" | "corporate";
  fiscalYearId: string;
  performanceSignal?: PerformanceSignal;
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
  version?: number,
  achievementTargetOutput?: number
): ScorecardPerformanceDto => {
  const metrics = computeScorecardMetrics(
    months,
    measure,
    achievementTargetOutput ?? targetOutput,
    weight
  );
  return {
    scorecardId,
    departmentKpiId,
    status,
    ...monthsToRecord(months),
    ...metrics,
    readOnlyMonths,
    ...(version != null ? { version } : {})
  };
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

async function performanceFromIndividualScorecard(input: {
  departmentKpiId: string;
  measure: Measure;
  targetOutput: number;
  weight: number;
  scorecard?: IndividualScorecardSelfAssessment | null;
  readOnlyMonths?: boolean;
  useModeratedMonths?: boolean;
  moderatedFallbackToSelf?: boolean;
  achievementTargetOutput?: number;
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
    input.scorecard.version,
    input.achievementTargetOutput
  );
}

async function performanceFromDepartmentKpiLine(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  measure: Measure;
  targetOutput: number;
  weight: number;
  corp: RollupCorpKpiContext;
  signal?: PerformanceSignal;
}): Promise<ScorecardPerformanceDto> {
  const result = await rollupDepartmentKpiMonths(
    input.departmentKpiId,
    input.fiscalYearId,
    { ...input.corp, targetOutput: input.targetOutput },
    input.signal ?? "self"
  );
  const dto = buildPerformanceDto(
    result.months,
    input.measure,
    input.targetOutput,
    input.weight,
    null,
    input.departmentKpiId
  );
  if (result.pendingProcessOwner) dto.pendingProcessOwner = true;
  if (result.rollupSource) dto.rollupSource = result.rollupSource;
  return dto;
}

async function rollupPerformance(input: {
  fiscalYearId: string;
  departmentKpiWhere: Prisma.DepartmentKPICascadedWhereInput;
  measure: Measure;
  targetOutput: number;
  weight: number;
  useCanonicalFinancialValues?: boolean;
  corporateKpiId?: string;
  corporateKpiInitiativeId?: string | null;
  aggregationMode?: KpiAggregationMode;
  signal?: PerformanceSignal;
}): Promise<ScorecardPerformanceDto> {
  if (input.useCanonicalFinancialValues && input.corporateKpiId) {
    const months = input.corporateKpiInitiativeId
      ? await loadCanonicalFinancialMonths({
          corporateKpiId: input.corporateKpiId,
          corporateKpiInitiativeId: input.corporateKpiInitiativeId
        })
      : await loadCanonicalFinancialMonthsForCorporateKpi(input.corporateKpiId);
    if (monthsHaveEntries(months)) {
      const dto = buildPerformanceDto(months, input.measure, input.targetOutput, input.weight, null, null, null, true);
      dto.rollupSource = "canonical";
      return dto;
    }
  }
  const months = await rollupIndividualMonths(
    input.fiscalYearId,
    input.departmentKpiWhere,
    input.measure,
    input.signal ?? "self"
  );
  return buildPerformanceDto(months, input.measure, input.targetOutput, input.weight);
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
  // Weighted scores sum child lines (each capped at its own weight). Achievement %
  // stays on combined month totals vs the parent target so parent/child % align.
  const sumChildren = (pick: (p: ScorecardPerformanceDto) => number) =>
    childPerformances.reduce((total, p) => total + (Number(pick(p)) || 0), 0);
  dto.q1Weighted = sumChildren((p) => p.q1Weighted);
  dto.q2Weighted = sumChildren((p) => p.q2Weighted);
  dto.q3Weighted = sumChildren((p) => p.q3Weighted);
  dto.q4Weighted = sumChildren((p) => p.q4Weighted);
  dto.cumulativeWeighted = sumChildren((p) => p.cumulativeWeighted);
  return dto;
}

/** Parent annual target: DecomposedSum uses initiative (department line) targets, not assignee partitions. */
function resolveParentTargetForGroup(
  corp: { measure: Measure; aggregationMode: KpiAggregationMode; targetOutput: number },
  group: Array<{
    targetOutput: number;
    departmentKpiId: string;
    departmentKpi: { targetOutput: number; initiative?: { id: string } | null };
  }>,
  realInitiativeIds: Set<string>,
  isStandaloneKpi: boolean
): number {
  if (isStandaloneKpi) {
    const summed = group.reduce((sum, r) => sum + r.targetOutput, 0);
    return corp.measure === Measure.Percentage ? summed / group.length : summed;
  }
  if (corp.aggregationMode === KpiAggregationMode.DecomposedSum) {
    const seen = new Set<string>();
    let sum = 0;
    let count = 0;
    for (const row of group) {
      const initiative = row.departmentKpi.initiative;
      if (!initiative || !realInitiativeIds.has(initiative.id)) continue;
      if (seen.has(row.departmentKpiId)) continue;
      seen.add(row.departmentKpiId);
      sum += row.departmentKpi.targetOutput;
      count += 1;
    }
    if (count === 0) return corp.targetOutput;
    return corp.measure === Measure.Percentage ? sum / count : sum;
  }
  const summedTarget = group.reduce((sum, r) => sum + r.targetOutput, 0);
  return corp.measure === Measure.Percentage ? summedTarget / group.length : summedTarget;
}

export async function loadIndividualScorecardGrid(
  userId: string,
  fiscalYearId: string,
  options?: { performanceView?: IndividualGridPerformanceView }
): Promise<ScorecardGridResponse> {
  const performanceView = options?.performanceView ?? "self";
  /** Match moderation portal: fall back to self months except in strict official moderated view. */
  const useModeratedMonths = performanceView !== "self";
  const moderatedFallbackToSelf = performanceView !== "moderated";
  await ensureStandardsProcessOwnerForUserAssignments(userId, fiscalYearId);
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { userId, fiscalYearId, isActive: true },
    include: {
      scorecards: true,
      departmentKpi: {
        include: {
          corporateKpi: {
            include: {
              initiatives: { orderBy: { sortOrder: "asc" } },
              technicalCommittee: { select: { id: true, code: true, name: true, tcManagerUserId: true } }
            }
          },
          department: true,
          initiative: {
            include: {
              technicalCommittee: { select: { id: true, code: true, name: true, tcManagerUserId: true } }
            }
          }
        }
      }
    },
    orderBy: { departmentKpi: { corporateKpi: { no: "asc" } } }
  });

  const lineTeamSizes = await loadLineTeamSizes(
    [...new Set(assignments.map((row) => row.departmentKpiId))],
    fiscalYearId
  );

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
    const parentTarget = resolveParentTargetForGroup(corp, group, realInitiativeIds, isStandaloneKpi);

    const childPerformances: ScorecardPerformanceDto[] = [];
    const rolledUpDeptKpiIds = new Set<string>();
    let parentWeight = 0;
    for (const assignment of group) {
      if (!isStandaloneKpi) {
        const initiative = assignment.departmentKpi.initiative;
        if (!initiative || !realInitiativeIds.has(initiative.id)) {
          continue;
        }
        if (rolledUpDeptKpiIds.has(assignment.departmentKpiId)) {
          continue;
        }
        rolledUpDeptKpiIds.add(assignment.departmentKpiId);
      }
      const sc = await scorecardForAssignment(assignment, userId);
      const lineWeight = effectiveSelfWeight(sc, assignment.weight);
      parentWeight += lineWeight;
      const achievementTarget = achievementTargetFromAssignment({
        aggregationMode: corp.aggregationMode,
        departmentKpiTarget: assignment.departmentKpi.targetOutput,
        assignmentTarget: assignment.targetOutput,
        corporateKpiInitiativeId: assignment.departmentKpi.corporateKpiInitiativeId
      });
      const lineContext = lineMonthEntryContext(
        corp,
        assignment.departmentKpi.initiative,
        lineTeamSizes.get(assignment.departmentKpiId) ?? 1
      );
      const perf = await performanceFromIndividualScorecard({
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        achievementTargetOutput: achievementTarget,
        weight: lineWeight,
        scorecard: sc,
        readOnlyMonths:
          performanceView === "moderated" ||
          scorecardMonthsReadOnly(corp, assignment, lineContext),
        useModeratedMonths,
        moderatedFallbackToSelf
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
          moderatedFallbackToSelf,
          readOnlyMonths: true
        });
      } else {
        const standaloneContext = lineMonthEntryContext(
          corp,
          standaloneAssignment.departmentKpi.initiative,
          lineTeamSizes.get(standaloneAssignment.departmentKpiId) ?? 1
        );
        parentPerformance = await performanceFromIndividualScorecard({
          ...standaloneBase,
          readOnlyMonths: scorecardMonthsReadOnly(corp, standaloneAssignment, standaloneContext)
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
      selfPerformance: parentSelfPerformance,
      ...assignmentRowMeta(corp, standaloneAssignment ?? undefined)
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
      const achievementTarget = achievementTargetFromAssignment({
        aggregationMode: corp.aggregationMode,
        departmentKpiTarget: assignment.departmentKpi.targetOutput,
        assignmentTarget: assignment.targetOutput,
        corporateKpiInitiativeId: assignment.departmentKpi.corporateKpiInitiativeId
      });
      const childBase = {
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        achievementTargetOutput: achievementTarget,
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
          moderatedFallbackToSelf,
          readOnlyMonths: true
        });
      } else {
        const lineContext = lineMonthEntryContext(
          corp,
          initiative,
          lineTeamSizes.get(assignment.departmentKpiId) ?? 1
        );
        performance = await performanceFromIndividualScorecard({
          ...childBase,
          readOnlyMonths: scorecardMonthsReadOnly(corp, assignment, lineContext)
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
        targetOutput: achievementTarget,
        weight: lineWeight,
        perspective: corp.perspective,
        kpiTitle: lineTitle(corp.title, initiative?.title),
        initiativeTitle: initiative?.title ?? null,
        assignmentId: assignment.id,
        performance,
        selfPerformance,
        ...assignmentRowMeta(corp, assignment)
      });
    }
  }

  rows.sort((a, b) => {
    const bySrNo = compareSrNoThenNo(a, b);
    if (bySrNo !== 0) return bySrNo;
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
  fiscalYearId: string,
  signal: PerformanceSignal = OFFICIAL_PERFORMANCE_SIGNAL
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
        weight: initiativeWeight,
        corp: corpRollupContext(corp, initiative.targetOutput, initiative.id),
        signal
      });
      if (perf) childPerformances.push(perf);
    }

    let parentPerformance: ScorecardPerformanceDto | null;
    if (displayInitiatives.length > 0) {
      parentPerformance = await parentPerformanceFromChildren(
        childPerformances,
        corp.measure,
        corp.targetOutput,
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
        corporateKpiId: corp.id,
        aggregationMode: corp.aggregationMode,
        signal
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
      targetOutput: corp.targetOutput,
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
            weight: initiativeWeight,
            corp: corpRollupContext(corp, initiative.targetOutput, initiative.id),
            signal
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

  rows.sort((a, b) => {
    const bySrNo = compareSrNoThenNo(a, b);
    if (bySrNo !== 0) return bySrNo;
    if (a.rowType !== b.rowType) return a.rowType === "parent" ? -1 : 1;
    return (a.initiativeTitle ?? "").localeCompare(b.initiativeTitle ?? "");
  });

  return { level: "department", fiscalYearId, departmentId, performanceSignal: signal, rows };
}

export async function loadCorporateScorecardGrid(
  fiscalYearId: string,
  signal: PerformanceSignal = OFFICIAL_PERFORMANCE_SIGNAL
): Promise<ScorecardGridResponse> {
  const allKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      owningDepartment: true,
      initiatives: { orderBy: { sortOrder: "asc" }, include: { department: true } }
    },
    orderBy: { no: "asc" }
  });

  const weightByKpiId = redistributePerspectiveWeights(
    allKpis.map((k) => ({ id: k.id, perspective: k.perspective, weight: k.weight }))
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
      const perf = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
        corporateKpiId: corp.id,
        corporateKpiInitiativeId: initiative.id,
        aggregationMode: corp.aggregationMode,
        signal
      });
      childPerformances.push(perf);
    }

    const parentPerformance =
      displayInitiatives.length > 0
        ? await parentPerformanceFromChildren(childPerformances, corp.measure, corp.targetOutput, weight)
        : await rollupPerformance({
            fiscalYearId,
            departmentKpiWhere: { corporateKpiId: corp.id },
            measure: corp.measure,
            targetOutput: corp.targetOutput,
            weight,
            useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
            corporateKpiId: corp.id,
            aggregationMode: corp.aggregationMode,
            signal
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
      targetOutput: corp.targetOutput,
      weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of displayInitiatives) {
      const initiativeWeight = displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const performance = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
        corporateKpiId: corp.id,
        corporateKpiInitiativeId: initiative.id,
        aggregationMode: corp.aggregationMode,
        signal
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

  rows.sort((a, b) => {
    const bySrNo = compareSrNoThenNo(a, b);
    if (bySrNo !== 0) return bySrNo;
    if (a.rowType !== b.rowType) return a.rowType === "parent" ? -1 : 1;
    return (a.initiativeTitle ?? "").localeCompare(b.initiativeTitle ?? "");
  });

  return { level: "corporate", fiscalYearId, performanceSignal: signal, rows };
}
