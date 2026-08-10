import { ScorecardStatus, StaffScorecardTier, type BalancedScorecardPerspective, type Measure } from "#prisma";
import { prisma } from "./prisma.js";
import {
  redistributeIndividualAssignmentWeightsForTier,
  roundRedistributedWeightsForStorage
} from "./perspectiveWeightDistribution.js";
import { TIER_PERSPECTIVE_WEIGHTS } from "./staffTierPolicy.js";
import { syncAssignmentSnapshotsToScorecards, applyPlanWeightToScorecards } from "./scorecardSnapshotSync.js";
import {
  activePerspectivesFromRows,
  validateWeightDistributionHardLimits
} from "./staffTierPolicy.js";
import { sumWeightsByPerspective, totalLineWeight, effectiveSelfWeight } from "./scorecardWeights.js";
import { recalculateScorecardRow, scorecardToMonths } from "./sharedKpiPerformance.js";

type BalanceAssignmentRow = {
  id: string;
  weight: number;
  targetOutput: number;
  scorecards: { weight: number; status: import("#prisma").ScorecardStatus }[];
  departmentKpi: {
    corporateKpi: {
      perspective: BalancedScorecardPerspective;
      measure: Measure;
    };
  };
};

function effectiveAssignmentWeight(row: BalanceAssignmentRow): number {
  return effectiveSelfWeight(row.scorecards[0] ?? null, row.weight);
}

async function loadActiveAssignments(userId: string, fiscalYearId: string): Promise<BalanceAssignmentRow[]> {
  return prisma.individualKPICascaded.findMany({
    where: { userId, fiscalYearId, isActive: true },
    include: {
      scorecards: { select: { weight: true, status: true } },
      departmentKpi: { include: { corporateKpi: true } }
    }
  });
}

function assignmentNeedsBalance(
  rows: BalanceAssignmentRow[],
  tier: StaffScorecardTier
): boolean {
  const lineRows = rows.map((row) => ({
    perspective: row.departmentKpi.corporateKpi.perspective,
    weight: effectiveAssignmentWeight(row)
  }));
  const sums = sumWeightsByPerspective(lineRows);
  const total = lineRows.reduce((sum, row) => sum + row.weight, 0);
  const activePerspectives = activePerspectivesFromRows(lineRows);
  const hardLimits = validateWeightDistributionHardLimits(
    sums,
    total,
    tier,
    activePerspectives
  );
  return !hardLimits.ok;
}

async function persistBalancedWeights(
  existing: BalanceAssignmentRow[],
  tier: StaffScorecardTier
): Promise<number> {
  const perspectiveRows = existing.map((row) => ({
    id: row.id,
    perspective: row.departmentKpi.corporateKpi.perspective,
    weight: effectiveAssignmentWeight(row)
  }));
  const weightById = redistributeIndividualAssignmentWeightsForTier(tier, perspectiveRows);
  const storedWeights = roundRedistributedWeightsForStorage(
    perspectiveRows,
    weightById,
    TIER_PERSPECTIVE_WEIGHTS[tier]
  );

  const assignments = existing.map((row) => ({
    id: row.id,
    weight: storedWeights[row.id] ?? row.weight,
    targetOutput: row.targetOutput
  }));

  await prisma.$transaction(async (tx) => {
    for (const item of assignments) {
      await tx.individualKPICascaded.update({
        where: { id: item.id },
        data: { weight: item.weight }
      });
      const existingScorecard = await tx.individualScorecardSelfAssessment.findUnique({
        where: { individualKpiId: item.id }
      });
      if (!existingScorecard) {
        await tx.individualScorecardSelfAssessment.create({
          data: {
            individualKpiId: item.id,
            weight: item.weight,
            targetOutput: item.targetOutput
          }
        });
      } else {
        await applyPlanWeightToScorecards(tx, {
          individualKpiIds: [item.id],
          weight: item.weight,
          targetOutput: item.targetOutput
        });
      }
    }
  });

  for (const item of assignments) {
    const current = existing.find((row) => row.id === item.id);
    if (!current) continue;
    const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
      where: { individualKpiId: item.id }
    });
    if (!scorecard || scorecard.status === ScorecardStatus.Locked) continue;
    await recalculateScorecardRow(
      scorecard.id,
      scorecardToMonths(scorecard),
      current.departmentKpi.corporateKpi.measure,
      scorecard.status
    );
  }

  return assignments.length;
}

/** Rebalance individual assignment weights to the employee's tier when plan rows are still editable. */
export async function balanceIndividualAssignmentWeights(
  userId: string,
  fiscalYearId: string,
  tier: StaffScorecardTier,
  options?: { force?: boolean }
): Promise<{ balanced: boolean; updated: number; reason?: string }> {
  const existing = await loadActiveAssignments(userId, fiscalYearId);
  if (existing.length === 0) {
    return { balanced: false, updated: 0, reason: "no_assignments" };
  }

  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: { individualKpiId: { in: existing.map((row) => row.id) } },
    select: { individualKpiId: true, status: true }
  });
  const statusById = new Map(scorecards.map((row) => [row.individualKpiId, row.status]));

  if (!options?.force) {
    const hasNonDraft = existing.some((row) => {
      const status = statusById.get(row.id);
      return status != null && status !== ScorecardStatus.Draft;
    });
    if (hasNonDraft) {
      return { balanced: false, updated: 0, reason: "non_draft_scorecards" };
    }
    if (!assignmentNeedsBalance(existing, tier)) {
      return { balanced: false, updated: 0, reason: "already_valid" };
    }
  }

  const updated = await persistBalancedWeights(existing, tier);
  return { balanced: true, updated };
}

export async function maybeBalanceIndividualAssignmentWeights(
  userId: string,
  fiscalYearId: string
): Promise<{ balanced: boolean; updated: number }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { staffScorecardTier: true }
  });
  if (!user) return { balanced: false, updated: 0 };

  const existing = await loadActiveAssignments(userId, fiscalYearId);
  if (existing.length === 0) return { balanced: false, updated: 0 };
  if (!assignmentNeedsBalance(existing, user.staffScorecardTier)) {
    return { balanced: false, updated: 0 };
  }

  const result = await balanceIndividualAssignmentWeights(
    userId,
    fiscalYearId,
    user.staffScorecardTier,
    { force: true }
  );
  return { balanced: result.balanced, updated: result.updated };
}
