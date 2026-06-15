import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";

const devAdmin = {
  "x-user-id": "bootstrap-admin",
  "x-user-role": "SystemAdmin"
};

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.reminderDispatchLog.deleteMany();
  await prisma.reminderSchedule.deleteMany();
  await prisma.reminderPreference.deleteMany();
  await prisma.evidenceArtifact.deleteMany();
  await prisma.evidenceNarrative.deleteMany();
  await prisma.individualScorecardSelfAssessment.deleteMany();
  await prisma.individualKPICascaded.deleteMany();
  await prisma.departmentKPICascaded.deleteMany();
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
});

describe("JWT auth", () => {
  it("logs in and returns /api/auth/me with Bearer token", async () => {
    const adminRole = await request(app).post("/api/ref/roles").set(devAdmin).send({ name: "SystemAdmin" });
    expect(adminRole.status).toBe(201);
    const user = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: "admin@example.com",
        name: "Admin",
        roleId: adminRole.body.id,
        password: "securepass1"
      });
    expect(user.status).toBe(201);

    const login = await request(app).post("/api/auth/login").send({
      email: "admin@example.com",
      password: "securepass1"
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeDefined();

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken as string}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("admin@example.com");
    expect(me.body.role).toBe("SystemAdmin");
    expect(me.body.staffScorecardTier).toBe("Normal");
  });

  it("returns 401 for /api/auth/me without auth", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("enforces explicit role membership for protected routes", async () => {
    const systemAdminRole = await request(app).post("/api/ref/roles").set(devAdmin).send({ name: "SystemAdmin" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({ name: "P-Explicit", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({ year: 2026, strategicPeriodId: period.body.id });
    const dept = await request(app).post("/api/ref/departments").set(devAdmin).send({ name: "D-Explicit" });

    const employeeRole = await request(app).post("/api/ref/roles").set(devAdmin).send({ name: "Employee" });
    const deniedUser = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: "employee-deny@example.com",
        name: "Employee Deny",
        roleId: employeeRole.body.id,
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
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id
      });
    expect(denied.status).toBe(403);

    // Sanity check allowed role still works.
    const adminUser = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: "explicit-admin@example.com",
        name: "Explicit Admin",
        roleId: systemAdminRole.body.id,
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
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id
      });
    expect(allowed.status).toBe(201);
  });
});
