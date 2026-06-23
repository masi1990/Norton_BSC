import { ScorecardStatus, type Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

type SnapshotSyncClient = Pick<Prisma.TransactionClient, "individualScorecardSelfAssessment"> | typeof prisma;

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
