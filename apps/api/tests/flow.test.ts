import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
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

describe("MVP flow", () => {
  it("creates KPI, cascades, initializes scorecard, and computes values", async () => {
    const role = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name: "Employee" });
    const user = await request(app).post("/api/ref/users").set(adminHeaders).send({
      email: "staff1@example.com",
      name: "Staff One",
      roleId: role.body.id
    });
    const dept = await request(app).post("/api/ref/departments").set(adminHeaders).send({ name: "ICT" });
    const fy = await request(app).post("/api/ref/fiscal-years").set(adminHeaders).send({ year: 2026 });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        title: "Customer Complaints Resolved",
        strategicObjective: "Improve service quality",
        specificObjective: "Resolve customer complaints",
        measure: "Number",
        targetOutput: 100,
        weight: 20,
        fiscalYearId: fy.body.id
      });
    expect(kpi.status).toBe(201);
    const init = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({ title: "Complaint desk initiative", sortOrder: 20, targetOutput: 100 });
    expect(init.status).toBe(201);

    const depCascade = await request(app)
      .post("/api/kpis/cascade/departments")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        corporateKpiId: kpi.body.id,
        departmentIds: [dept.body.id]
      });
    expect(depCascade.status).toBe(201);

    const indivCascade = await request(app)
      .post("/api/kpis/cascade/individuals")
      .set({ ...adminHeaders, "x-user-role": "Manager" })
      .send({
        departmentKpiId: depCascade.body[0].id,
        userIds: [user.body.id],
        fiscalYearId: fy.body.id
      });
    expect(indivCascade.status).toBe(201);

    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow();

    const update = await request(app)
      .patch(`/api/scorecards/${scorecard.id}/months`)
      .set({ "x-user-id": user.body.id, "x-user-role": "Employee" })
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
    expect(managerQueue.body.count).toBe(1);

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
    expect(finalize.body.status).toBe("Moderated");

    const narrative = await request(app)
      .post(`/api/scorecards/${scorecard.id}/narrative`)
      .set({ "x-user-id": user.body.id, "x-user-role": "Employee" })
      .send({
        summary: "Solid quarter with clear throughput gains",
        blockers: "Cross-team dependency delays",
        correctiveAction: "Weekly sync with stakeholder teams",
        timeline: "Apply in Q2 weeks 1-4"
      });
    expect(narrative.status).toBe(201);

    const evidence = await request(app)
      .post(`/api/scorecards/${scorecard.id}/evidence`)
      .set({ "x-user-id": user.body.id, "x-user-role": "Employee" })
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
      .set({ "x-user-id": user.body.id, "x-user-role": "Employee" })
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
    const period = await request(app).post("/api/ref/strategic-periods").set(adminHeaders).send({
      name: "SP 2026-2030",
      startYear: 2026,
      endYear: 2030
    });
    expect(period.status).toBe(201);

    const fiscalYear = await request(app).post("/api/ref/fiscal-years").set(adminHeaders).send({
      year: 2026,
      strategicPeriodId: period.body.id
    });
    expect(fiscalYear.status).toBe(201);

    const goal = await request(app).post("/api/ref/goals").set(adminHeaders).send({
      title: "Improve citizen service delivery",
      strategicPeriodId: period.body.id,
      fiscalYearId: fiscalYear.body.id
    });
    expect(goal.status).toBe(201);

    const objective = await request(app).post("/api/ref/strategic-objectives").set(adminHeaders).send({
      title: "Reduce service turnaround time",
      goalId: goal.body.id
    });
    expect(objective.status).toBe(201);

    const outcome = await request(app).post("/api/ref/strategic-outcomes").set(adminHeaders).send({
      title: "Faster issue closure rates",
      strategicObjectiveId: objective.body.id
    });
    expect(outcome.status).toBe(201);

    const action = await request(app).post("/api/ref/key-strategic-actions").set(adminHeaders).send({
      title: "Digitize intake and triage",
      strategicOutcomeId: outcome.body.id
    });
    expect(action.status).toBe(201);

    const kpi = await request(app).post("/api/ref/strategic-kpis").set(adminHeaders).send({
      title: "Average case closure days",
      keyStrategicActionId: action.body.id,
      fiscalYearId: fiscalYear.body.id
    });
    expect(kpi.status).toBe(201);

    const goals = await request(app).get("/api/ref/goals").set(adminHeaders);
    const kpis = await request(app).get("/api/ref/strategic-kpis").set(adminHeaders);
    expect(goals.status).toBe(200);
    expect(kpis.status).toBe(200);
    expect(goals.body.length).toBe(1);
    expect(kpis.body.length).toBe(1);
  });
});
