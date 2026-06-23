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
    throw new Error("No active fiscal year in database — create one for standards pipeline tests");
  }
  return fy;
}

const userHeaders = (userId: string, role: "Manager" | "Employee") => ({
  "x-user-id": userId,
  "x-user-role": role
});

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("standards pipeline report API", () => {
  async function seedPipelineFixture() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYear = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Pipe-Dept-${suffix}` });

    const tcManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `pipe-tc-${suffix}@test.local`,
        name: "Pipe TC Owner",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });
    const tcMember = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `pipe-member-${suffix}@test.local`,
        name: "Pipe TC Member",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });
    const outsider = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `pipe-outsider-${suffix}@test.local`,
        name: "Outsider",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-PIPE-${suffix}`,
        name: `Pipeline TC ${suffix}`,
        tcManagerUserId: tcManager.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Pipeline report ${suffix}`,
        strategicObjective: "S",
        specificObjective: `i(b) pipe ${suffix}`,
        measure: "Number",
        targetOutput: 20,
        weight: 6,
        fiscalYearId: fiscalYear.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus",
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
    const auto = await request(app)
      .post(`/api/kpis/cascade/auto-from-corporate/${kpi.body.id}`)
      .set(managerHeaders);
    expect(auto.status).toBe(201);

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

    const put = await request(app)
      .put(`/api/standards/tc-lines/${deptKpi.id}/progress`)
      .set(userHeaders(tcManager.body.id, "Manager"))
      .send({
        fiscalYearId: fiscalYear.id,
        projects: [
          {
            projectRef: `NWIP-${suffix}`,
            documentType: "NWIP",
            proceduralStage: "Proposal"
          },
          {
            projectRef: `WD-${suffix}`,
            documentType: "WD-ARS",
            proceduralStage: "Committee"
          }
        ]
      });
    expect(put.status).toBe(200);

    return { fiscalYear, tcManager, tcMember, outsider, deptKpi };
  }

  it("returns funnel and summary for authorized managers", async () => {
    const { fiscalYear, tcManager } = await seedPipelineFixture();

    const res = await request(app)
      .get(`/api/reports/standards-pipeline?fiscalYearId=${fiscalYear.id}`)
      .set(userHeaders(tcManager.body.id, "Manager"));

    expect(res.status).toBe(200);
    expect(res.body.summary.totalProjects).toBeGreaterThanOrEqual(2);
    expect(res.body.summary.pipelineCount).toBeGreaterThanOrEqual(2);
    expect(res.body.funnel).toHaveLength(8);
    expect(res.body.byTechnicalCommittee.length).toBeGreaterThan(0);
    const refs = res.body.recentActivity.map((row: { projectRef: string }) => row.projectRef);
    expect(refs.some((ref: string) => ref.startsWith("NWIP-"))).toBe(true);
  });

  it("denies access to unrelated employees", async () => {
    const { fiscalYear, outsider } = await seedPipelineFixture();

    const res = await request(app)
      .get(`/api/reports/standards-pipeline?fiscalYearId=${fiscalYear.id}`)
      .set(userHeaders(outsider.body.id, "Employee"));

    expect(res.status).toBe(403);
  });

  it("allows TC process owners who are employees", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYear = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Emp-TC-${suffix}` });

    const employeeOwner = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `emp-tc-${suffix}@test.local`,
        name: "Employee TC Owner",
        roleId: employeeRole.id,
        departmentId: dept.body.id
      });

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-EMP-${suffix}`,
        name: `Employee TC ${suffix}`,
        tcManagerUserId: employeeOwner.body.id
      });

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Employee TC line ${suffix}`,
        strategicObjective: "S",
        specificObjective: `i(b) emp ${suffix}`,
        measure: "Number",
        targetOutput: 10,
        weight: 5,
        fiscalYearId: fiscalYear.id,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus",
        technicalCommitteeId: tc.body.id
      });
    expect(kpi.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: `Line ${suffix}`, responsibleUserIds: [employeeOwner.body.id] });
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
    await prisma.individualKPICascaded.updateMany({
      where: { departmentKpiId: deptKpi.id, fiscalYearId: fiscalYear.id },
      data: { isProcessOwner: false }
    });
    const assignment = await prisma.individualKPICascaded.findFirstOrThrow({
      where: { departmentKpiId: deptKpi.id, userId: employeeOwner.body.id }
    });
    await prisma.individualKPICascaded.update({
      where: { id: assignment.id },
      data: { isProcessOwner: true }
    });

    const res = await request(app)
      .get(`/api/reports/standards-pipeline?fiscalYearId=${fiscalYear.id}`)
      .set(userHeaders(employeeOwner.body.id, "Employee"));

    expect(res.status).toBe(200);
  });

  it("emits StandardsProgressUpdated for TC members after PUT", async () => {
    const { fiscalYear, tcManager, tcMember, deptKpi } = await seedPipelineFixture();

    await prisma.appNotification.deleteMany({
      where: { userId: tcMember.body.id, type: "StandardsProgressUpdated" }
    });

    const put = await request(app)
      .put(`/api/standards/tc-lines/${deptKpi.id}/progress`)
      .set(userHeaders(tcManager.body.id, "Manager"))
      .send({
        fiscalYearId: fiscalYear.id,
        projects: [
          {
            projectRef: `UPD-${deptKpi.id.slice(0, 6)}`,
            documentType: "NWIP",
            proceduralStage: "Committee"
          }
        ]
      });
    expect(put.status).toBe(200);

    const notifications = await prisma.appNotification.findMany({
      where: { userId: tcMember.body.id, type: "StandardsProgressUpdated" },
      orderBy: { createdAt: "desc" }
    });
    expect(notifications.length).toBeGreaterThan(0);
    expect(notifications[0]?.departmentKpiId).toBe(deptKpi.id);
    expect(notifications[0]?.title).toMatch(/standards progress synced/i);
  });
});
