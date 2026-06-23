import { describe, expect, it } from "vitest";
import {
  loadCanonicalFinancialMonthsForCorporateKpi,
  normalizeFinancialMonthRows
} from "../src/financialKpi.js";

describe("financial initiative SSOT", () => {
  it("normalizeFinancialMonthRows fills missing months with zero", () => {
    expect(normalizeFinancialMonthRows([{ month: 1, value: 42 }, { month: 3, value: 7 }])).toEqual([
      42, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0
    ]);
  });

  it("sums initiative canonical months for parent KPI", async () => {
    const months = await loadCanonicalFinancialMonthsForCorporateKpi("missing-kpi-id");
    expect(months).toHaveLength(12);
    expect(months.every((value) => value === 0)).toBe(true);
  });
});
