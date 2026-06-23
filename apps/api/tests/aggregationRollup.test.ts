import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { KpiAggregationMode } from "#prisma";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import {
  rollupDepartmentKpiMonths,
  validateTargetPartition,
  weightedAchievementMonths
} from "../src/sharedKpiPerformance.js";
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
    throw new Error("No active fiscal year in database — create one for aggregation roll-up tests");
  }
  return fy.id;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("validateTargetPartition", () => {
  it("accepts targets that sum to parent within tolerance", () => {
    expect(validateTargetPartition([40, 35, 25], 100).ok).toBe(true);
  });

  it("rejects targets that do not partition parent", () => {
    expect(validateTargetPartition([40, 35, 20], 100).ok).toBe(false);
  });
});

describe("weightedAchievementMonths", () => {
  it("matches manual weighted achievement calculation", () => {
    const months = weightedAchievementMonths(
      [
        { months: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], weight: 60, targetOutput: 100 },
        { months: [5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], weight: 40, targetOutput: 50 }
      ],
      "Number",
      100
    );
    // assignee1: 10% achieve, assignee2: 10% achieve → weighted 10% → month1 = 10
    expect(months[0]).toBeCloseTo(10, 4);
  });
});

describe("rollupDepartmentKpiMonths", () => {
  async function seedSharedLine() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Rollup-Dept-${suffix}` });
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const users = [];
    for (let i = 0; i < 3; i++) {
      const user = await request(app)
        .post("/api/ref/users")
        .set(adminHeaders)
        .send({
          email: `rollup-user-${suffix}-${i}@test.local`,
          name: `Rollup User ${i}`,
          roleId: employeeRole.id,
          departmentId: dept.body.id
        });
      users.push(user.body);
    }

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Shared KPI ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Shared KPI ${suffix}`,
        measure: "Number",
        targetOutput: 100,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        aggregationMode: "SharedOutcome"
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Line ${suffix}`,
        sortOrder: 1,
        responsibleUserIds: users.map((u: { id: string }) => u.id)
      });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    const deptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: { corporateKpiId: kpi.body.id, departmentId: dept.body.id }
    });

    const assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId, isActive: true },
      include: { scorecards: true }
    });
    expect(assignments.length).toBe(3);

    const owner = assignments[0]!;
    await prisma.individualKPICascaded.update({
      where: { id: owner.id },
      data: { isProcessOwner: true }
    });

    for (const assignment of assignments) {
      const monthValue = assignment.id === owner.id ? 42 : 100;
      await prisma.individualScorecardSelfAssessment.update({
        where: { id: assignment.scorecards[0]!.id },
        data: {
          month1: monthValue,
          month2: monthValue,
          month3: monthValue
        }
      });
    }

    const corp = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } });
    return { deptKpi, fiscalYearId, corp, owner };
  }

  it("SharedOutcome uses process owner SSOT, not sum of assignees", async () => {
    const { deptKpi, fiscalYearId, corp } = await seedSharedLine();
    const result = await rollupDepartmentKpiMonths(deptKpi.id, fiscalYearId, {
      aggregationMode: corp.aggregationMode,
      measure: corp.measure,
      targetOutput: deptKpi.targetOutput,
      corporateKpiId: corp.id
    });
    expect(result.rollupSource).toBe("processOwner");
    expect(result.months[0]).toBe(42);
    expect(result.months[0]).not.toBe(300);
  });

  it("flags pendingProcessOwner when SharedOutcome has no owner", async () => {
    const { deptKpi, fiscalYearId, corp } = await seedSharedLine();
    await prisma.individualKPICascaded.updateMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId },
      data: { isProcessOwner: false }
    });
    const result = await rollupDepartmentKpiMonths(deptKpi.id, fiscalYearId, {
      aggregationMode: KpiAggregationMode.SharedOutcome,
      measure: corp.measure,
      targetOutput: deptKpi.targetOutput,
      corporateKpiId: corp.id
    });
    expect(result.pendingProcessOwner).toBe(true);
    expect(result.months.every((value) => value === 0)).toBe(true);
  });

  it("DecomposedSum sums assignee slices", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Decomp-Dept-${suffix}` });
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");
    const targets = [40, 35, 25];
    const users = [];
    for (let i = 0; i < 3; i++) {
      const user = await request(app)
        .post("/api/ref/users")
        .set(adminHeaders)
        .send({
          email: `decomp-${suffix}-${i}@test.local`,
          name: `Decomp ${i}`,
          roleId: employeeRole.id,
          departmentId: dept.body.id
        });
      users.push(user.body);
    }

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Decomposed ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Decomposed ${suffix}`,
        measure: "Number",
        targetOutput: 100,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        aggregationMode: "DecomposedSum"
      });
    expect(kpi.status).toBe(201);
    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Line ${suffix}`,
        responsibleUserIds: users.map((u: { id: string }) => u.id)
      });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    const deptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: { corporateKpiId: kpi.body.id, departmentId: dept.body.id }
    });

    const assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId },
      include: { scorecards: true }
    });
    for (let i = 0; i < assignments.length; i++) {
      const assignment = assignments[i]!;
      await prisma.individualKPICascaded.update({
        where: { id: assignment.id },
        data: { targetOutput: targets[i] }
      });
      await prisma.individualScorecardSelfAssessment.update({
        where: { id: assignment.scorecards[0]!.id },
        data: { month1: targets[i], targetOutput: targets[i] }
      });
    }

    const corp = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } });
    const result = await rollupDepartmentKpiMonths(deptKpi.id, fiscalYearId, {
      aggregationMode: corp.aggregationMode,
      measure: corp.measure,
      targetOutput: 100,
      corporateKpiId: corp.id
    });
    expect(result.rollupSource).toBe("decomposed");
    expect(result.months[0]).toBe(100);
  });

  it("SharedOutcome roll-up uses moderated months when signal is moderated", async () => {
    const { deptKpi, fiscalYearId, corp, owner } = await seedSharedLine();
    const scorecard = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpiId: owner.id }
    });
    await prisma.individualScorecardSelfAssessment.update({
      where: { id: scorecard.id },
      data: {
        month1: 100,
        moderatedMonth1: 55,
        moderatedMonth2: 55,
        moderatedMonth3: 55,
        status: "Moderated"
      }
    });

    const selfResult = await rollupDepartmentKpiMonths(
      deptKpi.id,
      fiscalYearId,
      {
        aggregationMode: corp.aggregationMode,
        measure: corp.measure,
        targetOutput: deptKpi.targetOutput,
        corporateKpiId: corp.id
      },
      "self"
    );
    const moderatedResult = await rollupDepartmentKpiMonths(
      deptKpi.id,
      fiscalYearId,
      {
        aggregationMode: corp.aggregationMode,
        measure: corp.measure,
        targetOutput: deptKpi.targetOutput,
        corporateKpiId: corp.id
      },
      "moderated"
    );

    expect(selfResult.months[0]).toBe(100);
    expect(moderatedResult.months[0]).toBe(55);
  });
});

