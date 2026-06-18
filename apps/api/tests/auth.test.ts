import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { maybeWipeTestDatabase } from "./testDb.js";
import { signPasswordResetToken } from "../src/token.js";

const devAdmin = {
  "x-user-id": "bootstrap-admin",
  "x-user-role": "SystemAdmin"
};

const testSuffix = () => randomUUID().slice(0, 8);

async function ensureRole(name: string) {
  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) return existing;
  const created = await request(app).post("/api/ref/roles").set(devAdmin).send({ name });
  expect(created.status).toBe(201);
  return created.body as { id: string; name: string };
}

async function createStrategicPeriod(name: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const startYear = 3000 + Math.floor(Math.random() * 10000);
    const endYear = startYear + 4;
    const existing = await prisma.strategicPeriod.findUnique({
      where: { startYear_endYear: { startYear, endYear } }
    });
    if (existing) continue;
    await prisma.strategicPeriod.updateMany({ where: { isActive: true }, data: { isActive: false } });
    const created = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({ name, startYear, endYear, startMonth: 7, endMonth: 6, isActive: true });
    if (created.status === 201) return { ...created.body, startYear, endYear };
  }
  throw new Error("Could not create a unique strategic period for test");
}

async function ensurePlanningContext(suffix: string) {
  const existingPeriod = await prisma.strategicPeriod.findFirst({
    where: { fiscalYears: { some: {} } },
    include: { fiscalYears: true },
    orderBy: { updatedAt: "desc" }
  });
  if (existingPeriod?.fiscalYears[0]) {
    await prisma.strategicPeriod.updateMany({ where: { isActive: true }, data: { isActive: false } });
    await prisma.fiscalYear.updateMany({ where: { isActive: true }, data: { isActive: false } });
    await prisma.strategicPeriod.update({ where: { id: existingPeriod.id }, data: { isActive: true } });
    const fy = existingPeriod.fiscalYears[0];
    await prisma.fiscalYear.update({ where: { id: fy.id }, data: { isActive: true } });
    return { period: existingPeriod, fiscalYear: fy.year, fyId: fy.id };
  }
  const period = await createStrategicPeriod(`RBAC-Test-Period-${suffix}`);
  const fiscalYear = period.startYear + 1;
  await prisma.fiscalYear.updateMany({ where: { isActive: true }, data: { isActive: false } });
  const fy = await request(app)
    .post("/api/ref/fiscal-years")
    .set({ ...devAdmin, "x-user-role": "Manager" })
    .send({ year: fiscalYear, strategicPeriodId: period.id, isActive: true });
  expect(fy.status).toBe(201);
  return { period, fiscalYear, fyId: fy.body.id as string };
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("JWT auth", () => {
  it("logs in and returns /api/auth/me with Bearer token", async () => {
    const suffix = testSuffix();
    const adminRole = await ensureRole("SystemAdmin");
    const email = `admin-${suffix}@example.com`;
    const user = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email,
        name: "Admin",
        roleId: adminRole.id,
        password: "securepass1"
      });
    expect(user.status).toBe(201);

    const login = await request(app).post("/api/auth/login").send({
      email,
      password: "securepass1"
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeDefined();

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken as string}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.body.role).toBe("SystemAdmin");
    expect(me.body.staffScorecardTier).toBe("Normal");
  });

  it("logs in with case-insensitive email", async () => {
    const suffix = testSuffix();
    const adminRole = await ensureRole("SystemAdmin");
    const user = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `Case.User.${suffix}@Example.com`,
        name: "Case User",
        roleId: adminRole.id,
        password: "securepass1"
      });
    expect(user.status).toBe(201);

    const login = await request(app).post("/api/auth/login").send({
      email: `case.user.${suffix}@example.com`,
      password: "securepass1"
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeDefined();
  });

  it("accepts forgot-password for a registered email", async () => {
    const suffix = testSuffix();
    const adminRole = await ensureRole("SystemAdmin");
    const email = `forgot-${suffix}@example.com`;
    const user = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email,
        name: "Forgot Me",
        roleId: adminRole.id,
        password: "securepass1"
      });
    expect(user.status).toBe(201);

    const forgot = await request(app).post("/api/auth/forgot-password").send({ email });
    expect(forgot.status).toBe(200);
    expect(forgot.body.message).toMatch(/reset link has been sent/i);
  });

  it("resets password with a valid token", async () => {
    const suffix = testSuffix();
    const adminRole = await ensureRole("SystemAdmin");
    const email = `reset-me-${suffix}@example.com`;
    const user = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email,
        name: "Reset Me",
        roleId: adminRole.id,
        password: "securepass1"
      });
    expect(user.status).toBe(201);

    const token = signPasswordResetToken({ sub: user.body.id });
    const reset = await request(app).post("/api/auth/reset-password").send({
      token,
      password: "newsecure1"
    });
    expect(reset.status).toBe(200);

    const oldLogin = await request(app).post("/api/auth/login").send({
      email,
      password: "securepass1"
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/api/auth/login").send({
      email,
      password: "newsecure1"
    });
    expect(newLogin.status).toBe(200);
  });

  it("returns 401 for /api/auth/me without auth", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("enforces explicit role membership for protected routes", async () => {
    const suffix = testSuffix();
    const systemAdminRole = await ensureRole("SystemAdmin");
    const { fyId } = await ensurePlanningContext(suffix);
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(devAdmin)
      .send({ name: `RBAC-Test-Dept-${suffix}` });
    expect(dept.status).toBe(201);

    const employeeRole = await ensureRole("Employee");
    const deniedUser = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `employee-deny-${suffix}@example.com`,
        name: "Employee Deny",
        roleId: employeeRole.id,
        password: "securepass1"
      });
    expect(deniedUser.status).toBe(201);

    const denied = await request(app)
      .post("/api/kpis/corporate")
      .set("x-user-id", deniedUser.body.id)
      .set("x-user-role", "Employee")
      .send({
        title: "Explicit role check",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id
      });
    expect(denied.status).toBe(403);

    const adminUser = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `explicit-admin-${suffix}@example.com`,
        name: "Explicit Admin",
        roleId: systemAdminRole.id,
        password: "securepass1"
      });
    expect(adminUser.status).toBe(201);
    const allowed = await request(app)
      .post("/api/kpis/corporate")
      .set("x-user-id", adminUser.body.id)
      .set("x-user-role", "SystemAdmin")
      .send({
        title: "Explicit allowed",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id
      });
    expect(allowed.status).toBe(201);
  });

  it("deletes a user with individual KPI cascades and scorecards", async () => {
    const suffix = testSuffix();
    const managerHeaders = { ...devAdmin, "x-user-role": "Manager" as const };
    const employeeRole = await ensureRole("Employee");
    const employee = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `delete-cascade-${suffix}@example.com`,
        name: "Delete Cascade User",
        roleId: employeeRole.id,
        password: "securepass1"
      });
    expect(employee.status).toBe(201);

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(devAdmin)
      .send({ name: `Delete-Cascade-Dept-${suffix}` });
    expect(dept.status).toBe(201);

    const { fyId } = await ensurePlanningContext(suffix);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Delete user KPI",
        strategicObjective: "S",
        specificObjective: "Track delete",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [employee.body.id]
      });
    expect(kpi.status).toBe(201);

    const budget = await request(app)
      .get(`/api/users/${employee.body.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee");
    expect(budget.status).toBe(200);
    expect(budget.body.assignments.length).toBeGreaterThan(0);

    const deleted = await request(app)
      .delete(`/api/ref/users/${employee.body.id}`)
      .set(devAdmin);
    expect(deleted.status).toBe(204);

    const gone = await prisma.user.findUnique({ where: { id: employee.body.id } });
    expect(gone).toBeNull();
    const cascades = await prisma.individualKPICascaded.findMany({ where: { userId: employee.body.id } });
    expect(cascades).toHaveLength(0);
  });

  it("blocks write requests for inactive users while allowing reads", async () => {
    const suffix = testSuffix();
    const employeeRole = await ensureRole("Employee");
    const employee = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-write-${suffix}@example.com`,
        name: "Inactive Write User",
        roleId: employeeRole.id,
        password: "securepass1"
      });
    expect(employee.status).toBe(201);

    const deactivated = await request(app)
      .patch(`/api/ref/users/${employee.body.id}`)
      .set(devAdmin)
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.isActive).toBe(false);

    const me = await request(app)
      .get("/api/auth/me")
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee");
    expect(me.status).toBe(200);
    expect(me.body.isActive).toBe(false);

    const { fyId } = await ensurePlanningContext(suffix);
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(devAdmin)
      .send({ name: `Inactive-Write-Dept-${suffix}` });
    expect(dept.status).toBe(201);

    const denied = await request(app)
      .post("/api/kpis/corporate")
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee")
      .send({
        title: "Should fail",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id
      });
    expect(denied.status).toBe(403);

    const allowed = await request(app)
      .get("/api/ref/fiscal-years")
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee");
    expect(allowed.status).toBe(200);
  });
});
