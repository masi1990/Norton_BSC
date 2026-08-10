import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/financialMonthsSync.js", () => ({
  reconcileAllFinancialSsotLines: vi.fn(),
  mirrorOfficialMonthsToFinancialSsot: vi.fn(),
  pushFinancialMonthsToLineScorecards: vi.fn(),
  reconcileFinancialSsotLine: vi.fn()
}));

vi.mock("../src/scorecardReconciliation.js", () => ({
  repairStandardsSsotDrift: vi.fn()
}));

vi.mock("../src/standardsSync.js", () => ({
  syncDepartmentLineScorecardsFromStandardsRegister: vi.fn()
}));

vi.mock("../src/sharedKpiPerformance.js", () => ({
  recalculateModeratedScorecardRow: vi.fn(),
  recalculateScorecardRow: vi.fn(),
  scorecardToModeratedMonths: vi.fn(),
  scorecardToMonths: vi.fn(),
  syncSharedOutcomeMonthsToCoAssignees: vi.fn()
}));

vi.mock("../src/scorecardLock.js", () => ({
  withGlobalPerformanceSyncLock: vi.fn(async (_fiscalYearId, callback) => callback())
}));

vi.mock("../src/prisma.js", () => ({
  prisma: {
    fiscalYear: { findUnique: vi.fn() },
    departmentKPICascaded: { findMany: vi.fn() },
    individualScorecardSelfAssessment: { findMany: vi.fn() }
  }
}));

import { reconcileAllFinancialSsotLines } from "../src/financialMonthsSync.js";
import { prisma } from "../src/prisma.js";
import { repairStandardsSsotDrift } from "../src/scorecardReconciliation.js";
import { withGlobalPerformanceSyncLock } from "../src/scorecardLock.js";
import { syncDepartmentLineScorecardsFromStandardsRegister } from "../src/standardsSync.js";
import { runGlobalPerformanceSync } from "../src/performanceGlobalSync.js";

describe("runGlobalPerformanceSync", () => {
  beforeEach(() => {
    vi.mocked(withGlobalPerformanceSyncLock).mockClear();
    vi.mocked(prisma.fiscalYear.findUnique).mockReset();
    vi.mocked(prisma.departmentKPICascaded.findMany).mockReset();
    vi.mocked(reconcileAllFinancialSsotLines).mockReset();
    vi.mocked(repairStandardsSsotDrift).mockReset();
    vi.mocked(syncDepartmentLineScorecardsFromStandardsRegister).mockReset();
  });

  it("serializes global sync per fiscal year", async () => {
    vi.mocked(prisma.fiscalYear.findUnique).mockResolvedValue({ id: "fy-1" } as never);
    vi.mocked(prisma.individualScorecardSelfAssessment.findMany).mockResolvedValue([]);
    vi.mocked(reconcileAllFinancialSsotLines).mockResolvedValue({
      linesReconciled: 0,
      syncedScorecardIds: []
    });
    vi.mocked(prisma.departmentKPICascaded.findMany).mockResolvedValue([]);
    vi.mocked(repairStandardsSsotDrift).mockResolvedValue({
      repairedLines: 0,
      syncedScorecardIds: []
    });

    await runGlobalPerformanceSync("fy-1");

    expect(withGlobalPerformanceSyncLock).toHaveBeenCalledWith("fy-1", expect.any(Function));
  });
});
