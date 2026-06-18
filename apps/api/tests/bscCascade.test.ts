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

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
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
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [user.body.id]
      });
    expect(kpi.status).toBe(201);
    const corpId = kpi.body.id;
    const init = await request(app)
      .post(`/api/kpis/corporate/${corpId}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative E2E", sortOrder: 10, responsibleUserIds: [user.body.id] });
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
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${corpId}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);
    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.body.id, fiscalYearId: fy.body.id }
    });
    await prisma.individualKPICascaded.update({
      where: { id: assignment.id },
      data: { isProcessOwner: true }
    });
    const sc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpiId: assignment.id }
    });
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
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [user.body.id]
      });
    expect(kpi.status).toBe(201);
    const initBaseline = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Baseline initiative", sortOrder: 10, responsibleUserIds: [user.body.id] });
    expect(initBaseline.status).toBe(201);

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    expect(depCascade.status).toBe(201);
    const indCascade = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(indCascade.status).toBe(201);
    const indAssignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.body.id, fiscalYearId: fy.body.id }
    });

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
      prisma.individualKPICascaded.findUniqueOrThrow({ where: { id: indAssignment.id } }),
      prisma.individualScorecardSelfAssessment.findFirstOrThrow({ where: { individualKpiId: indAssignment.id } })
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
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [user.body.id]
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

  it("removes individual cascades when a user is dropped from initiative responsibility", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const user = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "removed-resp@example.com",
        name: "Removed Resp User",
        roleId: role.body.id
      });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "Removal Dept" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-Removal", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2027, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Removal KPI",
        strategicObjective: "S",
        specificObjective: "Track removal",
        measure: "Number",
        targetOutput: 5,
        weight: 5,
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [user.body.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Removal initiative",
        targetOutput: 5,
        responsibleUserIds: [user.body.id]
      });
    expect(init.status).toBe(201);

    const budgetBefore = await request(app)
      .get(`/api/users/${user.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(budgetBefore.status).toBe(200);
    expect(budgetBefore.body.assignments.length).toBe(1);

    const patch = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}/initiatives/${init.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: [] });
    expect(patch.status).toBe(200);

    const budgetAfter = await request(app)
      .get(`/api/users/${user.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", user.body.id)
      .set("x-user-role", "Employee");
    expect(budgetAfter.status).toBe(200);
    expect(budgetAfter.body.assignments.length).toBe(0);

    const inactiveRows = await prisma.individualKPICascaded.findMany({
      where: { userId: user.body.id, fiscalYearId: fy.body.id, isActive: false }
    });
    expect(inactiveRows.length).toBe(1);
  });

  it("cascades different initiatives to different responsible users", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const userA = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "split-a@example.com",
        name: "Split User A",
        roleId: role.body.id
      });
    const userB = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "split-b@example.com",
        name: "Split User B",
        roleId: role.body.id
      });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "Split Dept" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-Split", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2028, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Shared parent KPI",
        strategicObjective: "S",
        specificObjective: "Parent objective",
        measure: "Number",
        targetOutput: 20,
        weight: 10,
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [userA.body.id, userB.body.id]
      });
    expect(kpi.status).toBe(201);

    const initA = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative for A", targetOutput: 10, responsibleUserIds: [userA.body.id] });
    const initB = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative for B", targetOutput: 10, responsibleUserIds: [userB.body.id] });
    expect(initA.status).toBe(201);
    expect(initB.status).toBe(201);

    const budgetA = await request(app)
      .get(`/api/users/${userA.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", userA.body.id)
      .set("x-user-role", "Employee");
    const budgetB = await request(app)
      .get(`/api/users/${userB.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", userB.body.id)
      .set("x-user-role", "Employee");
    expect(budgetA.status).toBe(200);
    expect(budgetB.status).toBe(200);
    expect(budgetA.body.assignments).toHaveLength(1);
    expect(budgetB.body.assignments).toHaveLength(1);
    expect(budgetA.body.assignments[0].initiativeTitle).toBe("Initiative for A");
    expect(budgetB.body.assignments[0].initiativeTitle).toBe("Initiative for B");
  });

  it("cascades standalone KPIs only to corporate responsible users", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const assigned = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "standalone-assigned@example.com",
        name: "Assigned User",
        roleId: role.body.id
      });
    const unassigned = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: "standalone-unassigned@example.com",
        name: "Unassigned User",
        roleId: role.body.id
      });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "Standalone Dept" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-Standalone", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2029, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Standalone KPI",
        strategicObjective: "S",
        specificObjective: "No child initiatives",
        measure: "Number",
        targetOutput: 15,
        weight: 5,
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: [assigned.body.id]
      });
    expect(kpi.status).toBe(201);

    const assignedBudget = await request(app)
      .get(`/api/users/${assigned.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", assigned.body.id)
      .set("x-user-role", "Employee");
    const unassignedBudget = await request(app)
      .get(`/api/users/${unassigned.body.id}/scorecard-weight-budget?fiscalYearId=${fy.body.id}`)
      .set("x-user-id", unassigned.body.id)
      .set("x-user-role", "Employee");
    expect(assignedBudget.status).toBe(200);
    expect(unassignedBudget.status).toBe(200);
    expect(assignedBudget.body.assignments).toHaveLength(1);
    expect(unassignedBudget.body.assignments).toHaveLength(0);
  });

  it("creates exactly one line initiative for standalone KPIs with multiple responsible users", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const users = await Promise.all(
      ["multi-a", "multi-b", "multi-c", "multi-d"].map((slug) =>
        request(app)
          .post("/api/ref/users")
          .set(adminHeaders)
          .send({
            email: `${slug}@example.com`,
            name: slug,
            roleId: role.body.id
          })
      )
    );
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "Multi Resp Dept" });
    const period = await request(app)
      .post("/api/ref/strategic-periods")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ name: "P-Multi", startYear: 2025, endYear: 2029, startMonth: 7, endMonth: 6 });
    const fy = await request(app)
      .post("/api/ref/fiscal-years")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ year: 2028, strategicPeriodId: period.body.id });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Customer compliance KPI",
        strategicObjective: "Strategic Outcome 1",
        specificObjective: "% Level of Compliance to Service Delivery Timelines",
        perspective: "Customer",
        measure: "Percentage",
        targetOutput: 50,
        weight: 5,
        fiscalYearId: fy.body.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        responsibleUserIds: users.map((user) => user.body.id),
        autoExpandDepartments: true
      });
    expect(kpi.status).toBe(201);

    const initiatives = await prisma.corporateKpiInitiative.findMany({
      where: { corporateKpiId: kpi.body.id },
      orderBy: { sortOrder: "asc" }
    });
    expect(initiatives).toHaveLength(1);
    expect(initiatives[0]?.title).toBe("% Level of Compliance to Service Delivery Timelines");
  });
});
