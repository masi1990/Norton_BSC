import { ScorecardStatus } from "#prisma";
import { prisma } from "./prisma.js";
import { applyPlanWeightToScorecards } from "./scorecardSnapshotSync.js";

/** Mirror cascaded assignment weights onto scorecard rows (except Locked). */
export async function reconcileDraftPlanWeights(userId: string, fiscalYearId: string): Promise<number> {
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { userId, fiscalYearId, isActive: true },
    include: { scorecards: true }
  });

  let repaired = 0;
  await prisma.$transaction(async (tx) => {
    for (const assignment of assignments) {
      const scorecard = assignment.scorecards[0] ?? null;
      if (!scorecard || scorecard.status === ScorecardStatus.Locked) continue;
      if (Math.abs(scorecard.weight - assignment.weight) <= 0.0001) continue;

      await applyPlanWeightToScorecards(tx, {
        individualKpiIds: [assignment.id],
        weight: assignment.weight
      });
      repaired += 1;
    }
  });

  return repaired;
}
