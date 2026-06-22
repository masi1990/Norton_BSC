import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { maybeWipeTestDatabase } from "./testDb.js";
import {
  captureActivePlanningSnapshot,
  createActiveTestPlanningContext,
  createTestDepartment,
  createTestUser,
  ensureRole,
  restoreActivePlanningSnapshot,
  testSuffix,
  type ActivePlanningSnapshot
} from "./planningContext.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
  "x-user-role": "SystemAdmin"
};

const managerHeaders = { ...adminHeaders, "x-user-role": "Manager" as const };

let planningSnapshot: ActivePlanningSnapshot | null = null;

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
  planningSnapshot = await captureActivePlanningSnapshot();
});

afterEach(async () => {
  await restoreActivePlanningSnapshot(planningSnapshot);
  planningSnapshot = null;
});

describe("BSC scope → department cascade", () => {
  it("auto-expands to all departments when AllDepartments on create", async () => {
    const d1 = await createTestDepartment("D-Alpha", adminHeaders);
    const d2 = await createTestDepartment("D-Beta", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P1", managerHeaders);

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
        fiscalYearId: fyId,
        autoExpandDepartments: false,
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
    expect(expand.body.length).toBeGreaterThanOrEqual(2);

    const depRows = await prisma.departmentKPICascaded.findMany({
      where: { corporateKpiId: kpi.body.id }
    });
    const ids = depRows.map((r) => r.departmentId);
    expect(ids).toContain(d1.id);
    expect(ids).toContain(d2.id);
  });

  it("GET scorecard includes bscMeta with shared reporting and canonical month map", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "E2E");
    const dept = await createTestDepartment("D-E2E", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P2", managerHeaders);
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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [user.id]
      });
    expect(kpi.status).toBe(201);
    const corpId = kpi.body.id;
    const init = await request(app)
      .post(`/api/kpis/corporate/${corpId}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative E2E", sortOrder: 10, responsibleUserIds: [user.id] });
    expect(init.status).toBe(201);
    await request(app)
      .put(`/api/kpis/corporate/${corpId}/financial-values`)
      .set(managerHeaders)
      .send({ values: [{ month: 1, value: 42 }, { month: 3, value: 7 }] });
    const normalizedValues = await request(app)
      .get(`/api/kpis/corporate/${corpId}/financial-values`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(normalizedValues.status).toBe(200);
    expect(normalizedValues.body.length).toBe(12);
    expect(normalizedValues.body.find((r: { month: number; value: number }) => r.month === 2)?.value).toBe(0);
    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: corpId, departmentIds: [dept.id] });
    expect(depCascade.status).toBe(201);
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${corpId}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);
    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.id, fiscalYearId: fyId }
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
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(res.status).toBe(200);
    expect(res.body.bscMeta).toBeDefined();
    expect(res.body.bscMeta.sharedReporting).toBeUndefined();
    expect(res.body.bscMeta.isProcessOwner).toBe(true);
    expect(String(res.body.bscMeta.canonicalMonthValues["1"])).toBe("42");
    expect(String(res.body.bscMeta.canonicalMonthValues["3"])).toBe("7");
  });

  it("rolls KPI weight from initiatives and syncs cascaded rows", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Employee");
    const dept = await createTestDepartment("Employee", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Rollup", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [user.id]
      });
    expect(kpi.status).toBe(201);
    const initBaseline = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Baseline initiative", sortOrder: 10, responsibleUserIds: [user.id] });
    expect(initBaseline.status).toBe(201);

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.id] });
    expect(depCascade.status).toBe(201);
    const indCascade = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(indCascade.status).toBe(201);
    const indAssignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.id, fiscalYearId: fyId }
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
        where: { corporateKpiId: kpi.body.id, departmentId: dept.id }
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
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Employee");
    const dept = await createTestDepartment("Employee", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-NoDept", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [user.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Agriculture standards",
        targetOutput: 10,
        responsibleUserIds: [user.id]
      });
    expect(init.status).toBe(201);

    const budget = await request(app)
      .get(`/api/users/${user.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(budget.status).toBe(200);
    expect(budget.body.assignments.length).toBe(1);
    expect(budget.body.assignments[0].initiativeTitle).toBe("Agriculture standards");

    const grid = await request(app)
      .get(`/api/scorecards/grid?level=individual&fiscalYearId=${fyId}&userId=${user.id}`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(grid.status).toBe(200);
    expect(grid.body.rows.filter((r: { rowType: string }) => r.rowType === "child").length).toBe(1);
  });

  it("removes individual cascades when a user is dropped from initiative responsibility", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Employee");
    const dept = await createTestDepartment("Employee", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Removal", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Removal initiative",
        targetOutput: 5,
        responsibleUserIds: [user.id]
      });
    expect(init.status).toBe(201);

    const budgetBefore = await request(app)
      .get(`/api/users/${user.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(budgetBefore.status).toBe(200);
    expect(budgetBefore.body.assignments.length).toBe(1);

    const patch = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}/initiatives/${init.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: [] });
    expect(patch.status).toBe(200);

    const budgetAfter = await request(app)
      .get(`/api/users/${user.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(budgetAfter.status).toBe(200);
    expect(budgetAfter.body.assignments.length).toBe(0);

    const inactiveRows = await prisma.individualKPICascaded.findMany({
      where: { userId: user.id, fiscalYearId: fyId, isActive: false }
    });
    expect(inactiveRows.length).toBe(1);
  });

  it("cascades different initiatives to different responsible users", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const userA = await createTestUser(adminHeaders, role.id, "Split User A");
    const userB = await createTestUser(adminHeaders, role.id, "Split User B");
    const dept = await createTestDepartment("Split Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Split", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id]
      });
    expect(kpi.status).toBe(201);

    const initA = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative for A", targetOutput: 10, responsibleUserIds: [userA.id] });
    const initB = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative for B", targetOutput: 10, responsibleUserIds: [userB.id] });
    expect(initA.status).toBe(201);
    expect(initB.status).toBe(201);

    const budgetA = await request(app)
      .get(`/api/users/${userA.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", userA.id)
      .set("x-user-role", "Employee");
    const budgetB = await request(app)
      .get(`/api/users/${userB.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", userB.id)
      .set("x-user-role", "Employee");
    expect(budgetA.status).toBe(200);
    expect(budgetB.status).toBe(200);
    expect(budgetA.body.assignments).toHaveLength(1);
    expect(budgetB.body.assignments).toHaveLength(1);
    expect(budgetA.body.assignments[0].initiativeTitle).toBe("Initiative for A");
    expect(budgetB.body.assignments[0].initiativeTitle).toBe("Initiative for B");
  });

  it("averages percentage initiative targets on the parent KPI and scorecard grid", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Pct User");
    const dept = await createTestDepartment("Pct Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Pct", managerHeaders);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Compliance KPI",
        strategicObjective: "S",
        specificObjective: "Compliance rate",
        perspective: "Customer",
        measure: "Percentage",
        targetOutput: 50,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id]
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative A", targetOutput: 80, responsibleUserIds: [user.id] });
    const initB = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative B", targetOutput: 60, responsibleUserIds: [user.id] });
    expect(initB.status).toBe(201);

    const corpAfter = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } });
    expect(corpAfter.targetOutput).toBe(70);

    const grid = await request(app)
      .get(`/api/scorecards/grid?level=individual&fiscalYearId=${fyId}&userId=${user.id}`)
      .set("x-user-id", user.id)
      .set("x-user-role", "Employee");
    expect(grid.status).toBe(200);
    const parent = grid.body.rows.find(
      (row: { rowType: string; corporateKpiId: string }) =>
        row.rowType === "parent" && row.corporateKpiId === kpi.body.id
    );
    expect(parent?.targetOutput).toBe(70);
  });

  it("cascades standalone KPIs only to corporate responsible users", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const assigned = await createTestUser(adminHeaders, role.id, "Assigned User");
    const unassigned = await createTestUser(adminHeaders, role.id, "Unassigned User");
    const dept = await createTestDepartment("Standalone Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Standalone", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [assigned.id]
      });
    expect(kpi.status).toBe(201);

    const assignedBudget = await request(app)
      .get(`/api/users/${assigned.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", assigned.id)
      .set("x-user-role", "Employee");
    const unassignedBudget = await request(app)
      .get(`/api/users/${unassigned.id}/scorecard-weight-budget?fiscalYearId=${fyId}`)
      .set("x-user-id", unassigned.id)
      .set("x-user-role", "Employee");
    expect(assignedBudget.status).toBe(200);
    expect(unassignedBudget.status).toBe(200);
    expect(assignedBudget.body.assignments).toHaveLength(1);
    expect(unassignedBudget.body.assignments).toHaveLength(0);
  });

  it("creates exactly one line initiative for standalone KPIs with multiple responsible users", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const users = await Promise.all(
      ["multi-a", "multi-b", "multi-c", "multi-d"].map((slug) => createTestUser(adminHeaders, role.id, slug))
    );
    const dept = await createTestDepartment("Multi Resp Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Multi", managerHeaders);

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
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: users.map((user) => user.id),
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

  it("keeps remaining responsible users when some are removed from a standalone KPI", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const users = await Promise.all(
      ["fin-a", "fin-b", "fin-c"].map((slug) => createTestUser(adminHeaders, role.id, slug))
    );
    const dept = await createTestDepartment("Financial Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Fin-Partial", managerHeaders);

    const allUserIds = users.map((user) => user.id);
    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Revenue growth",
        strategicObjective: "Financial objective",
        specificObjective: "Revenue growth",
        perspective: "Financial",
        measure: "Currency",
        targetOutput: 100,
        weight: 10,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: allUserIds,
        autoExpandDepartments: true
      });
    expect(kpi.status).toBe(201);

    const remainingUserIds = [allUserIds[0]!, allUserIds[2]!];
    const patch = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: remainingUserIds });
    expect(patch.status).toBe(200);

    const refreshed = await request(app).get("/api/kpis/corporate").set(managerHeaders);
    const row = refreshed.body.find((item: { id: string }) => item.id === kpi.body.id);
    expect(row.responsibleUsers.map((join: { user: { id: string } }) => join.user.id).sort()).toEqual(
      [...remainingUserIds].sort()
    );

    const lineInitiative = row.initiatives.find(
      (initiative: { title: string }) => initiative.title === "Revenue growth"
    );
    expect(lineInitiative).toBeTruthy();
    expect(
      lineInitiative.responsibleUsers.map((join: { user: { id: string } }) => join.user.id).sort()
    ).toEqual([...remainingUserIds].sort());
  });

  it("allows re-adding responsible users after partial removal on a standalone KPI", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const users = await Promise.all(
      ["readd-a", "readd-b"].map((slug) => createTestUser(adminHeaders, role.id, slug))
    );
    const dept = await createTestDepartment("Readd Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Readd", managerHeaders);

    const userIds = users.map((user) => user.id);
    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Cost control",
        strategicObjective: "Financial objective",
        specificObjective: "Cost control",
        perspective: "Financial",
        measure: "Currency",
        targetOutput: 50,
        weight: 5,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: userIds,
        autoExpandDepartments: true
      });
    expect(kpi.status).toBe(201);

    const removeOne = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: [userIds[0]!] });
    expect(removeOne.status).toBe(200);

    const addBack = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: userIds });
    expect(addBack.status).toBe(200);
    expect(addBack.body.responsibleUsers).toHaveLength(2);
  });

  it("does not wipe initiative responsible users when corporate KPI is saved without responsibleUserIds", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const userA = await createTestUser(adminHeaders, role.id, "Split User A");
    const userB = await createTestUser(adminHeaders, role.id, "Split User B");
    const dept = await createTestDepartment("Persist Dept", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("P-Persist", managerHeaders);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: "Process KPI",
        strategicObjective: "Process objective",
        specificObjective: "Process KPI",
        perspective: "InternalProcess",
        measure: "Number",
        targetOutput: 20,
        weight: 10,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id]
      });
    expect(kpi.status).toBe(201);

    const initA = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative A", targetOutput: 10, responsibleUserIds: [userA.id] });
    const initB = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: "Initiative B", targetOutput: 10, responsibleUserIds: [userB.id] });
    expect(initA.status).toBe(201);
    expect(initB.status).toBe(201);

    const trimA = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}/initiatives/${initA.body.id}`)
      .set(managerHeaders)
      .send({ responsibleUserIds: [] });
    expect(trimA.status).toBe(200);

    const saveKpi = await request(app)
      .patch(`/api/kpis/corporate/${kpi.body.id}`)
      .set(managerHeaders)
      .send({ specificObjective: "Process KPI updated" });
    expect(saveKpi.status).toBe(200);

    const initBRow = await prisma.corporateKpiInitiative.findUniqueOrThrow({
      where: { id: initB.body.id },
      include: { responsibleUsers: true }
    });
    expect(initBRow.responsibleUsers.map((row) => row.userId)).toEqual([userB.id]);
  });
});
