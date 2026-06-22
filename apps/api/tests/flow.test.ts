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

describe("MVP flow", () => {
  it("creates KPI, cascades, initializes scorecard, and computes values", async () => {
    const role = await ensureRole("Employee", adminHeaders);
    const user = await createTestUser(adminHeaders, role.id, "Staff One");
    const dept = await createTestDepartment("ICT", adminHeaders);
    const { fiscalYearId: fyId } = await createActiveTestPlanningContext("MVP-Flow", {
      ...adminHeaders,
      "x-user-role": "Manager"
    });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: `Customer Complaints Resolved ${testSuffix()}`,
        strategicObjective: "Improve service quality",
        specificObjective: "Resolve customer complaints",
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
        title: "Complaint desk initiative",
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

    const update = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        month1: 10,
        month2: 15,
        month3: 5,
        narrative: "Quarter started well."
      });
    expect(update.status).toBe(200);
    expect(update.body.q1Total).toBe(30);
    expect(update.body.q1Achieve).toBe(30);
    expect(update.body.q1Weighted).toBe(0);
    expect(update.body.status).toBe("Submitted");

    const managerQueue = await request(app)
      .get("/api/manager/queue")
      .set({ "x-user-id": "manager-1", "x-user-role": "Manager" });
    expect(managerQueue.status).toBe(200);
    expect(managerQueue.body.count).toBeGreaterThanOrEqual(1);
    expect(
      managerQueue.body.items.some((item: { scorecardId: string }) => item.scorecardId === scorecard.id)
    ).toBe(true);

    const preliminary = await request(app)
      .post(`/api/moderation/${scorecard.id}/preliminary`)
      .set({ "x-user-id": "manager-1", "x-user-role": "Manager" })
      .send({
        recommendation: "Moderated",
        rationale: "Performance is within expected trajectory"
      });
    expect(preliminary.status).toBe(201);

    const finalize = await request(app)
      .post(`/api/moderation/${scorecard.id}/finalize`)
      .set({ "x-user-id": "moderator-1", "x-user-role": "Manager" })
      .send({
        status: "Moderated",
        rationale: "Calibrated with panel baseline"
      });
    expect(finalize.status).toBe(200);
    expect(["Moderated", "Approved"]).toContain(finalize.body.status);

    const narrative = await request(app)
      .post(`/api/scorecards/${scorecard.id}/narrative`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        summary: "Solid quarter with clear throughput gains",
        blockers: "Cross-team dependency delays",
        correctiveAction: "Weekly sync with stakeholder teams",
        timeline: "Apply in Q2 weeks 1-4"
      });
    expect(narrative.status).toBe(201);

    const evidence = await request(app)
      .post(`/api/scorecards/${scorecard.id}/evidence`)
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        fileName: "q1-report.pdf",
        fileUrl: "https://example.com/q1-report.pdf",
        valid: true,
        complete: true,
        timely: true,
        independent: true,
        confidence: 0.9
      });
    expect(evidence.status).toBe(201);

    const reminderUpdate = await request(app)
      .put("/api/reminders/preferences/me")
      .set({ "x-user-id": user.id, "x-user-role": "Employee" })
      .send({
        enabled: true,
        timezone: "UTC",
        language: "en",
        digestMode: "daily_digest",
        frequency: "daily",
        triggerTypes: ["missing_entry", "due_soon"],
        sendTimeLocal: "09:00"
      });
    expect(reminderUpdate.status).toBe(200);

    const audits = await prisma.auditLog.findMany();
    expect(audits.length).toBeGreaterThan(0);
  });

  it("creates strategy hierarchy in defined order", async () => {
    const suffix = testSuffix();
    const { periodId, fiscalYearId } = await createActiveTestPlanningContext(
      `SP-Hierarchy-${suffix}`,
      { ...adminHeaders, "x-user-role": "Manager" }
    );

    const goal = await request(app).post("/api/ref/goals").set(adminHeaders).send({
      title: `Improve citizen service delivery ${suffix}`,
      strategicPeriodId: periodId,
      fiscalYearId
    });
    expect(goal.status).toBe(201);

    const objective = await request(app).post("/api/ref/strategic-objectives").set(adminHeaders).send({
      title: `Reduce service turnaround time ${suffix}`,
      goalId: goal.body.id
    });
    expect(objective.status).toBe(201);

    const outcome = await request(app).post("/api/ref/strategic-outcomes").set(adminHeaders).send({
      title: `Faster issue closure rates ${suffix}`,
      strategicObjectiveId: objective.body.id
    });
    expect(outcome.status).toBe(201);

    const action = await request(app).post("/api/ref/key-strategic-actions").set(adminHeaders).send({
      title: `Digitize intake and triage ${suffix}`,
      strategicOutcomeId: outcome.body.id
    });
    expect(action.status).toBe(201);

    const kpi = await request(app).post("/api/ref/strategic-kpis").set(adminHeaders).send({
      title: `Average case closure days ${suffix}`,
      keyStrategicActionId: action.body.id,
      fiscalYearId
    });
    expect(kpi.status).toBe(201);

    const goals = await request(app).get("/api/ref/goals").set(adminHeaders);
    const kpis = await request(app).get("/api/ref/strategic-kpis").set(adminHeaders);
    expect(goals.status).toBe(200);
    expect(kpis.status).toBe(200);
    expect(goals.body.some((row: { id: string }) => row.id === goal.body.id)).toBe(true);
    expect(kpis.body.some((row: { id: string }) => row.id === kpi.body.id)).toBe(true);
  });
});
