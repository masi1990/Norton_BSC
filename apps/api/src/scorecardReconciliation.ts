import { ScorecardStatus } from "@prisma/client";
import { prisma } from "./prisma.js";
import { recalculateScorecardRow } from "./sharedKpiPerformance.js";
import { deriveStandardsMonths } from "./standardsSync.js";

const MONTH_FIELDS = [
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

export type ScorecardSsotDriftKind = "standards_months" | "assignment_weight" | "assignment_target";

export type ScorecardSsotDrift = {
  kind: ScorecardSsotDriftKind;
  departmentKpiId: string;
  userId: string;
  userName: string;
  scorecardId: string;
  scorecardStatus: ScorecardStatus;
  kpiTitle: string;
  expected: number | number[];
  actual: number | number[];
};

export type ScorecardSsotReconciliationReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number };
  checkedAt: string;
  standardsLinesChecked: number;
  assigneesChecked: number;
  driftCount: number;
  drifts: ScorecardSsotDrift[];
};

function scorecardMonths(row: {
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
}): number[] {
  return MONTH_FIELDS.map((key) => Number(row[key]) || 0);
}

function monthsEqual(a: number[], b: number[], epsilon = 0.0001) {
  if (a.length !== b.length) return false;
  return a.every((value, index) => Math.abs(value - (b[index] ?? 0)) < epsilon);
}

export async function runScorecardSsotReconciliation(
  fiscalYearId: string
): Promise<ScorecardSsotReconciliationReport | null> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) return null;

  const assignments = await prisma.individualKPICascaded.findMany({
    where: {
      fiscalYearId,
      isActive: true,
      departmentKpi: { corporateKpi: { isStandardsKpi: true, standardsKpiKind: { not: null } } }
    },
    include: {
      user: { select: { id: true, name: true } },
      scorecards: true,
      departmentKpi: {
        include: {
          corporateKpi: true,
          initiative: true
        }
      }
    }
  });

  const byLine = new Map<string, typeof assignments>();
  for (const assignment of assignments) {
    const list = byLine.get(assignment.departmentKpiId) ?? [];
    list.push(assignment);
    byLine.set(assignment.departmentKpiId, list);
  }

  const drifts: ScorecardSsotDrift[] = [];
  let assigneesChecked = 0;

  for (const [departmentKpiId, lineAssignments] of byLine) {
    const corp = lineAssignments[0]!.departmentKpi.corporateKpi;
    const kind = corp.standardsKpiKind!;
    const projects = await prisma.standardsProjectProgress.findMany({
      where: { departmentKpiId, fiscalYearId }
    });
    const expectedMonths = deriveStandardsMonths(projects, kind, fiscalYear);
    const kpiTitle =
      lineAssignments[0]!.departmentKpi.initiative?.title != null
        ? `${corp.title} — ${lineAssignments[0]!.departmentKpi.initiative!.title}`
        : corp.title;

    for (const assignment of lineAssignments) {
      assigneesChecked += 1;
      const scorecard = assignment.scorecards[0];
      if (!scorecard) continue;

      const actualMonths = scorecardMonths(scorecard);
      if (!monthsEqual(actualMonths, expectedMonths)) {
        drifts.push({
          kind: "standards_months",
          departmentKpiId,
          userId: assignment.userId,
          userName: assignment.user.name,
          scorecardId: scorecard.id,
          scorecardStatus: scorecard.status,
          kpiTitle,
          expected: expectedMonths,
          actual: actualMonths
        });
      }

      if (scorecard.status !== ScorecardStatus.Draft) {
        if (Math.abs(scorecard.weight - assignment.weight) > 0.0001) {
          drifts.push({
            kind: "assignment_weight",
            departmentKpiId,
            userId: assignment.userId,
            userName: assignment.user.name,
            scorecardId: scorecard.id,
            scorecardStatus: scorecard.status,
            kpiTitle,
            expected: assignment.weight,
            actual: scorecard.weight
          });
        }
        if (Math.abs(scorecard.targetOutput - assignment.targetOutput) > 0.0001) {
          drifts.push({
            kind: "assignment_target",
            departmentKpiId,
            userId: assignment.userId,
            userName: assignment.user.name,
            scorecardId: scorecard.id,
            scorecardStatus: scorecard.status,
            kpiTitle,
            expected: assignment.targetOutput,
            actual: scorecard.targetOutput
          });
        }
      }
    }
  }

  return {
    fiscalYearId,
    fiscalYear: { id: fiscalYear.id, year: fiscalYear.year },
    checkedAt: new Date().toISOString(),
    standardsLinesChecked: byLine.size,
    assigneesChecked,
    driftCount: drifts.length,
    drifts
  };
}

export async function repairStandardsSsotDrift(input: {
  fiscalYearId: string;
  departmentKpiIds?: string[];
}): Promise<{ repairedLines: number; syncedScorecardIds: string[] }> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: input.fiscalYearId } });
  if (!fiscalYear) {
    return { repairedLines: 0, syncedScorecardIds: [] };
  }

  const report = await runScorecardSsotReconciliation(input.fiscalYearId);
  const monthDriftLines = new Set(
    (report?.drifts ?? [])
      .filter((row) => row.kind === "standards_months")
      .map((row) => row.departmentKpiId)
  );
  const targetLines =
    input.departmentKpiIds != null && input.departmentKpiIds.length > 0
      ? input.departmentKpiIds.filter((id) => monthDriftLines.has(id))
      : [...monthDriftLines];

  const syncedScorecardIds: string[] = [];
  for (const departmentKpiId of targetLines) {
    const departmentKpi = await prisma.departmentKPICascaded.findUnique({
      where: { id: departmentKpiId },
      include: { corporateKpi: true }
    });
    if (!departmentKpi?.corporateKpi.isStandardsKpi || !departmentKpi.corporateKpi.standardsKpiKind) {
      continue;
    }
    const corp = departmentKpi.corporateKpi;
    const result = await prisma.$transaction(async (tx) => {
      const projects = await tx.standardsProjectProgress.findMany({
        where: { departmentKpiId, fiscalYearId: input.fiscalYearId }
      });
      const months = deriveStandardsMonths(projects, corp.standardsKpiKind!, fiscalYear);
      const assignments = await tx.individualKPICascaded.findMany({
        where: { departmentKpiId, fiscalYearId: input.fiscalYearId, isActive: true },
        include: { scorecards: true }
      });
      const ids: string[] = [];
      for (const assignment of assignments) {
        const scorecard = assignment.scorecards[0];
        if (!scorecard || scorecard.status === ScorecardStatus.Locked) continue;
        const updated = await recalculateScorecardRow(
          scorecard.id,
          months,
          corp.measure,
          scorecard.status,
          { client: tx }
        );
        ids.push(updated.id);
      }
      return ids;
    });
    syncedScorecardIds.push(...result);
  }

  return { repairedLines: targetLines.length, syncedScorecardIds };
}
