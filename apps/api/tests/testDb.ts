import { prisma } from "../src/prisma.js";

/**
 * Wipes application data for isolated integration tests.
 *
 * OFF by default so `npm test` does not destroy manual dev / demo data in DATABASE_URL.
 * Use `npm run test:isolated` (sets TEST_WIPE_DB=1) when you need a clean slate.
 */
export async function maybeWipeTestDatabase() {
  if (process.env.TEST_WIPE_DB !== "1") {
    return;
  }

  await prisma.appNotification.deleteMany();
  await prisma.individualCardSignature.deleteMany();
  await prisma.preliminaryReviewComment.deleteMany();
  await prisma.preliminaryReview.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.reminderDispatchLog.deleteMany();
  await prisma.reminderSchedule.deleteMany();
  await prisma.reminderPreference.deleteMany();
  await prisma.evidenceArtifact.deleteMany();
  await prisma.evidenceNarrative.deleteMany();
  await prisma.individualScorecardSelfAssessment.deleteMany();
  await prisma.individualKPICascaded.deleteMany();
  await prisma.departmentKPICascaded.deleteMany();
  await prisma.corporateKpiInitiativeResponsibleUser.deleteMany();
  await prisma.corporateKpiInitiative.deleteMany();
  await prisma.corporateKpiRisk.deleteMany();
  await prisma.corporateKpiResponsibleUser.deleteMany();
  await prisma.corporateKpiApplicableDepartment.deleteMany();
  await prisma.financialKPIValue.deleteMany();
  await prisma.corporateKPI.deleteMany();
  await prisma.strategicKPI.deleteMany();
  await prisma.keyStrategicAction.deleteMany();
  await prisma.strategicOutcome.deleteMany();
  await prisma.strategicObjective.deleteMany();
  await prisma.goal.deleteMany();
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();
  await prisma.fiscalYear.deleteMany();
  await prisma.strategicPeriod.deleteMany();
  await prisma.role.deleteMany();
}
