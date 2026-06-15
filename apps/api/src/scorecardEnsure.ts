import { prisma } from "./prisma.js";

/** Ensure the viewer has a scorecard row for this KPI line so evidence can be stored. */
export async function ensureViewerScorecardForKpiLine(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  viewerUserId: string;
}) {
  const assignment = await prisma.individualKPICascaded.findFirst({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      userId: input.viewerUserId,
      isActive: true
    }
  });
  if (!assignment) return null;

  const existing = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { individualKpiId: assignment.id }
  });
  if (existing) return existing;

  return prisma.individualScorecardSelfAssessment.create({
    data: {
      individualKpiId: assignment.id,
      targetOutput: assignment.targetOutput,
      weight: assignment.weight
    }
  });
}
