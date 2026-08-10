import { ScorecardStatus, type Prisma } from "#prisma";
import { prisma } from "./prisma.js";

type SnapshotSyncClient = Pick<Prisma.TransactionClient, "individualScorecardSelfAssessment"> | typeof prisma;

type MigrationScorecardClient = Pick<
  Prisma.TransactionClient,
  | "individualScorecardSelfAssessment"
  | "evidenceArtifact"
  | "evidenceNarrative"
  | "preliminaryReview"
  | "preliminaryReviewComment"
>;

/** Plan-only scorecard shape — no Do/Check/Act performance, evidence, or moderation carry-over. */
export const cleanScorecardPerformanceFields = {
  status: ScorecardStatus.Draft,
  narrative: null,
  month1: 0,
  month2: 0,
  month3: 0,
  month4: 0,
  month5: 0,
  month6: 0,
  month7: 0,
  month8: 0,
  month9: 0,
  month10: 0,
  month11: 0,
  month12: 0,
  q1Total: 0,
  q2Total: 0,
  q3Total: 0,
  q4Total: 0,
  q1Achieve: 0,
  q2Achieve: 0,
  q3Achieve: 0,
  q4Achieve: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  cumulativeTotal: 0,
  cumulativeAchieve: 0,
  cumulativeWeighted: 0,
  moderatedWeight: 0,
  moderatedMonth1: 0,
  moderatedMonth2: 0,
  moderatedMonth3: 0,
  moderatedMonth4: 0,
  moderatedMonth5: 0,
  moderatedMonth6: 0,
  moderatedMonth7: 0,
  moderatedMonth8: 0,
  moderatedMonth9: 0,
  moderatedMonth10: 0,
  moderatedMonth11: 0,
  moderatedMonth12: 0,
  moderatedQ1Total: 0,
  moderatedQ2Total: 0,
  moderatedQ3Total: 0,
  moderatedQ4Total: 0,
  moderatedQ1Achieve: 0,
  moderatedQ2Achieve: 0,
  moderatedQ3Achieve: 0,
  moderatedQ4Achieve: 0,
  moderatedQ1Weighted: 0,
  moderatedQ2Weighted: 0,
  moderatedQ3Weighted: 0,
  moderatedQ4Weighted: 0,
  moderatedCumulativeTotal: 0,
  moderatedCumulativeAchieve: 0,
  moderatedCumulativeWeighted: 0,
  moderatedAt: null
};

async function purgeScorecardOperationalData(client: MigrationScorecardClient, scorecardId: string) {
  await client.evidenceArtifact.deleteMany({ where: { scorecardId } });
  await client.evidenceNarrative.deleteMany({ where: { scorecardId } });
  const reviews = await client.preliminaryReview.findMany({
    where: { scorecardId },
    select: { id: true }
  });
  if (reviews.length > 0) {
    await client.preliminaryReviewComment.deleteMany({
      where: { reviewId: { in: reviews.map((row) => row.id) } }
    });
    await client.preliminaryReview.deleteMany({ where: { scorecardId } });
  }
}

/** Fiscal-year migration: create a Draft plan scorecard without Do/Check/Act data from the source year. */
export async function ensureCleanMigrationScorecard(
  client: MigrationScorecardClient,
  input: { individualKpiId: string; targetOutput: number; weight: number }
) {
  const existing = await client.individualScorecardSelfAssessment.findUnique({
    where: { individualKpiId: input.individualKpiId },
    select: { id: true, status: true }
  });

  if (!existing) {
    await client.individualScorecardSelfAssessment.create({
      data: {
        individualKpiId: input.individualKpiId,
        targetOutput: input.targetOutput,
        weight: input.weight,
        ...cleanScorecardPerformanceFields
      }
    });
    return;
  }

  if (existing.status === ScorecardStatus.Locked) return;

  await purgeScorecardOperationalData(client, existing.id);
  await client.individualScorecardSelfAssessment.update({
    where: { id: existing.id },
    data: {
      targetOutput: input.targetOutput,
      weight: input.weight,
      ...cleanScorecardPerformanceFields,
      moderatedBy: { disconnect: true }
    }
  });
}

/** Sync assignment weight/target onto linked scorecards only while still in Draft (Migration D). */
export async function syncAssignmentSnapshotsToScorecards(
  client: SnapshotSyncClient,
  input: {
    individualKpiIds: string[];
    weight?: number;
    targetOutput?: number;
  }
) {
  if (input.individualKpiIds.length === 0) return { updated: 0 };
  const data: { weight?: number; targetOutput?: number } = {};
  if (input.weight !== undefined) data.weight = input.weight;
  if (input.targetOutput !== undefined) data.targetOutput = input.targetOutput;
  if (Object.keys(data).length === 0) return { updated: 0 };

  const result = await client.individualScorecardSelfAssessment.updateMany({
    where: {
      individualKpiId: { in: input.individualKpiIds },
      status: ScorecardStatus.Draft
    },
    data
  });
  return { updated: result.count };
}

/** Apply plan-phase weight/target onto scorecard rows (every status except Locked). */
export async function applyPlanWeightToScorecards(
  client: SnapshotSyncClient,
  input: {
    individualKpiIds: string[];
    weight?: number;
    targetOutput?: number;
  }
) {
  if (input.individualKpiIds.length === 0) return { updated: 0 };
  const data: { weight?: number; targetOutput?: number } = {};
  if (input.weight !== undefined) data.weight = input.weight;
  if (input.targetOutput !== undefined) data.targetOutput = input.targetOutput;
  if (Object.keys(data).length === 0) return { updated: 0 };

  const result = await client.individualScorecardSelfAssessment.updateMany({
    where: {
      individualKpiId: { in: input.individualKpiIds },
      status: { not: ScorecardStatus.Locked }
    },
    data
  });
  return { updated: result.count };
}

/** Create a scorecard row or sync Draft snapshots from the cascaded assignment — never overwrite signed weights. */
export async function ensureScorecardSnapshotForAssignment(
  client: SnapshotSyncClient,
  input: { individualKpiId: string; targetOutput: number; weight: number }
) {
  const existing = await client.individualScorecardSelfAssessment.findUnique({
    where: { individualKpiId: input.individualKpiId }
  });
  if (!existing) {
    await client.individualScorecardSelfAssessment.create({
      data: {
        individualKpiId: input.individualKpiId,
        targetOutput: input.targetOutput,
        weight: input.weight
      }
    });
    return;
  }
  await syncAssignmentSnapshotsToScorecards(client, {
    individualKpiIds: [input.individualKpiId],
    targetOutput: input.targetOutput,
    weight: input.weight
  });
}
