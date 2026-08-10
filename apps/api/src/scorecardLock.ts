import type { Prisma } from "#prisma";
import { prisma } from "./prisma.js";

type QueryRawClient = Pick<Prisma.TransactionClient, "$queryRaw">;

/** Serialize concurrent writes on one scorecard row (PostgreSQL row lock). */
export async function lockScorecardForUpdate(tx: QueryRawClient, scorecardId: string) {
  await tx.$queryRaw`SELECT id FROM "IndividualScorecardSelfAssessment" WHERE id = ${scorecardId} FOR UPDATE`;
}

/** Serialize standards SSOT sync and fan-out for one department KPI line. */
export async function lockDepartmentKpiLineForUpdate(tx: QueryRawClient, departmentKpiId: string) {
  await tx.$queryRaw`SELECT id FROM "DepartmentKPICascaded" WHERE id = ${departmentKpiId} FOR UPDATE`;
}

export class GlobalPerformanceSyncAlreadyRunningError extends Error {
  readonly code = "GLOBAL_PERFORMANCE_SYNC_RUNNING" as const;

  constructor() {
    super("A global performance sync is already running for this fiscal year.");
    this.name = "GlobalPerformanceSyncAlreadyRunningError";
  }
}

/** Prevent overlapping dashboard/global sync runs for the same fiscal year. */
export async function withGlobalPerformanceSyncLock<T>(
  fiscalYearId: string,
  callback: () => Promise<T>
): Promise<T> {
  const lockRows = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(hashtext('global-performance-sync'), hashtext(${fiscalYearId})) AS locked
  `;
  if (!lockRows[0]?.locked) {
    throw new GlobalPerformanceSyncAlreadyRunningError();
  }
  try {
    return await callback();
  } finally {
    await prisma.$queryRaw`
      SELECT pg_advisory_unlock(hashtext('global-performance-sync'), hashtext(${fiscalYearId}))
    `;
  }
}
