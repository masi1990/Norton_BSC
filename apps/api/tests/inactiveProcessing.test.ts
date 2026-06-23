import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { maybeWipeTestDatabase } from "./testDb.js";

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
    return { fyId: fy.id };
  }
  const startYear = 3000 + Math.floor(Math.random() * 10000);
  const period = await request(app)
    .post("/api/ref/strategic-periods")
    .set({ ...devAdmin, "x-user-role": "Manager" })
    .send({
      name: `Inactive-Test-Period-${suffix}`,
      startYear,
      endYear: startYear + 4,
      startMonth: 7,
      endMonth: 6,
      isActive: true
    });
  expect(period.status).toBe(201);
  const fy = await request(app)
    .post("/api/ref/fiscal-years")
    .set({ ...devAdmin, "x-user-role": "Manager" })
    .send({ year: startYear + 1, strategicPeriodId: period.body.id, isActive: true });
  expect(fy.status).toBe(201);
  return { fyId: fy.body.id as string };
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("inactive employee scorecard processing freeze", () => {
  it("blocks moderation, act adoption, and card approval for inactive employees while keeping read access", async () => {
    const suffix = testSuffix();
    const employeeRole = await ensureRole("Employee");
    const managerRole = await ensureRole("Manager");
    const ceoRole = await ensureRole("CEO");
    const { fyId } = await ensurePlanningContext(suffix);

    const manager = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-mgr-${suffix}@example.com`,
        name: "Inactive Test Manager",
        roleId: managerRole.id,
        password: "securepass1"
      });
    expect(manager.status).toBe(201);

    const ceo = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-ceo-${suffix}@example.com`,
        name: "Inactive Test CEO",
        roleId: ceoRole.id,
        password: "securepass1"
      });
    expect(ceo.status).toBe(201);

    const employee = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-emp-${suffix}@example.com`,
        name: "Inactive Test Employee",
        roleId: employeeRole.id,
        password: "securepass1"
      });
    expect(employee.status).toBe(201);

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(devAdmin)
      .send({ name: `Inactive-Dept-${suffix}` });
    expect(dept.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({
        title: `Inactive KPI ${suffix}`,
        strategicObjective: "Test",
        specificObjective: "Test objective",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [employee.body.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({
        title: "Line initiative",
        sortOrder: 1,
        targetOutput: 100,
        responsibleUserIds: [employee.body.id]
      });
    expect(init.status).toBe(201);

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    expect(depCascade.status).toBe(201);

    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set({ ...devAdmin, "x-user-role": "Manager" });
    expect(auto.status).toBe(201);

    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: employee.body.id } }
    });

    const submitted = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee")
      .send({ version: 1, month1: 10, month2: 10, month3: 10 });
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe("Submitted");

    const signed = await request(app)
      .post("/api/individual-card-signatures/sign")
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee")
      .send({ fiscalYearId: fyId, signatureData: "data:image/png;base64,abc" });
    expect(signed.status).toBe(201);

    const deactivated = await request(app)
      .patch(`/api/ref/users/${employee.body.id}`)
      .set(devAdmin)
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.isActive).toBe(false);

    const grid = await request(app)
      .get(
        `/api/scorecards/grid?level=individual&fiscalYearId=${fyId}&userId=${employee.body.id}&performanceView=self`
      )
      .set("x-user-id", manager.body.id)
      .set("x-user-role", "Manager");
    expect(grid.status).toBe(200);
    expect(grid.body.targetUser.processingFrozen).toBe(true);

    const moderateDenied = await request(app)
      .patch(`/api/moderation/${scorecard.id}/months`)
      .set("x-user-id", manager.body.id)
      .set("x-user-role", "Manager")
      .send({ month1: 5 });
    expect(moderateDenied.status).toBe(403);

    const finalizeDenied = await request(app)
      .post(`/api/moderation/${scorecard.id}/finalize`)
      .set("x-user-id", manager.body.id)
      .set("x-user-role", "Manager")
      .send({ rationale: "Should not apply" });
    expect(finalizeDenied.status).toBe(403);

    const signature = await prisma.individualCardSignature.findFirstOrThrow({
      where: { userId: employee.body.id, fiscalYearId: fyId }
    });

    const approveDenied = await request(app)
      .post(`/api/individual-card-signatures/${signature.id}/approve`)
      .set("x-user-id", manager.body.id)
      .set("x-user-role", "Manager");
    expect(approveDenied.status).toBe(403);

    const actDenied = await request(app)
      .post(`/api/act/performance-decisions/${employee.body.id}/submit`)
      .set("x-user-id", manager.body.id)
      .set("x-user-role", "Manager")
      .send({ fiscalYearId: fyId, decision: "IDP", feedback: "Should not apply" });
    expect(actDenied.status).toBe(403);

    const decisions = await request(app)
      .get(`/api/act/performance-decisions?fiscalYearId=${fyId}`)
      .set("x-user-id", ceo.body.id)
      .set("x-user-role", "CEO");
    expect(decisions.status).toBe(200);
    const row = decisions.body.items.find((item: { userId: string }) => item.userId === employee.body.id);
    expect(row?.processingFrozen).toBe(true);
    expect(row?.canManagerSubmit).toBe(false);
    expect(row?.canCeoAdopt).toBe(false);

    const inactiveWriteDenied = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee")
      .send({ version: 1, month1: 1 });
    expect(inactiveWriteDenied.status).toBe(403);

    const inactiveReadAllowed = await request(app)
      .get(`/api/scorecards/${scorecard.id}`)
      .set("x-user-id", employee.body.id)
      .set("x-user-role", "Employee");
    expect(inactiveReadAllowed.status).toBe(200);
  });

  it("does not emit workflow notifications for inactive employees", async () => {
    const suffix = testSuffix();
    const employeeRole = await ensureRole("Employee");
    const managerRole = await ensureRole("Manager");
    const { fyId } = await ensurePlanningContext(suffix);

    const manager = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-notify-mgr-${suffix}@example.com`,
        name: "Notify Manager",
        roleId: managerRole.id,
        password: "securepass1"
      });
    expect(manager.status).toBe(201);

    const employee = await request(app)
      .post("/api/ref/users")
      .set(devAdmin)
      .send({
        email: `inactive-notify-emp-${suffix}@example.com`,
        name: "Notify Employee",
        roleId: employeeRole.id,
        password: "securepass1"
      });
    expect(employee.status).toBe(201);

    await request(app)
      .patch(`/api/ref/users/${employee.body.id}`)
      .set(devAdmin)
      .send({ isActive: false });

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(devAdmin)
      .send({ name: `Inactive-Notify-Dept-${suffix}` });
    expect(dept.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({
        title: `Notify KPI ${suffix}`,
        strategicObjective: "Test",
        specificObjective: "Notify objective",
        measure: "Number",
        targetOutput: 50,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [employee.body.id]
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({
        title: "Notify line",
        sortOrder: 1,
        targetOutput: 50,
        responsibleUserIds: [employee.body.id]
      });

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    expect(depCascade.status).toBe(201);

    await request(app)
      .post("/api/kpis/cascade/individuals")
      .set({ ...devAdmin, "x-user-role": "Manager" })
      .send({
        departmentKpiId: depCascade.body[0].id,
        userIds: [employee.body.id],
        fiscalYearId: fyId
      });

    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: employee.body.id } }
    });

    await prisma.individualScorecardSelfAssessment.update({
      where: { id: scorecard.id },
      data: { status: "Submitted", month1: 5, month2: 5, month3: 5 }
    });

    const { notifyScorecardStatusTransition } = await import("../src/notifications.js");
    await notifyScorecardStatusTransition(scorecard.id, "Draft", "Submitted", manager.body.id);

    const managerNotifications = await prisma.appNotification.count({
      where: { userId: manager.body.id, type: "ScorecardSubmitted" }
    });
    expect(managerNotifications).toBe(0);

    const employeeNotifications = await prisma.appNotification.count({
      where: { userId: employee.body.id }
    });
    expect(employeeNotifications).toBe(0);
  });
});
