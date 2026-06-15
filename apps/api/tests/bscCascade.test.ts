import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
  "x-user-role": "SystemAdmin"
};

const managerHeaders = { ...adminHeaders, "x-user-role": "Manager" as const };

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
});

describe("BSC scope → department cascade", () => {
  it("auto-expands to all departments when AllDepartments on create", async () => {
    const d1 = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: "D-Alpha" });
    const d2 = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: "D-Beta" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P1", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2026, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Org-wide",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fy.body.id,
        applicabilityScope: "AllDepartments"
      });
    expect(kpi.status).toBe(201);
    expect(kpi.body.departmentCascadeCount).toBe(0);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Scale org line", sortOrder: 5 });
    expect(init.status).toBe(201);

    const expand = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/expand-departments`)
      .set(managerHeaders)
      .send({});
    expect(expand.status).toBe(201);
    expect(expand.body.length).toBe(2);

    const depRows = await prisma.departmentKPICascaded.findMany({
      where: { corporateKpiId: kpi.body.id }
    });
    const ids = depRows.map((r) => r.departmentId).sort();
    expect(ids).toEqual([d1.body.id, d2.body.id].sort());
  });

  it("GET scorecard includes bscMeta with shared reporting and canonical month map", async () => {
    const user = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "e2e@example.com",
        name: "E2E",
        roleId: (await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" })).body.id
      });
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: "D-E2E" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P2", startYear: 2022, endYear: 2026, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2024, strategicPeriodId: period.body.id });
    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "K",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 100,
        weight: 100,
        fiscalYearId: fy.body.id
      });
    expect(kpi.status).toBe(201);
    const corpId = kpi.body.id;
    const init = await request(app)
      .post(`/api/kpis/corporate/${corpId}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative E2E", sortOrder: 10 });
    expect(init.status).toBe(201);
    await request(app)
      .put(`/api/kpis/corporate/${corpId}/financial-values`)
      .set(managerHeaders)
      .send({ values: [{ month: 1, value: 42 }, { month: 3, value: 7 }] });
    const normalizedValues = await request(app)
      .get(`/api/kpis/corporate/${corpId}/financial-values`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(normalizedValues.status).toBe(200);
    expect(normalizedValues.body.length).toBe(12);
    expect(normalizedValues.body.find((r: { month: number; value: number }) => r.month === 2)?.value).toBe(0);
    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: corpId, departmentIds: [dept.body.id] });
    expect(depCascade.status).toBe(201);
    const ind = await request(app)
      .post("/api/kpis/cascade/individuals")
      .set(managerHeaders)
      .send({
        departmentKpiId: depCascade.body[0].id,
        userIds: [user.body.id],
        fiscalYearId: fy.body.id,
        isProcessOwner: true
      });
    expect(ind.status).toBe(201);
    const sc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow();
    const res = await request(app)
      .get(`/api/scorecards/${sc.id}`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(res.status).toBe(200);
    expect(res.body.bscMeta).toBeDefined();
    expect(res.body.bscMeta.sharedReporting).toBeUndefined();
    expect(res.body.bscMeta.isProcessOwner).toBe(true);
    expect(String(res.body.bscMeta.canonicalMonthValues["1"])).toBe("42");
    expect(String(res.body.bscMeta.canonicalMonthValues["3"])).toBe("7");
  });

  it("rolls KPI weight from initiatives and syncs cascaded rows", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const user = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "weight-rollup@example.com",
        name: "Weight Rollup",
        roleId: role.body.id
      });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "D-Rollup" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-Rollup", startYear: 2024, endYear: 2028, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2025, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Rollup KPI",
        strategicObjective: "S",
        specificObjective: "P",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        fiscalYearId: fy.body.id
      });
    expect(kpi.status).toBe(201);
    const initBaseline = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Baseline initiative", sortOrder: 10 });
    expect(initBaseline.status).toBe(201);

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    expect(depCascade.status).toBe(201);
    const indCascade = await request(app)
      .post("/api/kpis/cascade/individuals")
      .set(managerHeaders)
      .send({
        departmentKpiId: depCascade.body[0].id,
        userIds: [user.body.id],
        fiscalYearId: fy.body.id
      });
    expect(indCascade.status).toBe(201);

    const i1 = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative 1", sortOrder: 30 });
    const i2 = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative 2", sortOrder: 20 });
    expect(i1.status).toBe(201);
    expect(i2.status).toBe(201);
    expect(i2.body.rolledUpWeight).toBe(60);

    const [corpAfter, depAfter, indAfter, scoreAfter] = await Promise.all([
      prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } }),
      prisma.departmentKPICascaded.findFirstOrThrow({
        where: { corporateKpiId: kpi.body.id, departmentId: dept.body.id }
      }),
      prisma.individualKPICascaded.findUniqueOrThrow({ where: { id: indCascade.body[0].id } }),
      prisma.individualScorecardSelfAssessment.findFirstOrThrow({ where: { individualKpiId: indCascade.body[0].id } })
    ]);
    expect(corpAfter.weight).toBe(60);
    expect(depAfter.weight).toBe(60);
    expect(indAfter.weight).toBe(0);
    expect(scoreAfter.weight).toBe(0);

    const del = await request(app)
      .delete(`/api/kpis/corporate/${kpi.body.id}/initiatives/${i1.body.id}`)
      .set(managerHeaders);
    expect([200, 204]).toContain(del.status);
    const corpAfterDelete = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } });
    expect(corpAfterDelete.weight).toBe(30);
  });

  it("materializes individual cascades for responsible users without a home department", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const user = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "no-dept@example.com",
        name: "No Dept User",
        roleId: role.body.id
      });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "Standards" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-NoDept", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2026, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Sector standards",
        strategicObjective: "S",
        specificObjective: "Develop sector standards",
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Agriculture standards",
        targetOutput: 10,
        responsibleUserIds: [user.body.id]
      });
    expect(init.status).toBe(201);

    const budget = await request(app)
      .get(`/api/users/${user.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(budget.status).toBe(200);
    expect(budget.body.assignments.length).toBe(1);
    expect(budget.body.assignments[0].initiativeTitle).toBe("Agriculture standards");

    const grid = await request(app)
      .get(`/api/scorecards/grid?level=individual&fiscalYearId=${fy.body.id}&userId=${user.body.id}`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(grid.status).toBe(200);
    expect(grid.body.rows.filter((r: { rowType: string }) => r.rowType === "child").length).toBe(1);
  });
});
