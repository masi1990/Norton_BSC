import { KpiAggregationMode, Measure, ScorecardStatus } from "#prisma";
import { capPercentageMeasureValue } from "./calculation.js";
import { prisma } from "./prisma.js";
import {
  recalculateModeratedScorecardRow,
  recalculateScorecardRow,
  scorecardToModeratedMonths,
  scorecardToMonths
} from "./sharedKpiPerformance.js";

const roundTarget = (value: number): number => Number(value.toFixed(4));

const capTargetForMeasure = (measure: Measure, targetOutput: number): number =>
  measure === Measure.Percentage ? capPercentageMeasureValue(targetOutput) : roundTarget(targetOutput);

/** Resolve per-assignee targets when a department line parent target changes. */
export function resolveAssigneeTargetOutputs(
  aggregationMode: KpiAggregationMode,
  assignments: Array<{ id: string; targetOutput: number }>,
  parentTarget: number,
  measure: Measure
): Map<string, number> {
  const cappedParent = capTargetForMeasure(measure, parentTarget);
  const result = new Map<string, number>();
  if (assignments.length === 0) return result;

  if (aggregationMode === KpiAggregationMode.DecomposedSum && assignments.length > 1) {
    const oldSum = assignments.reduce((sum, row) => sum + row.targetOutput, 0);
    if (oldSum <= 0) {
      const each = cappedParent / assignments.length;
      for (const row of assignments) {
        result.set(row.id, capTargetForMeasure(measure, each));
      }
      return result;
    }
    for (const row of assignments) {
      result.set(row.id, capTargetForMeasure(measure, (row.targetOutput / oldSum) * cappedParent));
    }
    return result;
  }

  for (const row of assignments) {
    result.set(row.id, cappedParent);
  }
  return result;
}

async function recalculateScorecardAfterTargetChange(
  scorecardId: string,
  measure: Measure,
  status: ScorecardStatus
): Promise<void> {
  const scorecard = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
    where: { id: scorecardId }
  });
  if (status === ScorecardStatus.Locked) return;

  await recalculateScorecardRow(
    scorecardId,
    scorecardToMonths(scorecard),
    measure,
    status
  );

  if (status === ScorecardStatus.Moderated || status === ScorecardStatus.Approved) {
    await recalculateModeratedScorecardRow(
      scorecardId,
      scorecardToModeratedMonths(scorecard),
      measure,
      status
    );
  }
}

/**
 * Push department-line targets down to individual assignments and linked scorecards,
 * then recalculate derived quarter/cumulative metrics.
 */
export async function syncIndividualTargetsFromCorporateKpi(corporateKpiId: string): Promise<{
  assignmentsUpdated: number;
  scorecardsRecalculated: number;
}> {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    select: { id: true, fiscalYearId: true, measure: true, aggregationMode: true }
  });
  if (!corporate) {
    return { assignmentsUpdated: 0, scorecardsRecalculated: 0 };
  }

  const departmentRows = await prisma.departmentKPICascaded.findMany({
    where: { corporateKpiId },
    select: { id: true, targetOutput: true }
  });

  let assignmentsUpdated = 0;
  let scorecardsRecalculated = 0;

  for (const departmentRow of departmentRows) {
    const assignments = await prisma.individualKPICascaded.findMany({
      where: {
        departmentKpiId: departmentRow.id,
        fiscalYearId: corporate.fiscalYearId,
        isActive: true
      },
      include: { scorecards: true }
    });
    if (assignments.length === 0) continue;

    const nextTargets = resolveAssigneeTargetOutputs(
      corporate.aggregationMode,
      assignments.map((row) => ({ id: row.id, targetOutput: row.targetOutput })),
      Number(departmentRow.targetOutput),
      corporate.measure
    );

    for (const assignment of assignments) {
      const nextTarget = nextTargets.get(assignment.id);
      if (nextTarget === undefined) continue;

      const targetChanged = nextTarget !== assignment.targetOutput;
      if (targetChanged) {
        await prisma.individualKPICascaded.update({
          where: { id: assignment.id },
          data: { targetOutput: nextTarget }
        });
        assignmentsUpdated += 1;
      }

      const scorecard = assignment.scorecards[0];
      if (!scorecard || scorecard.status === ScorecardStatus.Locked) continue;

      const scorecardTargetChanged = targetChanged || scorecard.targetOutput !== nextTarget;
      if (!scorecardTargetChanged) continue;

      await prisma.individualScorecardSelfAssessment.update({
        where: { id: scorecard.id },
        data: { targetOutput: nextTarget }
      });

      await recalculateScorecardAfterTargetChange(
        scorecard.id,
        corporate.measure,
        scorecard.status
      );
      scorecardsRecalculated += 1;
    }
  }

  return { assignmentsUpdated, scorecardsRecalculated };
}
