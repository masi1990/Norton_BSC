import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** Serialize concurrent writes on one scorecard row (PostgreSQL row lock). */
export async function lockScorecardForUpdate(tx: Tx, scorecardId: string) {
  await tx.$queryRaw`SELECT id FROM "IndividualScorecardSelfAssessment" WHERE id = ${scorecardId} FOR UPDATE`;
}

/** Serialize standards SSOT sync and fan-out for one department KPI line. */
export async function lockDepartmentKpiLineForUpdate(tx: Tx, departmentKpiId: string) {
  await tx.$queryRaw`SELECT id FROM "DepartmentKPICascaded" WHERE id = ${departmentKpiId} FOR UPDATE`;
}
