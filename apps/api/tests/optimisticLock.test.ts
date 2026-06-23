import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { maybeWipeTestDatabase } from "./testDb.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
  "x-user-role": "SystemAdmin"
};

const managerHeaders = { ...adminHeaders, "x-user-role": "Manager" as const };

async function activeFiscalYearId() {
  const fy = await prisma.fiscalYear.findFirst({
    where: { isActive: true, strategicPeriod: { isActive: true } },
    orderBy: { year: "desc" }
  });
  if (!fy) {
    throw new Error("No active fiscal year in database — create one for optimistic lock tests");
  }
  return fy.id;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("scorecard optimistic locking", () => {
  async function seedScorecardFixture() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Lock-Dept-${suffix}` });

    const manager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `lock-mgr-${suffix}@test.local`,
        name: "Lock Manager",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    expect(manager.status).toBe(201);

    const employee = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `lock-emp-${suffix}@test.local`,
        name: "Lock Employee",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });
    expect(employee.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Lock KPI ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Lock KPI ${suffix}`,
        measure: "Number",
        targetOutput: 100,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id]
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Line ${suffix}`,
        responsibleUserIds: [employee.body.id]
      });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: employee.body.id, fiscalYearId } }
    });

    return { fiscalYearId, employee, manager, scorecard };
  }

  const employeeHeaders = (userId: string) => ({
    "x-user-id": userId,
    "x-user-role": "Employee" as const
  });

  const managerHeadersFor = (userId: string) => ({
    "x-user-id": userId,
    "x-user-role": "Manager" as const
  });

  it("returns version on individual grid rows", async () => {
    const { fiscalYearId, employee } = await seedScorecardFixture();

    const res = await request(app)
      .get(
        `/api/scorecards/grid?level=individual&fiscalYearId=${fiscalYearId}&userId=${employee.body.id}`
      )
      .set(employeeHeaders(employee.body.id));

    expect(res.status).toBe(200);
    const withScorecard = res.body.rows.find(
      (row: { performance?: { scorecardId?: string | null; version?: number } }) =>
        row.performance?.scorecardId
    );
    expect(withScorecard?.performance?.version).toBe(1);
  });

  it("PATCH months requires version and increments on success", async () => {
    const { employee, scorecard } = await seedScorecardFixture();

    const res = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set(employeeHeaders(employee.body.id))
      .send({ version: 1, month1: 12 });

    expect(res.status).toBe(200);
    expect(res.body.version).toBe(2);
    expect(res.body.month1).toBe(12);
  });

  it("rejects stale version with 409", async () => {
    const { employee, scorecard } = await seedScorecardFixture();

    const first = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set(employeeHeaders(employee.body.id))
      .send({ version: 1, month1: 5 });
    expect(first.status).toBe(200);

    const stale = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set(employeeHeaders(employee.body.id))
      .send({ version: 1, month2: 8 });

    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("VERSION_CONFLICT");
  });

  it("rejects PATCH without version", async () => {
    const { employee, scorecard } = await seedScorecardFixture();

    const res = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set(employeeHeaders(employee.body.id))
      .send({ month1: 3 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/version is required/i);
  });

  it("accepts version via If-Match header", async () => {
    const { employee, scorecard } = await seedScorecardFixture();

    const res = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set({ ...employeeHeaders(employee.body.id), "If-Match": 'W/"1"' })
      .send({ month3: 7 });

    expect(res.status).toBe(200);
    expect(res.body.version).toBe(2);
    expect(res.body.month3).toBe(7);
  });

  it("moderation PATCH requires version and detects stale writes", async () => {
    const { manager, scorecard } = await seedScorecardFixture();
    const modHeaders = managerHeadersFor(manager.body.id);

    await prisma.individualScorecardSelfAssessment.update({
      where: { id: scorecard.id },
      data: { status: "Submitted", month1: 10, month2: 0 }
    });

    const save = await request(app)
      .patch(`/api/moderation/${scorecard.id}/months`)
      .set(modHeaders)
      .send({ version: 1, copyFromSelf: true });
    expect(save.status).toBe(200);
    expect(save.body.version).toBe(2);

    const stale = await request(app)
      .patch(`/api/moderation/${scorecard.id}/months`)
      .set(modHeaders)
      .send({ version: 1, month2: 3 });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("VERSION_CONFLICT");
  });
});
