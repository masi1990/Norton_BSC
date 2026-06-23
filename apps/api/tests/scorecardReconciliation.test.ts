import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { StandardsKpiKind, StandardsStage } from "@prisma/client";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import {
  repairStandardsSsotDrift,
  runScorecardSsotReconciliation
} from "../src/scorecardReconciliation.js";
import { syncAssignmentSnapshotsToScorecards } from "../src/scorecardSnapshotSync.js";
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
    throw new Error("No active fiscal year in database — create one for reconciliation tests");
  }
  return fy;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("syncAssignmentSnapshotsToScorecards", () => {
  it("updates weight/target only on Draft scorecards", async () => {
    const draft = await prisma.individualScorecardSelfAssessment.findFirst({
      where: { status: "Draft" },
      select: { id: true, individualKpiId: true, weight: true, targetOutput: true }
    });
    if (!draft) return;

    const nextWeight = draft.weight + 1;
    const nextTarget = draft.targetOutput + 1;
    await syncAssignmentSnapshotsToScorecards(prisma, {
      individualKpiIds: [draft.individualKpiId],
      weight: nextWeight,
      targetOutput: nextTarget
    });
    const refreshedDraft = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
      where: { id: draft.id }
    });
    expect(refreshedDraft.weight).toBe(nextWeight);
    expect(refreshedDraft.targetOutput).toBe(nextTarget);

    const submitted = await prisma.individualScorecardSelfAssessment.findFirst({
      where: { status: { not: "Draft" } },
      select: { id: true, individualKpiId: true, weight: true }
    });
    if (!submitted) return;

    const submittedWeight = submitted.weight;
    await syncAssignmentSnapshotsToScorecards(prisma, {
      individualKpiIds: [submitted.individualKpiId],
      weight: submittedWeight + 50
    });
    const refreshedSubmitted = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
      where: { id: submitted.id }
    });
    expect(refreshedSubmitted.weight).toBe(submittedWeight);
  });
});

describe("scorecard SSOT reconciliation", () => {
  async function seedDriftedStandardsLine() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYear = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Recon-Dept-${suffix}` });

    const tcManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `recon-tc-${suffix}@test.local`,
        name: "Recon TC Owner",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    const tcMember = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `recon-member-${suffix}@test.local`,
        name: "Recon Member",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-RECON-${suffix}`,
        name: `Recon TC ${suffix}`,
        tcManagerUserId: tcManager.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Recon line ${suffix}`,
        strategicObjective: "S",
        specificObjective: `recon ${suffix}`,
        measure: "Number",
        targetOutput: 20,
        weight: 6,
        fiscalYearId: fiscalYear.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        isStandardsKpi: true,
        standardsKpiKind: StandardsKpiKind.PipelineStatus,
        technicalCommitteeId: tc.body.id
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Line ${suffix}`,
        responsibleUserIds: [tcManager.body.id, tcMember.body.id]
      });
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);

    const deptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: { corporateKpiId: kpi.body.id, departmentId: dept.body.id }
    });

    const assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId: fiscalYear.id, isActive: true }
    });
    await prisma.individualKPICascaded.updateMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId: fiscalYear.id },
      data: { isProcessOwner: false }
    });
    const ownerAssignment = assignments.find((row) => row.userId === tcManager.body.id)!;
    await prisma.individualKPICascaded.update({
      where: { id: ownerAssignment.id },
      data: { isProcessOwner: true }
    });

    await prisma.standardsProjectProgress.create({
      data: {
        projectRef: `NWIP-${suffix}`,
        documentType: "NWIP",
        proceduralStage: StandardsStage.Proposal,
        fiscalYearId: fiscalYear.id,
        departmentKpiId: deptKpi.id,
        enteredByUserId: tcManager.body.id
      }
    });

    for (const assignment of assignments) {
      const scorecard = await prisma.individualScorecardSelfAssessment.findFirst({
        where: { individualKpiId: assignment.id }
      });
      if (scorecard) {
        await prisma.individualScorecardSelfAssessment.update({
          where: { id: scorecard.id },
          data: { month1: 0, month2: 0, month3: 0 }
        });
      }
    }

    return { fiscalYear, deptKpi, assignments };
  }

  it("detects standards month drift", async () => {
    const { fiscalYear, deptKpi } = await seedDriftedStandardsLine();

    const report = await runScorecardSsotReconciliation(fiscalYear.id);
    expect(report).not.toBeNull();
    expect(report!.driftCount).toBeGreaterThan(0);
    expect(report!.drifts.some((row) => row.kind === "standards_months")).toBe(true);
    expect(report!.drifts.some((row) => row.departmentKpiId === deptKpi.id)).toBe(true);
  });

  it("repairs standards month drift", async () => {
    const { fiscalYear, deptKpi } = await seedDriftedStandardsLine();

    const before = await runScorecardSsotReconciliation(fiscalYear.id);
    expect(before!.driftCount).toBeGreaterThan(0);

    const repair = await repairStandardsSsotDrift({
      fiscalYearId: fiscalYear.id,
      departmentKpiIds: [deptKpi.id]
    });
    expect(repair.repairedLines).toBe(1);
    expect(repair.syncedScorecardIds.length).toBeGreaterThan(0);

    const after = await runScorecardSsotReconciliation(fiscalYear.id);
    const lineDrifts = after!.drifts.filter(
      (row) => row.departmentKpiId === deptKpi.id && row.kind === "standards_months"
    );
    expect(lineDrifts).toHaveLength(0);
  });

  it("exposes reconciliation via admin API", async () => {
    const { fiscalYear } = await seedDriftedStandardsLine();

    const res = await request(app)
      .get(`/api/admin/reconciliation/scorecard-ssot?fiscalYearId=${fiscalYear.id}`)
      .set(managerHeaders);

    expect(res.status).toBe(200);
    expect(res.body.fiscalYearId).toBe(fiscalYear.id);
    expect(typeof res.body.driftCount).toBe("number");
  });
});
