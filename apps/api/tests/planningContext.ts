import request from "supertest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";

export const testSuffix = () => randomUUID().slice(0, 8);

type RequestHeaders = Record<string, string>;

export async function ensureRole(name: string, headers: RequestHeaders) {
  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) return existing;
  const created = await request(app).post("/api/ref/roles").set(headers).send({ name });
  if (created.status !== 201) {
    throw new Error(`ensureRole failed: ${created.status} ${JSON.stringify(created.body)}`);
  }
  return created.body as { id: string; name: string };
}

export async function createTestDepartment(namePrefix: string, headers: RequestHeaders) {
  const created = await request(app)
    .post("/api/ref/departments")
    .set(headers)
    .send({ name: `${namePrefix}-${testSuffix()}` });
  if (created.status !== 201) {
    throw new Error(`createTestDepartment failed: ${created.status} ${JSON.stringify(created.body)}`);
  }
  return created.body as { id: string; name: string };
}

export async function createTestUser(headers: RequestHeaders, roleId: string, namePrefix: string) {
  const slug =
    namePrefix
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "user";
  const created = await request(app)
    .post("/api/ref/users")
    .set(headers)
    .send({
      email: `${slug}-${testSuffix()}@example.com`,
      name: namePrefix,
      roleId
    });
  if (created.status !== 201) {
    throw new Error(`createTestUser failed: ${created.status} ${JSON.stringify(created.body)}`);
  }
  return created.body as { id: string; email: string; name: string };
}

export type ActivePlanningSnapshot = {
  periodId: string;
  fiscalYearId: string;
};

/** Remember production active period/FY before tests mutate the single-active slot. */
export async function captureActivePlanningSnapshot(): Promise<ActivePlanningSnapshot | null> {
  if (process.env.TEST_WIPE_DB === "1") return null;
  const period = await prisma.strategicPeriod.findFirst({ where: { isActive: true } });
  const fiscalYear = await prisma.fiscalYear.findFirst({ where: { isActive: true } });
  if (!period || !fiscalYear) return null;
  return { periodId: period.id, fiscalYearId: fiscalYear.id };
}

/** Restore the active period/FY after a test borrowed the single-active slot. */
export async function restoreActivePlanningSnapshot(snapshot: ActivePlanningSnapshot | null) {
  if (!snapshot || process.env.TEST_WIPE_DB === "1") return;
  await prisma.strategicPeriod.updateMany({ where: { isActive: true }, data: { isActive: false } });
  await prisma.fiscalYear.updateMany({ where: { isActive: true }, data: { isActive: false } });
  await prisma.strategicPeriod.update({ where: { id: snapshot.periodId }, data: { isActive: true } });
  await prisma.fiscalYear.update({ where: { id: snapshot.fiscalYearId }, data: { isActive: true } });
}

/**
 * Creates an inactive strategic period with unique year range (safe on shared DB).
 */
export async function createUniqueStrategicPeriod(namePrefix: string, headers: RequestHeaders) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const startYear = 3000 + Math.floor(Math.random() * 10000);
    const endYear = startYear + 4;
    const res = await request(app)
      .post("/api/ref/strategic-periods")
      .set(headers)
      .send({
        name: `${namePrefix}-${testSuffix()}`,
        startYear,
        endYear,
        startMonth: 7,
        endMonth: 6,
        isActive: false
      });
    if (res.status === 201) {
      return { ...res.body, startYear, endYear } as {
        id: string;
        startYear: number;
        endYear: number;
      };
    }
    if (res.status === 409) continue;
    throw new Error(
      `createUniqueStrategicPeriod failed: ${res.status} ${JSON.stringify(res.body)}`
    );
  }
  throw new Error("Could not create a unique strategic period for test");
}

/**
 * Creates fiscal year without triggering single-active enforcement (isActive: false).
 */
export async function createTestFiscalYear(
  strategicPeriodId: string,
  year: number,
  headers: RequestHeaders
) {
  const res = await request(app)
    .post("/api/ref/fiscal-years")
    .set(headers)
    .send({ year, strategicPeriodId, isActive: false });
  if (res.status !== 201) {
    throw new Error(`createTestFiscalYear failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body as { id: string; year: number };
}

/**
 * Activates test planning rows (DB allows only one active period and one active FY).
 */
export async function activateTestPlanningLine(strategicPeriodId: string, fiscalYearId: string) {
  await prisma.strategicPeriod.updateMany({ where: { isActive: true }, data: { isActive: false } });
  await prisma.fiscalYear.updateMany({ where: { isActive: true }, data: { isActive: false } });
  await prisma.strategicPeriod.update({ where: { id: strategicPeriodId }, data: { isActive: true } });
  await prisma.fiscalYear.update({ where: { id: fiscalYearId }, data: { isActive: true } });
}

/**
 * Full planning context for KPI/scorecard integration tests on a shared live database.
 */
export async function createActiveTestPlanningContext(
  namePrefix: string,
  headers: RequestHeaders
) {
  const period = await createUniqueStrategicPeriod(namePrefix, headers);
  const managerHeaders = { ...headers, "x-user-role": "Manager" };
  const fiscalYear = await createTestFiscalYear(
    period.id,
    period.startYear + 1,
    managerHeaders
  );
  await activateTestPlanningLine(period.id, fiscalYear.id);
  return {
    periodId: period.id,
    fiscalYearId: fiscalYear.id,
    fiscalYear: fiscalYear.year,
    startYear: period.startYear,
    endYear: period.endYear
  };
}
