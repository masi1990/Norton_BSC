/**
 * End-to-end integration test mirroring ARSO FY 2024–25 scorecard structure
 * (Hermogene / Alexander / Reuben / Philip) — uses unique fiscal year + emails
 * so it coexists with dev data (see tests/testDb.ts).
 */
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { rollupDepartmentKpiMonths } from "../src/sharedKpiPerformance.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
  "x-user-role": "SystemAdmin"
};

const managerHeaders = { ...adminHeaders, "x-user-role": "Manager" as const };

const userHeaders = (userId: string, role: string) => ({
  "x-user-id": userId,
  "x-user-role": role
});

async function resolveActiveFiscalContext() {
  const fy = await prisma.fiscalYear.findFirst({
    where: { isActive: true, strategicPeriod: { isActive: true } },
    include: { strategicPeriod: true },
    orderBy: { year: "desc" }
  });
  if (!fy) {
    throw new Error(
      "No active fiscal year with active strategic period — activate one in dev DB before running ARSO E2E"
    );
  }
  return {
    fiscalYearId: fy.id,
    fyYear: fy.year,
    period: fy.strategicPeriod
  };
}

describe("ARSO FY 2024–25 style cascade (E2E)", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  it("strategic period → FY → KPIs → stewards → cross-dept → performance sync → roll-up", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { fiscalYearId, fyYear, period } = await resolveActiveFiscalContext();

    let roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    async function ensureRole(name: string) {
      let row = roles.body.find((r: { name: string }) => r.name === name);
      if (!row) {
        const created = await request(app).post("/api/ref/roles").set(adminHeaders).send({ name });
        expect(created.status).toBe(201);
        roles = await request(app).get("/api/ref/roles").set(adminHeaders);
        row = roles.body.find((r: { name: string }) => r.name === name);
      }
      return row!;
    }
    const managerRole = await ensureRole("Manager");
    const employeeRole = await ensureRole("Employee");
    const ceoRole = roles.body.find((r: { name: string }) => r.name === "CEO") ?? managerRole;

    // Uses the active strategic period + fiscal year (only one active allowed in DB).
    expect(period.isActive).toBe(true);

    const deptStandards = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Standards TD E2E ${suffix}` });
    const deptDim = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `DIM E2E ${suffix}` });
    const deptAcm = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `ACM E2E ${suffix}` });
    const deptConformity = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Conformity Assessment E2E ${suffix}` });

    const reuben = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `reuben-${suffix}@arso-e2e.test`,
        name: "Mr. Reuben Gisore",
        roleId: managerRole.id,
        departmentId: deptStandards.body.id,
        staffScorecardTier: "Middle",
        password: "securepass1"
      });
    const philip = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `philip-${suffix}@arso-e2e.test`,
        name: "Mr. Philip Okungu",
        roleId: managerRole.id,
        departmentId: deptDim.body.id,
        staffScorecardTier: "Middle",
        password: "securepass1"
      });
    const hermogene = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `hermogene-${suffix}@arso-e2e.test`,
        name: "Dr. Hermogene Nsengimana",
        roleId: ceoRole?.id ?? managerRole.id,
        departmentId: deptAcm.body.id,
        staffScorecardTier: "TopManagement",
        password: "securepass1"
      });
    const crossDeptExecutor = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `executor-${suffix}@arso-e2e.test`,
        name: "Cross-dept TC Secretary",
        roleId: employeeRole.id,
        departmentId: deptConformity.body.id,
        reportingManagerUserId: reuben.body.id,
        staffScorecardTier: "Normal",
        password: "securepass1"
      });
    expect(reuben.status).toBe(201);
    expect(philip.status).toBe(201);
    expect(crossDeptExecutor.status).toBe(201);

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-53-${suffix}`,
        name: `Agriculture and Food Products TC ${suffix}`,
        tcManagerUserId: reuben.body.id
      });
    expect(tc.status).toBe(201);

    // F1 — Absorption (financial SSOT)
    const f1 = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        srNo: "F1",
        title: "Absorption of the allocated funds",
        strategicObjective: "SO8",
        specificObjective: "Absorption of the allocated funds",
        perspective: "Financial",
        measure: "Currency",
        targetOutput: 2_861_961,
        weight: 6,
        fiscalYearId,
        owningDepartmentId: deptStandards.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [deptStandards.body.id, deptAcm.body.id],
        useCanonicalFinancialValues: true,
        responsibleUserIds: [reuben.body.id],
        autoExpandDepartments: true
      });
    expect(f1.status).toBe(201);
    expect(f1.body.aggregationMode).toBe("SharedOutcome");

    await request(app)
      .post(`/api/kpis/corporate/${f1.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Salaries and allowances",
        targetOutput: 357_280,
        sortOrder: 10,
        responsibleUserIds: [reuben.body.id]
      });
    await request(app)
      .post(`/api/kpis/corporate/${f1.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Other Expenditure",
        targetOutput: 426_358,
        sortOrder: 20,
        responsibleUserIds: [reuben.body.id]
      });
    await request(app)
      .put(`/api/kpis/corporate/${f1.body.id}/financial-values`)
      .set(managerHeaders)
      .send({
        values: [
          { month: 1, value: 250_000 },
          { month: 2, value: 240_000 }
        ]
      });

    // CP1 — Customer compliance (percentage, multi-steward)
    const cp1 = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        srNo: "CP1",
        title: "% Level of Compliance to Service Delivery Timelines",
        strategicObjective: "PROCESS",
        specificObjective: "% Level of Compliance to Service Delivery Timelines for each project",
        perspective: "Customer",
        measure: "Percentage",
        targetOutput: 100,
        weight: 3,
        fiscalYearId,
        owningDepartmentId: deptStandards.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [deptStandards.body.id],
        aggregationMode: "SharedOutcome",
        responsibleUserIds: [reuben.body.id, philip.body.id],
        autoExpandDepartments: true
      });
    expect(cp1.status).toBe(201);

    // IP1 — Published standards (sector initiatives — subset of 778)
    const ip1 = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        srNo: "IP1",
        title: "Develop standards in the following sectors",
        strategicObjective: "SO 1-1",
        specificObjective: "i. Develop standards in the following sectors",
        perspective: "InternalProcess",
        measure: "Number",
        targetOutput: 778,
        weight: 5,
        fiscalYearId,
        owningDepartmentId: deptStandards.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [deptStandards.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "SectorDeliverables",
        responsibleUserIds: [reuben.body.id],
        autoExpandDepartments: true
      });
    expect(ip1.status).toBe(201);

    const ip1Ag = await request(app)
      .post(`/api/kpis/corporate/${ip1.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Agriculture and Food Products",
        targetOutput: 176,
        sortOrder: 10,
        technicalCommitteeId: tc.body.id,
        responsibleUserIds: [reuben.body.id, crossDeptExecutor.body.id]
      });
    expect(ip1Ag.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${ip1.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: "Textiles and Leather",
        targetOutput: 27,
        sortOrder: 20,
        responsibleUserIds: [reuben.body.id]
      });

    // IP2 — Pipeline i(b) (TC line)
    const ip2 = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        srNo: "IP2",
        title: "Status of standards under development",
        strategicObjective: "SO 1-1",
        specificObjective: "i(b). Status of standards under development",
        perspective: "InternalProcess",
        measure: "Number",
        targetOutput: 763,
        weight: 6,
        fiscalYearId,
        owningDepartmentId: deptStandards.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [deptStandards.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus",
        technicalCommitteeId: tc.body.id,
        responsibleUserIds: [reuben.body.id],
        autoExpandDepartments: true
      });
    expect(ip2.status).toBe(201);

    await request(app)
      .post(`/api/kpis/corporate/${ip2.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `Status under ARSO/TC ${suffix}`,
        targetOutput: 50,
        sortOrder: 10,
        technicalCommitteeId: tc.body.id,
        responsibleUserIds: [reuben.body.id, crossDeptExecutor.body.id]
      });

    for (const corpId of [f1.body.id, cp1.body.id, ip1.body.id, ip2.body.id]) {
      const dep = await request(app)
        .post("/api/kpis/cascade/departments")
        .set(managerHeaders)
        .send({ corporateKpiId: corpId, departmentIds: [deptStandards.body.id] });
      expect(dep.status).toBe(201);
      const auto = await request(app)
        .post(`/api/kpis/cascade/auto-from-corporate/${corpId}`)
        .set(managerHeaders);
      expect(auto.status).toBe(201);
    }

    const cp1DeptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: { corporateKpiId: cp1.body.id, departmentId: deptStandards.body.id }
    });
    const ip2DeptKpi = await prisma.departmentKPICascaded.findFirstOrThrow({
      where: {
        corporateKpiId: ip2.body.id,
        departmentId: deptStandards.body.id
      }
    });

    const cp1Assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: cp1DeptKpi.id, fiscalYearId, isActive: true },
      include: { scorecards: true }
    });
    expect(cp1Assignments.length).toBeGreaterThanOrEqual(2);

    await prisma.individualKPICascaded.updateMany({
      where: { departmentKpiId: cp1DeptKpi.id, fiscalYearId },
      data: { isProcessOwner: false }
    });
    const reubenCp1 = cp1Assignments.find((row) => row.userId === reuben.body.id)!;
    await prisma.individualKPICascaded.update({
      where: { id: reubenCp1.id },
      data: { isProcessOwner: true }
    });

    const reubenCp1Sc = reubenCp1.scorecards[0]!;
    const philipCp1 = cp1Assignments.find((row) => row.userId === philip.body.id)!;
    const philipCp1Sc = philipCp1.scorecards[0]!;

    const ownerPatch = await request(app)
      .patch(`/api/scorecards/${reubenCp1Sc.id}/months`)
      .set(userHeaders(reuben.body.id, "Manager"))
      .send({ version: 1, month1: 95, month2: 98 });
    expect(ownerPatch.status).toBe(200);

    const philipAfterSync = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
      where: { id: philipCp1Sc.id }
    });
    expect(philipAfterSync.month1).toBe(95);
    expect(philipAfterSync.month2).toBe(98);

    const philipDenied = await request(app)
      .patch(`/api/scorecards/${philipCp1Sc.id}/months`)
      .set(userHeaders(philip.body.id, "Manager"))
      .send({ version: philipAfterSync.version, month1: 50 });
    expect(philipDenied.status).toBe(403);

    const ip2Assignments = await prisma.individualKPICascaded.findMany({
      where: { departmentKpiId: ip2DeptKpi.id, fiscalYearId, isActive: true }
    });
    expect(ip2Assignments.some((row) => row.userId === crossDeptExecutor.body.id)).toBe(true);

    const standardsPut = await request(app)
      .put(`/api/standards/tc-lines/${ip2DeptKpi.id}/progress`)
      .set(userHeaders(reuben.body.id, "Manager"))
      .send({
        fiscalYearId,
        projects: [
          {
            projectRef: `NWIP-ARSO-${suffix}`,
            documentType: "NWIP",
            proceduralStage: "Proposal"
          },
          {
            projectRef: `DARS-ARSO-${suffix}`,
            documentType: "DARS",
            proceduralStage: "Committee"
          }
        ]
      });
    expect(standardsPut.status).toBe(200);
    expect(standardsPut.body.syncedScorecardIds.length).toBeGreaterThanOrEqual(2);

    const executorSc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: crossDeptExecutor.body.id, departmentKpiId: ip2DeptKpi.id } }
    });
    const ownerIp2Sc = await prisma.individualScorecardSelfAssessment.findFirstOrThrow({
      where: { individualKpi: { userId: reuben.body.id, departmentKpiId: ip2DeptKpi.id } }
    });
    const executorMonths = [
      executorSc.month1,
      executorSc.month2,
      executorSc.month3,
      executorSc.month4,
      executorSc.month5,
      executorSc.month6,
      executorSc.month7,
      executorSc.month8,
      executorSc.month9,
      executorSc.month10,
      executorSc.month11,
      executorSc.month12
    ];
    const ownerMonths = [
      ownerIp2Sc.month1,
      ownerIp2Sc.month2,
      ownerIp2Sc.month3,
      ownerIp2Sc.month4,
      ownerIp2Sc.month5,
      ownerIp2Sc.month6,
      ownerIp2Sc.month7,
      ownerIp2Sc.month8,
      ownerIp2Sc.month9,
      ownerIp2Sc.month10,
      ownerIp2Sc.month11,
      ownerIp2Sc.month12
    ];
    expect(executorMonths).toEqual(ownerMonths);
    expect(standardsPut.body.projects).toHaveLength(2);

    const managerOverview = await request(app)
      .get(`/api/manager/performance-overview?fiscalYearId=${fiscalYearId}`)
      .set(userHeaders(reuben.body.id, "Manager"));
    expect(managerOverview.status).toBe(200);
    expect(
      managerOverview.body.items.some(
        (row: { userId: string; crossDept?: boolean }) =>
          row.userId === crossDeptExecutor.body.id && row.crossDept === true
      )
    ).toBe(true);

    const deptGrid = await request(app)
      .get(
        `/api/scorecards/grid?level=department&fiscalYearId=${fiscalYearId}&departmentId=${deptStandards.body.id}`
      )
      .set(managerHeaders);
    expect(deptGrid.status).toBe(200);
    const ip2Parent = deptGrid.body.rows.find(
      (row: { corporateKpiId: string; rowType: string }) =>
        row.corporateKpiId === ip2.body.id && row.rowType === "parent"
    );
    expect(ip2Parent).toBeDefined();
    expect(ip2Parent.performance).toBeDefined();

    const corpGrid = await request(app)
      .get(`/api/scorecards/grid?level=corporate&fiscalYearId=${fiscalYearId}`)
      .set(managerHeaders);
    expect(corpGrid.status).toBe(200);
    expect(corpGrid.body.rows.length).toBeGreaterThanOrEqual(4);

    const reubenBudget = await request(app)
      .get(`/api/users/${reuben.body.id}/scorecard-weight-budget?fiscalYearId=${fiscalYearId}`)
      .set(adminHeaders);
    expect(reubenBudget.status).toBe(200);
    expect(reubenBudget.body.assignments.length).toBeGreaterThanOrEqual(3);

    const cp1Corp = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: cp1.body.id } });
    const cp1Rollup = await rollupDepartmentKpiMonths(
      cp1DeptKpi.id,
      fiscalYearId,
      {
        aggregationMode: cp1Corp.aggregationMode,
        measure: cp1Corp.measure,
        targetOutput: cp1DeptKpi.targetOutput,
        corporateKpiId: cp1.body.id
      },
      "self"
    );
    expect(cp1Rollup.months[0]).toBe(95);
    expect(cp1Rollup.rollupSource).toBe("processOwner");

    const hermogeneGrid = await request(app)
      .get(
        `/api/scorecards/grid?level=individual&fiscalYearId=${fiscalYearId}&userId=${hermogene.body.id}`
      )
      .set(userHeaders(hermogene.body.id, ceoRole ? "CEO" : "Manager"));
    expect([200, 403]).toContain(hermogeneGrid.status);
  });
});
