import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { StandardsKpiKind, StandardsStage } from "#prisma";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { deriveStandardsMonths, fiscalMonthIndex } from "../src/standardsSync.js";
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
    throw new Error("No active fiscal year in database — create one for standards sync tests");
  }
  return fy;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("deriveStandardsMonths", () => {
  it("maps published standards to fiscal months for SectorDeliverables", () => {
    const fy = { year: 2025, startMonth: 7, endMonth: 6 };
    const july = new Date("2025-08-15T12:00:00Z");
    const months = deriveStandardsMonths(
      [
        {
          proceduralStage: StandardsStage.PublishedStandard,
          publishedAt: july,
          updatedAt: july
        }
      ],
      StandardsKpiKind.SectorDeliverables,
      fy
    );
    const idx = fiscalMonthIndex(july, fy);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(months[idx]).toBe(1);
  });
});

describe("standards TC line progress API", () => {
  async function seedTcTeamLine() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYear = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Sync-Dept-${suffix}` });

    const tcManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `tc-owner-${suffix}@test.local`,
        name: "TC Owner",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    const tcMember = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `tc-member-${suffix}@test.local`,
        name: "TC Member",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-SYNC-${suffix}`,
        name: `Sync TC ${suffix}`,
        tcManagerUserId: tcManager.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Pipeline sync ${suffix}`,
        strategicObjective: "S",
        specificObjective: `i(b) sync ${suffix}`,
        measure: "Number",
        targetOutput: 20,
        weight: 6,
        fiscalYearId: fiscalYear.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus",
        autoExpandDepartments: false
      });
    expect(kpi.status).toBe(201);

    const initiative = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `${tc.body.code} — ${tc.body.name}`,
        technicalCommitteeId: tc.body.id,
        responsibleUserIds: [tcManager.body.id, tcMember.body.id]
      });
    expect(initiative.status).toBe(201);
    await request(app)
      .post("/api/kpis/cascade/departments")
      .set(managerHeaders)
      .send({ corporateKpiId: kpi.body.id, departmentIds: [dept.body.id] });
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

    const deptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: {
        corporateKpiId: kpi.body.id,
        departmentId: dept.body.id,
        corporateKpiInitiativeId: initiative.body.id
      }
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

    return {
      fiscalYear,
      tcManager,
      tcMember,
      deptKpi
    };
  }

  const userHeaders = (userId: string, role: "Manager" | "Employee") => ({
    "x-user-id": userId,
    "x-user-role": role
  });

  it("GET returns progress for assignees", async () => {
    const { fiscalYear, tcManager, deptKpi } = await seedTcTeamLine();

    const res = await request(app)
      .get(
        `/api/standards/tc-lines/${deptKpi.id}/progress?fiscalYearId=${fiscalYear.id}`
      )
      .set(userHeaders(tcManager.body.id, "Manager"));

    expect(res.status).toBe(200);
    expect(res.body.canEdit).toBe(true);
    expect(res.body.standardsKpiKind).toBe("PipelineStatus");
    expect(res.body.projects).toEqual([]);
  });

  it("PUT syncs derived months to owner and members", async () => {
    const { fiscalYear, tcManager, tcMember, deptKpi } = await seedTcTeamLine();

    const put = await request(app)
      .put(`/api/standards/tc-lines/${deptKpi.id}/progress`)
      .set(userHeaders(tcManager.body.id, "Manager"))
      .send({
        fiscalYearId: fiscalYear.id,
        projects: [
          {
            projectRef: `NWIP-${deptKpi.id.slice(0, 6)}`,
            documentType: "NWIP",
            proceduralStage: "Proposal"
          }
        ]
      });

    expect(put.status).toBe(200);
    expect(put.body.syncedScorecardIds.length).toBe(2);
    expect(put.body.projects).toHaveLength(1);

    const ownerSc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: tcManager.body.id, departmentKpiId: deptKpi.id } }
    });
    const memberSc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: tcMember.body.id, departmentKpiId: deptKpi.id } }
    });

    const ownerMonths = [
      ownerSc.month1, ownerSc.month2, ownerSc.month3, ownerSc.month4,
      ownerSc.month5, ownerSc.month6, ownerSc.month7, ownerSc.month8,
      ownerSc.month9, ownerSc.month10, ownerSc.month11, ownerSc.month12
    ];
    const memberMonths = [
      memberSc.month1, memberSc.month2, memberSc.month3, memberSc.month4,
      memberSc.month5, memberSc.month6, memberSc.month7, memberSc.month8,
      memberSc.month9, memberSc.month10, memberSc.month11, memberSc.month12
    ];
    expect(ownerMonths.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
    expect(memberMonths).toEqual(ownerMonths);
  });

  it("rejects PUT from non-owner assignee", async () => {
    const { fiscalYear, tcMember, deptKpi } = await seedTcTeamLine();

    const res = await request(app)
      .put(`/api/standards/tc-lines/${deptKpi.id}/progress`)
      .set(userHeaders(tcMember.body.id, "Employee"))
      .send({
        fiscalYearId: fiscalYear.id,
        projects: [
          {
            projectRef: "DENIED-001",
            documentType: "NWIP",
            proceduralStage: "Preliminary"
          }
        ]
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/process owner/i);
  });
});
