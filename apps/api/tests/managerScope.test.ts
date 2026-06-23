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
    throw new Error("No active fiscal year in database — create one for manager scope tests");
  }
  return fy.id;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("manager performance-overview scope", () => {
  async function seedTeamFixture() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const deptA = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Mgr-Dept-A-${suffix}` });
    const deptB = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Mgr-Dept-B-${suffix}` });

    const manager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `line-boss-${suffix}@test.local`,
        name: "Line Boss",
        roleId: managerRole.id,
        departmentId: deptA.body.id
      });
    expect(manager.status).toBe(201);

    const reportA = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `report-a-${suffix}@test.local`,
        name: "Report A",
        roleId: employeeRole.id,
        departmentId: deptA.body.id,
        reportingManagerUserId: manager.body.id
      });
    const reportB = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `report-b-${suffix}@test.local`,
        name: "Report B",
        roleId: employeeRole.id,
        departmentId: deptA.body.id,
        reportingManagerUserId: manager.body.id
      });
    const outsider = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `outsider-${suffix}@test.local`,
        name: "Outsider",
        roleId: employeeRole.id,
        departmentId: deptB.body.id
      });
    expect(reportA.status).toBe(201);
    expect(reportB.status).toBe(201);
    expect(outsider.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Team KPI ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Team KPI ${suffix}`,
        measure: "Number",
        targetOutput: 100,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: deptA.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [deptA.body.id, deptB.body.id]
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Line ${suffix}`,
        responsibleUserIds: [reportA.body.id, reportB.body.id, outsider.body.id]
      });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({
        corporateKpiId: kpi.body.id,
        departmentIds: [deptA.body.id, deptB.body.id]
      });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    return {
      suffix,
      fiscalYearId,
      manager,
      reportA,
      reportB,
      outsider,
      deptA,
      deptB
    };
  }

  it("returns only direct reports for a line manager", async () => {
    const { fiscalYearId, manager, reportA, reportB, outsider } = await seedTeamFixture();

    const res = await request(app)
      .get(`/api/manager/performance-overview?fiscalYearId=${fiscalYearId}`)
      .set({ "x-user-id": manager.body.id, "x-user-role": "Manager" });

    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("team");
    expect(res.body.directReportCount).toBe(2);
    const userIds = new Set(res.body.items.map((item: { userId: string }) => item.userId));
    expect(userIds.has(reportA.body.id)).toBe(true);
    expect(userIds.has(reportB.body.id)).toBe(true);
    expect(userIds.has(outsider.body.id)).toBe(false);
  });

  it("includes cross-dept assignees when reviewingManagerUserId matches", async () => {
    const { fiscalYearId, manager, outsider } = await seedTeamFixture();

    const outsiderAssignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: outsider.body.id, fiscalYearId }
    });
    await prisma.individualKPICascaded.update({
      where: { id: outsiderAssignment.id },
      data: { reviewingManagerUserId: manager.body.id }
    });

    const res = await request(app)
      .get(`/api/manager/performance-overview?fiscalYearId=${fiscalYearId}`)
      .set({ "x-user-id": manager.body.id, "x-user-role": "Manager" });

    expect(res.status).toBe(200);
    const outsiderItem = res.body.items.find(
      (item: { userId: string }) => item.userId === outsider.body.id
    );
    expect(outsiderItem).toBeDefined();
    expect(outsiderItem.crossDept).toBe(true);
    expect(outsiderItem.visibleViaReview).toBe(true);
  });

  it("allows SystemAdmin org-wide view with orgWide=true", async () => {
    const { fiscalYearId, reportA, reportB, outsider } = await seedTeamFixture();

    const res = await request(app)
      .get(
        `/api/manager/performance-overview?fiscalYearId=${fiscalYearId}&orgWide=true`
      )
      .set(adminHeaders);

    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("org");
    const userIds = new Set(res.body.items.map((item: { userId: string }) => item.userId));
    expect(userIds.has(reportA.body.id)).toBe(true);
    expect(userIds.has(reportB.body.id)).toBe(true);
    expect(userIds.has(outsider.body.id)).toBe(true);
  });

  it("ignores orgWide for regular managers", async () => {
    const { fiscalYearId, manager, outsider } = await seedTeamFixture();

    const res = await request(app)
      .get(
        `/api/manager/performance-overview?fiscalYearId=${fiscalYearId}&orgWide=true`
      )
      .set({ "x-user-id": manager.body.id, "x-user-role": "Manager" });

    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("team");
    const userIds = new Set(res.body.items.map((item: { userId: string }) => item.userId));
    expect(userIds.has(outsider.body.id)).toBe(false);
  });
});
