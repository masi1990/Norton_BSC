import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { CONFLICT_REFRESH_MESSAGE } from "../src/optimisticLock.js";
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

describe("optimistic locking", () => {
  it("rejects scorecard month saves when expectedUpdatedAt is stale", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Lock Staff");
    const dept = await createTestDepartment("Lock-ICT", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("Lock-Flow", {
      ...adminHeaders,
      "x-user-role": "Manager"
    });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: `Lock KPI ${testSuffix()}`,
        strategicObjective: "Improve service quality",
        specificObjective: "Resolve complaints",
        measure: "Number",
        targetOutput: 100,
        weight: 20,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [user.id]
      });
    expect(kpi.status).toBe(201);

    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: "Lock initiative",
        sortOrder: 20,
        targetOutput: 100,
        responsibleUserIds: [user.id]
      });
    expect(init.status).toBe(201);

    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set({ ...adminHeaders, "x-user-role": "Manager" });
    expect(auto.status).toBe(201);

    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: user.id, fiscalYearId: fyId } }
    });
    const staleUpdatedAt = scorecard.updatedAt.toISOString();

    await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({ month1: 5 });

    const conflict = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        expectedUpdatedAt: staleUpdatedAt,
        month2: 8
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("OPTIMISTIC_LOCK");
    expect(conflict.body.error).toBe(CONFLICT_REFRESH_MESSAGE);
  });

  it("rejects weight redistribution when assignment expectedUpdatedAt is stale", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Weight Lock Staff");
    const dept = await createTestDepartment("Weight-ICT", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("Weight-Lock", {
      ...adminHeaders,
      "x-user-role": "Manager"
    });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: `Weight Lock KPI ${testSuffix()}`,
        strategicObjective: "Improve service quality",
        specificObjective: "Resolve complaints",
        measure: "Number",
        targetOutput: 100,
        weight: 20,
        fiscalYearId: fyId,
        owningDepartmentId: dept.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.id],
        responsibleUserIds: [user.id]
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: "Weight initiative",
        sortOrder: 20,
        targetOutput: 100,
        responsibleUserIds: [user.id]
      });

    await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set({ ...adminHeaders, "x-user-role": "Manager" });

    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.id, fiscalYearId: fyId }
    });
    const staleUpdatedAt = assignment.updatedAt.toISOString();

    await request(app)
      .put(`/api/users/${user.id}/scorecard-assignments/redistribute`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        fiscalYearId: fyId,
        assignments: [{ id: assignment.id, weight: 10 }]
      });

    const conflict = await request(app)
      .put(`/api/users/${user.id}/scorecard-assignments/redistribute`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        fiscalYearId: fyId,
        assignments: [{ id: assignment.id, weight: 12, expectedUpdatedAt: staleUpdatedAt }]
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("OPTIMISTIC_LOCK");
  });
});
