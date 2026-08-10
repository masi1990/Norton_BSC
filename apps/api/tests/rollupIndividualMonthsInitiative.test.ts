import { describe, expect, it, vi, beforeEach } from "vitest";
import { KpiAggregationMode, Measure } from "#prisma";

vi.mock("../src/financialKpi.js", () => ({
  loadCanonicalFinancialMonths: vi.fn(),
  loadCanonicalFinancialMonthsForCorporateKpi: vi.fn()
}));

vi.mock("../src/kpiResponsibility.js", () => ({
  resolveLineSupervisorUserId: vi.fn().mockResolvedValue(null)
}));

vi.mock("../src/prisma.js", () => ({
  prisma: {
    departmentKPICascaded: { findMany: vi.fn() },
    individualKPICascaded: { findMany: vi.fn() }
  }
}));

import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "../src/financialKpi.js";
import { prisma } from "../src/prisma.js";
import { rollupIndividualMonths } from "../src/sharedKpiPerformance.js";

describe("rollupIndividualMonths initiative isolation", () => {
  beforeEach(() => {
    vi.mocked(loadCanonicalFinancialMonths).mockReset();
    vi.mocked(loadCanonicalFinancialMonthsForCorporateKpi).mockReset();
    vi.mocked(prisma.departmentKPICascaded.findMany).mockReset();
    vi.mocked(prisma.individualKPICascaded.findMany).mockReset();
  });

  it("does not reuse parent canonical totals for a different initiative line", async () => {
    vi.mocked(prisma.departmentKPICascaded.findMany).mockResolvedValue([
      {
        id: "dept-init-2",
        targetOutput: 500_000,
        corporateKpiInitiativeId: "init-2",
        corporateKpi: {
          id: "corp-1",
          aggregationMode: KpiAggregationMode.DecomposedSum,
          measure: Measure.Currency,
          useCanonicalFinancialValues: true
        }
      }
    ] as never);
    vi.mocked(loadCanonicalFinancialMonths).mockResolvedValue(Array(12).fill(0));
    vi.mocked(loadCanonicalFinancialMonthsForCorporateKpi).mockResolvedValue([
      900_000,
      ...Array(11).fill(0)
    ]);
    vi.mocked(prisma.individualKPICascaded.findMany).mockResolvedValue([
      {
        userId: "user-1",
        weight: 100,
        targetOutput: 500_000,
        isProcessOwner: true,
        scorecards: [
          {
            month1: 50_000,
            month2: 0,
            month3: 0,
            month4: 0,
            month5: 0,
            month6: 0,
            month7: 0,
            month8: 0,
            month9: 0,
            month10: 0,
            month11: 0,
            month12: 0
          }
        ]
      }
    ] as never);

    const months = await rollupIndividualMonths(
      "fy-1",
      { corporateKpiId: "corp-1", corporateKpiInitiativeId: "init-2" },
      Measure.Currency,
      "self"
    );

    expect(loadCanonicalFinancialMonths).toHaveBeenCalledWith({
      corporateKpiId: "corp-1",
      corporateKpiInitiativeId: "init-2"
    });
    expect(loadCanonicalFinancialMonthsForCorporateKpi).not.toHaveBeenCalled();
    expect(months[0]).toBe(50_000);
    expect(months[0]).not.toBe(900_000);
  });
});