describe("shared outcome month PATCH enforcement", () => {
  it("rejects month edits from non-process-owner on SharedOutcome lines", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Patch-Dept-${suffix}` });
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const user = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `patch-nonowner-${suffix}@test.local`,
        name: "Non Owner",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Patch Shared ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Patch Shared ${suffix}`,
        measure: "Number",
        targetOutput: 50,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        aggregationMode: "SharedOutcome"
      });
    expect(kpi.status).toBe(201);
    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: `Line ${suffix}`, responsibleUserIds: [user.body.id] });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { userId: user.body.id, fiscalYearId },
      include: { scorecards: true }
    });
    const scorecardId = assignment.scorecards[0]!.id;

    const denied = await request(app)
      .patch(`/api/scorecards/${scorecardId}/months`)
      .set({ "x-user-id": user.body.id, "x-user-role": "Employee" })
      .send({ version: 1, month1: 99 });
    expect(denied.status).toBe(403);
  });

  it("syncs process owner months to co-assignees on SharedOutcome lines", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Sync-Dept-${suffix}` });
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const ownerUser = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `sync-owner-${suffix}@test.local`,
        name: "Process Owner",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });
    const memberUser = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `sync-member-${suffix}@test.local`,
        name: "Co Assignee",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Sync Shared ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Sync Shared ${suffix}`,
        measure: "Number",
        targetOutput: 50,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        aggregationMode: "SharedOutcome",
        responsibleUserIds: [ownerUser.body.id, memberUser.body.id]
      });
    expect(kpi.status).toBe(201);
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });

    const deptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: { corporateKpiId: kpi.body.id, departmentId: dept.body.id }
    });
    const assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId, isActive: true },
      include: { scorecards: true }
    });
    const ownerAssignment = assignments.find((row) => row.userId === ownerUser.body.id)!;
    const memberAssignment = assignments.find((row) => row.userId === memberUser.body.id)!;
    await prisma.individualKPICascaded.update({
      where: { id: ownerAssignment.id },
      data: { isProcessOwner: true }
    });

    const ownerPatch = await request(app)
      .patch(`/api/scorecards/${ownerAssignment.scorecards[0]!.id}/months`)
      .set({ "x-user-id": ownerUser.body.id, "x-user-role": "Employee" })
      .send({ version: 1, month1: 12, month2: 8 });
    expect(ownerPatch.status).toBe(200);

    const memberSc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { id: memberAssignment.scorecards[0]!.id }
    });
    expect(memberSc.month1).toBe(12);
    expect(memberSc.month2).toBe(8);
  });
});
