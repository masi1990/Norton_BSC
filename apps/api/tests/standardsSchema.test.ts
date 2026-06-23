import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { KpiAggregationMode, StandardsKpiKind, StandardsStage } from "#prisma";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { resolveCorporateAggregationMode } from "../src/kpiAggregationMode.js";
import { standardsStageAllowedForKind } from "../src/standardsKpi.js";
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
    throw new Error("No active fiscal year in database — create one for standards schema tests");
  }
  return fy.id;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("resolveCorporateAggregationMode (standards)", () => {
  it("forces SharedOutcome when isStandardsKpi is true", () => {
    expect(
      resolveCorporateAggregationMode({
        aggregationMode: KpiAggregationMode.IndependentWeighted,
        isStandardsKpi: true
      })
    ).toBe(KpiAggregationMode.SharedOutcome);
  });
});

describe("standardsStageAllowedForKind", () => {
  it("allows only PublishedStandard on SectorDeliverables", () => {
    expect(
      standardsStageAllowedForKind(StandardsKpiKind.SectorDeliverables, StandardsStage.PublishedStandard)
    ).toBe(true);
    expect(
      standardsStageAllowedForKind(StandardsKpiKind.SectorDeliverables, StandardsStage.Committee)
    ).toBe(false);
  });

  it("allows pipeline stages 0–6 on PipelineStatus", () => {
    expect(
      standardsStageAllowedForKind(StandardsKpiKind.PipelineStatus, StandardsStage.Committee)
    ).toBe(true);
    expect(
      standardsStageAllowedForKind(StandardsKpiKind.PipelineStatus, StandardsStage.PublishedStandard)
    ).toBe(false);
  });
});

describe("technical committee ref API", () => {
  it("creates and lists technical committees", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const created = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({ code: `TC ${suffix}`, name: `Committee ${suffix}` });

    expect(created.status).toBe(201);
    expect(created.body.code).toBe(`TC ${suffix}`);

    const list = await request(app).get("/api/ref/technical-committees").set(adminHeaders);
    expect(list.status).toBe(200);
    expect(list.body.some((row: { id: string }) => row.id === created.body.id)).toBe(true);
  });
});

