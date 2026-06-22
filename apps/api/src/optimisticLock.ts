import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma.js";

export const CONFLICT_REFRESH_MESSAGE =
  "This record was updated elsewhere. Refresh the page and try again.";

export const expectedUpdatedAtSchema = z.string().min(1).optional();

export class OptimisticLockError extends Error {
  readonly code = "OPTIMISTIC_LOCK";

  constructor(message = CONFLICT_REFRESH_MESSAGE) {
    super(message);
    this.name = "OptimisticLockError";
  }
}

export const parseExpectedUpdatedAt = (value: string | undefined): Date | undefined => {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid expectedUpdatedAt");
  }
  return date;
};

type ScorecardUpdateData = Prisma.IndividualScorecardSelfAssessmentUpdateInput;

export async function updateScorecardIfCurrent(
  scorecardId: string,
  data: ScorecardUpdateData,
  expectedUpdatedAt?: Date
) {
  if (!expectedUpdatedAt) {
    return prisma.individualScorecardSelfAssessment.update({
      where: { id: scorecardId },
      data
    });
  }

  const result = await prisma.individualScorecardSelfAssessment.updateMany({
    where: { id: scorecardId, updatedAt: expectedUpdatedAt },
    data: data as Prisma.IndividualScorecardSelfAssessmentUpdateManyMutationInput
  });
  if (result.count === 0) {
    throw new OptimisticLockError();
  }
  return prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
    where: { id: scorecardId }
  });
}

export async function updateAssignmentIfCurrent(
  assignmentId: string,
  data: Prisma.IndividualKPICascadedUpdateInput,
  expectedUpdatedAt?: Date
) {
  if (!expectedUpdatedAt) {
    return prisma.individualKPICascaded.update({
      where: { id: assignmentId },
      data
    });
  }

  const result = await prisma.individualKPICascaded.updateMany({
    where: { id: assignmentId, updatedAt: expectedUpdatedAt },
    data: data as Prisma.IndividualKPICascadedUpdateManyMutationInput
  });
  if (result.count === 0) {
    throw new OptimisticLockError();
  }
  return prisma.individualKPICascaded.findUniqueOrThrow({
    where: { id: assignmentId }
  });
}

export async function upsertEvidenceNarrativeIfCurrent(
  scorecardId: string,
  payload: { summary: string; correctiveAction: string; timeline: string },
  expectedUpdatedAt?: Date
) {
  const existing = await prisma.evidenceNarrative.findUnique({ where: { scorecardId } });
  if (!existing) {
    return prisma.evidenceNarrative.create({
      data: { scorecardId, blockers: "", ...payload }
    });
  }

  if (!expectedUpdatedAt) {
    return prisma.evidenceNarrative.update({
      where: { scorecardId },
      data: { blockers: "", ...payload }
    });
  }

  const result = await prisma.evidenceNarrative.updateMany({
    where: { scorecardId, updatedAt: expectedUpdatedAt },
    data: { blockers: "", ...payload }
  });
  if (result.count === 0) {
    throw new OptimisticLockError();
  }
  return prisma.evidenceNarrative.findUniqueOrThrow({ where: { scorecardId } });
}

export async function upsertFinancialValueIfCurrent(
  corporateKpiId: string,
  month: number,
  value: number,
  expectedUpdatedAt?: Date
) {
  const existing = await prisma.financialKPIValue.findUnique({
    where: { corporateKpiId_month: { corporateKpiId, month } }
  });

  if (!existing) {
    return prisma.financialKPIValue.create({
      data: { corporateKpiId, month, value }
    });
  }

  if (!expectedUpdatedAt) {
    return prisma.financialKPIValue.update({
      where: { corporateKpiId_month: { corporateKpiId, month } },
      data: { value }
    });
  }

  const result = await prisma.financialKPIValue.updateMany({
    where: { corporateKpiId, month, updatedAt: expectedUpdatedAt },
    data: { value }
  });
  if (result.count === 0) {
    throw new OptimisticLockError();
  }
  return prisma.financialKPIValue.findUniqueOrThrow({
    where: { corporateKpiId_month: { corporateKpiId, month } }
  });
}
