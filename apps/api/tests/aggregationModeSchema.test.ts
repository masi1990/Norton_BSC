import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { KpiAggregationMode } from "@prisma/client";
import { prisma } from "../src/prisma.js";
import { app } from "../src/app.js";
import { resolveCorporateAggregationMode } from "../src/kpiAggregationMode.js";
import { maybeWipeTestDatabase } from "./testDb.js";

const adminHeaders = {
  "x-user-id": "system-admin-user",
  "x-user-role": "SystemAdmin"
};

const managerHeaders = { ...adminHeaders, "x-user-role": "Manager" as const };

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await maybeWipeTestDatabase();
});

describe("resolveCorporateAggregationMode", () => {
  it("forces SharedOutcome when canonical financial values are enabled", () => {
    expect(
      resolveCorporateAggregationMode({
        aggregationMode: KpiAggregationMode.IndependentWeighted,
        useCanonicalFinancialValues: true
      })
    ).toBe(KpiAggregationMode.SharedOutcome);
  });

  it("defaults to IndependentWeighted", () => {
    expect(resolveCorporateAggregationMode({})).toBe(KpiAggregationMode.IndependentWeighted);
  });
});

describe("corporate KPI aggregationMode API", () => {
  async function activeFiscalYearId() {
    const fy = await prisma.fiscalYear.findFirst({
      where: { isActive: true, strategicPeriod: { isActive: true } },
      orderBy: { year: "desc" }
    });
    if (!fy) {
      throw new Error("No active fiscal year in database — create one for aggregationMode API tests");
    }
    return fy.id;
  }

  it("persists aggregationMode on create", async () => {
    const fiscalYearId = await activeFiscalYearId();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Shared revenue ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Shared revenue line ${suffix}`,
        measure: "Number",
        targetOutput: 100,
        weight: 5,
        fiscalYearId,
        applicabilityScope: "AllDepartments",
        autoExpandDepartments: false,
        aggregationMode: "SharedOutcome"
      });

    expect(kpi.status).toBe(201);
    expect(kpi.body.aggregationMode).toBe("SharedOutcome");

    const row = await prisma.corporateKPI.findUniqueOrThrow({ where: { id: kpi.body.id } });
    expect(row.aggregationMode).toBe(KpiAggregationMode.SharedOutcome);
  });

  it("sets SharedOutcome when useCanonicalFinancialValues is true", async () => {
    const fiscalYearId = await activeFiscalYearId();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const kpi = await request(app)
      .post("/api/kpis/corporate")
      .set(managerHeaders)
      .send({
        title: `Financial SSOT ${suffix}`,
        strategicObjective: "S",
        specificObjective: `Financial SSOT line ${suffix}`,
        measure: "Currency",
        targetOutput: 1,
        weight: 5,
        fiscalYearId,
        applicabilityScope: "AllDepartments",
        autoExpandDepartments: false,
        useCanonicalFinancialValues: true,
        aggregationMode: "IndependentWeighted"
      });

    expect(kpi.status).toBe(201);
    expect(kpi.body.aggregationMode).toBe("SharedOutcome");
  });
});

describe("user reportingManagerUserId API", () => {
  it("rejects self as reporting manager", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employee = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `self-manager-${suffix}@test.local`,
        name: "Self Manager Test",
        roleId: managerRole.id
      });
    expect(employee.status).toBe(201);

    const patch = await request(app)
      .patch(`/api/ref/users/${employee.body.id}`)
      .set(adminHeaders)
      .send({ reportingManagerUserId: employee.body.id });

    expect(patch.status).toBe(400);
    expect(patch.body.error).toMatch(/cannot be their own reporting manager/i);
  });

  it("stores reporting manager on another user", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const roles = await request(app).get("/api/ref/roles").set(adminHeaders);
    const managerRole = roles.body.find((r: { name: string }) => r.name === "Manager");
    const employeeRole = roles.body.find((r: { name: string }) => r.name === "Employee");

    const boss = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `boss-line-${suffix}@test.local`,
        name: "Line Boss",
        roleId: managerRole.id
      });
    const report = await request(app)
      .post("/api/ref/users")
      .set(adminHeaders)
      .send({
        email: `report-line-${suffix}@test.local`,
        name: "Direct Report",
        roleId: employeeRole.id,
        reportingManagerUserId: boss.body.id
      });

    expect(report.status).toBe(201);
    expect(report.body.reportingManagerUserId).toBe(boss.body.id);
    expect(report.body.reportingManager?.name).toBe("Line Boss");
  });
});
