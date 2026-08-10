import { describe, expect, it, vi, beforeEach } from "vitest";
import { Measure } from "#prisma";
import { utilizationPercent, resolveFinancialReportMonths } from "../src/financialCanonicalReport.js";

vi.mock("../src/financialKpi.js", () => ({
  loadCanonicalFinancialMonths: vi.fn(),
  loadCanonicalFinancialMonthsForCorporateKpi: vi.fn()
}));

vi.mock("../src/sharedKpiPerformance.js", () => ({
  monthsHaveEntries: (months: number[]) => months.some((v) => v !== 0),
  rollupIndividualMonths: vi.fn()
}));

import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "../src/financialKpi.js";
import { rollupIndividualMonths } from "../src/sharedKpiPerformance.js";

describe("financialCanonicalReport utilizationPercent", () => {
  it("returns null when target is zero", () => {
    expect(utilizationPercent(100, 0)).toBeNull();
  });

  it("rounds utilization to one decimal place", () => {
    expect(utilizationPercent(750, 1000)).toBe(75);
    expect(utilizationPercent(333, 1000)).toBe(33.3);
  });
});

describe("resolveFinancialReportMonths", () => {
  beforeEach(() => {
    vi.mocked(loadCanonicalFinancialMonths).mockReset();
    vi.mocked(loadCanonicalFinancialMonthsForCorporateKpi).mockReset();
    vi.mocked(rollupIndividualMonths).mockReset();
  });

  it("uses canonical months when SSOT is populated", async () => {
    vi.mocked(loadCanonicalFinancialMonths).mockResolvedValue([1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const result = await resolveFinancialReportMonths({
      fiscalYearId: "fy-1",
      corporateKpiId: "corp-1",
      corporateKpiInitiativeId: "init-1",
      measure: Measure.Currency,
      useCanonicalFinancialValues: true
    });
    expect(result.source).toBe("canonical");
    expect(result.months[0]).toBe(1);
    expect(rollupIndividualMonths).not.toHaveBeenCalled();
  });

  it("falls back to scorecard rollup when canonical SSOT is empty", async () => {
    vi.mocked(loadCanonicalFinancialMonths).mockResolvedValue(Array(12).fill(0));
    vi.mocked(rollupIndividualMonths).mockResolvedValue([10, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const result = await resolveFinancialReportMonths({
      fiscalYearId: "fy-1",
      corporateKpiId: "corp-1",
      corporateKpiInitiativeId: "init-1",
      measure: Measure.Currency,
      useCanonicalFinancialValues: true
    });
    expect(result.source).toBe("scorecard");
    expect(result.months[0]).toBe(10);
    expect(rollupIndividualMonths).toHaveBeenCalled();
  });

  it("uses scorecard rollup for non-SSOT currency lines", async () => {
    vi.mocked(rollupIndividualMonths).mockResolvedValue([5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const result = await resolveFinancialReportMonths({
      fiscalYearId: "fy-1",
      corporateKpiId: "corp-1",
      measure: Measure.Currency,
      useCanonicalFinancialValues: false
    });
    expect(result.source).toBe("scorecard");
    expect(loadCanonicalFinancialMonthsForCorporateKpi).not.toHaveBeenCalled();
  });
});
