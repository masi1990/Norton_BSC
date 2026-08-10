import { describe, expect, it, vi, beforeEach } from "vitest";
import { Measure, ScorecardStatus } from "#prisma";

vi.mock("../src/financialKpi.js", () => ({
  loadCanonicalFinancialMonths: vi.fn(),
  upsertCanonicalFinancialValues: vi.fn()
}));

vi.mock("../src/sharedKpiPerformance.js", () => ({
  monthsHaveEntries: (months: number[]) => months.some((v) => v !== 0),
  recalculateScorecardRow: vi.fn(),
  recalculateModeratedScorecardRow: vi.fn(),
  scorecardToModeratedMonths: vi.fn(),
  scorecardToMonths: vi.fn()
}));

vi.mock("../src/prisma.js", () => {
  const prisma = {
    individualKPICascaded: { findFirst: vi.fn(), findMany: vi.fn() },
    departmentKPICascaded: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(async (callback) => callback(prisma))
  };
  return { prisma };
});

vi.mock("../src/scorecardLock.js", () => ({
  lockDepartmentKpiLineForUpdate: vi.fn()
}));

import { loadCanonicalFinancialMonths, upsertCanonicalFinancialValues } from "../src/financialKpi.js";
import { prisma } from "../src/prisma.js";
import {
  recalculateScorecardRow,
  scorecardToMonths
} from "../src/sharedKpiPerformance.js";
import { reconcileFinancialSsotLine } from "../src/financialMonthsSync.js";
import { lockDepartmentKpiLineForUpdate } from "../src/scorecardLock.js";

describe("reconcileFinancialSsotLine", () => {
  beforeEach(() => {
    vi.mocked(loadCanonicalFinancialMonths).mockReset();
    vi.mocked(upsertCanonicalFinancialValues).mockReset();
    vi.mocked(prisma.individualKPICascaded.findFirst).mockReset();
    vi.mocked(prisma.individualKPICascaded.findMany).mockReset();
    vi.mocked(prisma.departmentKPICascaded.findMany).mockReset();
    vi.mocked(recalculateScorecardRow).mockReset();
    vi.mocked(scorecardToMonths).mockReset();
    vi.mocked(lockDepartmentKpiLineForUpdate).mockReset();
  });

  it("promotes process-owner scorecard months to canonical when canonical is empty", async () => {
    vi.mocked(loadCanonicalFinancialMonths).mockResolvedValue(Array(12).fill(0));
    vi.mocked(prisma.individualKPICascaded.findFirst).mockResolvedValue({
      scorecards: [{ id: "sc-1", status: ScorecardStatus.Draft, month1: 100 }]
    } as never);
    vi.mocked(scorecardToMonths).mockReturnValue([100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    vi.mocked(prisma.individualKPICascaded.findMany).mockResolvedValue([
      { scorecards: [{ id: "sc-1", status: ScorecardStatus.Draft }] }
    ] as never);
    vi.mocked(prisma.departmentKPICascaded.findMany).mockResolvedValue([{ id: "dept-1" }] as never);
    vi.mocked(recalculateScorecardRow).mockResolvedValue({ id: "sc-1" } as never);

    const result = await reconcileFinancialSsotLine({
      corporateKpiId: "corp-1",
      corporateKpiInitiativeId: "init-1",
      fiscalYearId: "fy-1",
      departmentKpiId: "dept-1",
      measure: Measure.Currency
    });

    expect(result.reconciled).toBe(true);
    expect(upsertCanonicalFinancialValues).toHaveBeenCalledWith(
      expect.objectContaining({
        corporateKpiId: "corp-1",
        values: expect.arrayContaining([{ month: 1, value: 100 }])
      })
    );
    expect(recalculateScorecardRow).toHaveBeenCalledWith(
      "sc-1",
      [100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      Measure.Currency,
      ScorecardStatus.Draft,
      expect.any(Object)
    );
    expect(lockDepartmentKpiLineForUpdate).toHaveBeenCalledWith(expect.any(Object), "dept-1");
  });

  it("pushes canonical months to scorecards when canonical is populated", async () => {
    vi.mocked(loadCanonicalFinancialMonths).mockResolvedValue([50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    vi.mocked(prisma.individualKPICascaded.findFirst).mockResolvedValue({
      scorecards: [{ id: "sc-1", status: ScorecardStatus.Draft }]
    } as never);
    vi.mocked(scorecardToMonths).mockReturnValue([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    vi.mocked(prisma.individualKPICascaded.findMany).mockResolvedValue([
      { scorecards: [{ id: "sc-1", status: ScorecardStatus.Draft }] }
    ] as never);
    vi.mocked(prisma.departmentKPICascaded.findMany).mockResolvedValue([{ id: "dept-1" }] as never);
    vi.mocked(recalculateScorecardRow).mockResolvedValue({ id: "sc-1" } as never);

    const result = await reconcileFinancialSsotLine({
      corporateKpiId: "corp-1",
      fiscalYearId: "fy-1",
      departmentKpiId: "dept-1",
      measure: Measure.Currency
    });

    expect(result.reconciled).toBe(true);
    expect(recalculateScorecardRow).toHaveBeenCalledWith(
      "sc-1",
      [50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      Measure.Currency,
      ScorecardStatus.Draft,
      expect.any(Object)
    );
    expect(lockDepartmentKpiLineForUpdate).toHaveBeenCalledWith(expect.any(Object), "dept-1");
  });
});
