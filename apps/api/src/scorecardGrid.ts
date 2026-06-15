import {
  BalancedScorecardPerspective,
  Measure,
  type IndividualScorecardSelfAssessment,
  type Prisma
} from "@prisma/client";
import { prisma } from "./prisma.js";
import type { KriStatus } from "./calculation.js";
import { corporateKpiAppliesToDepartment, listDepartmentIdsForAll } from "./kpiScope.js";
import {
  combineMonthSeries,
  computeScorecardMetrics,
  effectiveModeratedWeight,
  rollupIndividualMonths,
  rollupIndividualMonthsForDepartmentKpi,
  scorecardToModeratedMonths,
  scorecardToMonths
} from "./sharedKpiPerformance.js";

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
  readOnlyMonths = false
): ScorecardPerformanceDto => {
  const metrics = computeScorecardMetrics(months, measure, targetOutput, weight);
  return {
    scorecardId,
    departmentKpiId,
    status,
    ...monthsToRecord(months),
    ...metrics,
    readOnlyMonths
  };
};

const redistributePerspectiveWeights = (
  rows: { id: string; perspective: BalancedScorecardPerspective; weight: number }[]
): Record<string, number> => {
  const byId: Record<string, number> = {};
  for (const perspective of PERSPECTIVE_ORDER) {
    const perspectiveRows = rows.filter((r) => r.perspective === perspective);
    if (perspectiveRows.length === 0) continue;
    const target = DEPARTMENT_PERSPECTIVE_TARGETS[perspective];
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
}): Promise<ScorecardPerformanceDto | null> {
  if (!input.scorecard) return null;
  const months = input.useModeratedMonths
    ? scorecardToModeratedMonths(input.scorecard, {
        fallbackToSelf: input.moderatedFallbackToSelf !== false
      })
    : scorecardToMonths(input.scorecard);
  const effectiveWeight = input.useModeratedMonths
    ? effectiveModeratedWeight(input.scorecard)
    : input.weight;
  return buildPerformanceDto(
    months,
    input.measure,
    input.targetOutput,
    effectiveWeight,
    input.scorecard.id,
    input.departmentKpiId,
    input.scorecard.status,
    input.readOnlyMonths ?? false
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
          corporateKpi: true,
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
    const parentWeight = group.reduce((sum, r) => sum + r.weight, 0);
    // Percentage child months are averaged when combined, so the parent target
    // must be the average of child targets, not the sum.
    const summedTarget = group.reduce((sum, r) => sum + r.targetOutput, 0);
    const parentTarget =
      corp.measure === Measure.Percentage ? summedTarget / group.length : summedTarget;

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const assignment of group) {
      const sc = assignment.scorecards[0];
      const useModeratedMonths = performanceView !== "self";
      const perf = await performanceFromIndividualScorecard({
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        weight: assignment.weight,
        scorecard: sc,
        readOnlyMonths: performanceView === "moderated" || corp.useCanonicalFinancialValues,
        useModeratedMonths,
        moderatedFallbackToSelf: performanceView !== "moderated"
      });
      if (perf) childPerformances.push(perf);
    }

    const parentPerformance = await parentPerformanceFromChildren(
      childPerformances,
      corp.measure,
      parentTarget,
      parentWeight
    );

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
      department: representative.departmentKpi.department.name,
      measure: corp.measure,
      targetOutput: parentTarget,
      weight: parentWeight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const assignment of group) {
      const initiative = assignment.departmentKpi.initiative;
      const sc = assignment.scorecards[0];
      const childBase = {
        departmentKpiId: assignment.departmentKpiId,
        measure: corp.measure,
        targetOutput: assignment.targetOutput,
        weight: assignment.weight,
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
        weight: assignment.weight,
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

  return { level: "individual", fiscalYearId, userId, rows };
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

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const initiative of initiatives) {
      const deptKpi = await prisma.departmentKPICascaded.findFirst({
        where: { corporateKpiId: corp.id, departmentId, corporateKpiInitiativeId: initiative.id }
      });
      if (!deptKpi) continue;
      const initiativeWeight = initiatives.length > 0 ? weight / initiatives.length : weight;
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
    if (initiatives.length > 0) {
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
      targetOutput: corp.targetOutput,
      weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of initiatives) {
      const deptKpi = await prisma.departmentKPICascaded.findFirst({
        where: { corporateKpiId: corp.id, departmentId, corporateKpiInitiativeId: initiative.id }
      });
      const initiativeWeight = initiatives.length > 0 ? weight / initiatives.length : weight;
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

    const childPerformances: ScorecardPerformanceDto[] = [];
    for (const initiative of initiatives) {
      const initiativeWeight = initiatives.length > 0 ? corp.weight / initiatives.length : corp.weight;
      const perf = await rollupPerformance({
        fiscalYearId,
        departmentKpiWhere: { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight
      });
      childPerformances.push(perf);
    }

    const parentPerformance =
      initiatives.length > 0
        ? await parentPerformanceFromChildren(childPerformances, corp.measure, corp.targetOutput, corp.weight)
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
      targetOutput: corp.targetOutput,
      weight: corp.weight,
      perspective: corp.perspective,
      kpiTitle: corp.title,
      initiativeTitle: null,
      assignmentId: null,
      performance: parentPerformance
    });

    for (const initiative of initiatives) {
      const initiativeWeight = initiatives.length > 0 ? corp.weight / initiatives.length : corp.weight;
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
