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
    throw new Error("No active fiscal year in database — create one for matrix reviewer tests");
  }
  return fy.id;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("matrix reviewer on individual assignments", () => {
  async function seedAssignmentFixture() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Matrix-Dept-${suffix}` });

    const lineManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `line-mgr-${suffix}@test.local`,
        name: "Line Manager",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    const matrixManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `matrix-mgr-${suffix}@test.local`,
        name: "Matrix Manager",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    const employee = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `matrix-emp-${suffix}@test.local`,
        name: "Matrix Employee",
        roleId: employeeRole.id,
        departmentId: dept.body.id,
        reportingManagerUserId: lineManager.body.id
      });
    expect(lineManager.status).toBe(201);
    expect(matrixManager.status).toBe(201);
    expect(employee.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Matrix KPI ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Matrix KPI ${suffix}`,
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

    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: employee.body.id, fiscalYearId }
    });

    return {
      fiscalYearId,
      lineManager,
      matrixManager,
      employee,
      assignment
    };
  }

  it("returns reporting manager and reviewer fields on weight-budget", async () => {
    const { fiscalYearId, lineManager, employee, assignment } = await seedAssignmentFixture();

    const res = await request(app)
      .get(`/api/users/${employee.body.id}/scorecard-weight-budget?fiscalYearId=${fiscalYearId}`)
      .set(adminHeaders);

    expect(res.status).toBe(200);
    expect(res.body.targetUser.reportingManager).toEqual({
      id: lineManager.body.id,
      name: "Line Manager"
    });
    const row = res.body.assignments.find((a: { id: string }) => a.id === assignment.id);
    expect(row).toBeDefined();
    expect(row.reviewingManagerUserId).toBeNull();
    expect(row.reviewingManager).toBeNull();
    expect(row.aggregationMode).toBeDefined();
  });

  it("PATCH sets and clears reviewingManagerUserId", async () => {
    const { matrixManager, assignment } = await seedAssignmentFixture();

    const setRes = await request(app)
      .patch(`/api/kpis/assignments/individuals/${assignment.id}`)
      .set(managerHeaders)
      .send({ reviewingManagerUserId: matrixManager.body.id });

    expect(setRes.status).toBe(200);
    expect(setRes.body.reviewingManagerUserId).toBe(matrixManager.body.id);
    expect(setRes.body.reviewingManager).toEqual({
      id: matrixManager.body.id,
      name: "Matrix Manager"
    });

    const clearRes = await request(app)
      .patch(`/api/kpis/assignments/individuals/${assignment.id}`)
      .set(managerHeaders)
      .send({ reviewingManagerUserId: null });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.reviewingManagerUserId).toBeNull();
    expect(clearRes.body.reviewingManager).toBeNull();
  });

  it("rejects unknown reviewing manager id", async () => {
    const { assignment } = await seedAssignmentFixture();

    const res = await request(app)
      .patch(`/api/kpis/assignments/individuals/${assignment.id}`)
      .set(managerHeaders)
      .send({ reviewingManagerUserId: "nonexistent-user-id" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not found/i);
  });
});