describe("standards corporate KPI + project register", () => {
  async function seedPipelineLine() {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fiscalYearId = await activeFiscalYearId();
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");

    const dept = await request(app)
      .post("/api/ref/departments")
      .set(adminHeaders)
      .send({ name: `Std-Dept-${suffix}` });

    const tcManager = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `tc-mgr-${suffix}@test.local`,
        name: "TC Manager",
        roleId: managerRole.id,
        departmentId: dept.body.id
      });

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({
        code: `TC-${suffix}`,
        name: `Standards TC ${suffix}`,
        tcManagerUserId: tcManager.body.id
      });
    expect(tc.status).toBe(201);

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Pipeline KPI ${suffix}`,
        strategicObjective: "S",
        specificObjective: `i(b) TC ${suffix}`,
        measure: "Number",
        targetOutput: 50,
        weight: 6,
        fiscalYearId,
        owningDepartmentId: dept.body.id,
        applicabilityScope: "SelectedDepartments",
        applicableDepartmentIds: [dept.body.id],
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus",
        technicalCommitteeId: tc.body.id,
        aggregationMode: "IndependentWeighted"
      });
    expect(kpi.status).toBe(201);
    expect(kpi.body.isStandardsKpi).toBe(true);
    expect(kpi.body.standardsKpiKind).toBe("PipelineStatus");
    expect(kpi.body.aggregationMode).toBe("SharedOutcome");
    expect(kpi.body.technicalCommittee?.id).toBe(tc.body.id);

    await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({ title: `Line ${suffix}`, responsibleUserIds: [tcManager.body.id] });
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

    return { suffix, fiscalYearId, tcManager, tc, deptKpi };
  }

  it("persists StandardsProjectProgress with unique projectRef per department line", async () => {
    const { fiscalYearId, tcManager, tc, deptKpi } = await seedPipelineLine();

    const progress = await prisma.standardsProjectProgress.create({
      data: {
        projectRef: `NWIP-${deptKpi.id.slice(0, 6)}`,
        fiscalYearId,
        departmentKpiId: deptKpi.id,
        technicalCommitteeId: tc.body.id,
        documentType: "NWIP",
        proceduralStage: StandardsStage.Proposal,
        title: "Test standard project",
        enteredByUserId: tcManager.body.id
      }
    });
    expect(progress.id).toBeTruthy();

    await expect(
      prisma.standardsProjectProgress.create({
        data: {
          projectRef: progress.projectRef,
          fiscalYearId,
          departmentKpiId: deptKpi.id,
          documentType: "NWIP",
          proceduralStage: StandardsStage.Preparatory,
          enteredByUserId: tcManager.body.id
        }
      })
    ).rejects.toThrow();
  });

  it("records StandardsStageEvent when stage advances", async () => {
    const { fiscalYearId, tcManager, deptKpi } = await seedPipelineLine();

    const progress = await prisma.standardsProjectProgress.create({
      data: {
        projectRef: `STD-EVT-${Date.now()}`,
        fiscalYearId,
        departmentKpiId: deptKpi.id,
        documentType: "DARS",
        proceduralStage: StandardsStage.Proposal,
        enteredByUserId: tcManager.body.id
      }
    });

    const event = await prisma.standardsStageEvent.create({
      data: {
        progressId: progress.id,
        fromStage: StandardsStage.Proposal,
        toStage: StandardsStage.Preparatory,
        changedByUserId: tcManager.body.id,
        note: "Advanced after committee review"
      }
    });

    expect(event.toStage).toBe(StandardsStage.Preparatory);
    const linked = await prisma.standardsProjectProgress.findUniqueOrThrow({
      where: { id: progress.id },
      include: { stageEvents: true }
    });
    expect(linked.stageEvents).toHaveLength(1);
  });

  it("allows pipeline standards KPI without parent technical committee (TC lives on initiatives)", async () => {
    const fiscalYearId = await activeFiscalYearId();
    const suffix = `${Date.now()}`;

    const res = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Pipeline parent ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Pipeline parent ${suffix}`,
        measure: "Number",
        targetOutput: 10,
        weight: 6,
        fiscalYearId,
        applicabilityScope: "AllDepartments",
        autoExpandDepartments: false,
        isStandardsKpi: true,
        standardsKpiKind: "PipelineStatus"
      });

    expect(res.status).toBe(201);
    expect(res.body.isStandardsKpi).toBe(true);
  });

  it("requires technical committee on initiatives for standards KPIs", async () => {
    const fiscalYearId = await activeFiscalYearId();
    const suffix = `${Date.now()}`;

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Sector parent ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Develop standards ${suffix}`,
        measure: "Number",
        targetOutput: 0,
        weight: 10,
        fiscalYearId,
        applicabilityScope: "AllDepartments",
        autoExpandDepartments: false,
        isStandardsKpi: true,
        standardsKpiKind: "SectorDeliverables"
      });
    expect(kpi.status).toBe(201);

    const missingTc = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `TC initiative ${suffix}`,
        targetOutput: 5
      });
    expect(missingTc.status).toBe(400);
    expect(missingTc.body.error).toMatch(/technicalCommitteeId/i);

    const tc = await request(app)
      .post("/api/ref/technical-committees")
      .set(managerHeaders)
      .send({ code: `TC-${suffix}`, name: `Committee ${suffix}` });
    expect(tc.status).toBe(201);

    const withTc = await request(app)
      .post(`/api/kpis/corporate/${kpi.body.id}/initiatives`)
      .set(managerHeaders)
      .send({
        title: `${tc.body.code} — ${tc.body.name}`,
        targetOutput: 5,
        technicalCommitteeId: tc.body.id
      });
    expect(withTc.status).toBe(201);
    expect(withTc.body.technicalCommitteeId).toBe(tc.body.id);
  });
});
