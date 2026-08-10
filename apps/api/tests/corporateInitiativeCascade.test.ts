import { describe, expect, it } from "vitest";
import { resolveCorporateKpiWeight } from "../src/corporateInitiativeCascade.js";

describe("resolveCorporateKpiWeight", () => {
  it("defaults missing or invalid values to 1", () => {
    expect(resolveCorporateKpiWeight(undefined)).toBe(1);
    expect(resolveCorporateKpiWeight(null)).toBe(1);
    expect(resolveCorporateKpiWeight(0)).toBe(1);
    expect(resolveCorporateKpiWeight(-5)).toBe(1);
    expect(resolveCorporateKpiWeight(Number.NaN)).toBe(1);
  });

  it("keeps valid admin-entered weights", () => {
    expect(resolveCorporateKpiWeight(1)).toBe(1);
    expect(resolveCorporateKpiWeight(12.5)).toBe(12.5);
    expect(resolveCorporateKpiWeight(100)).toBe(100);
  });

  it("repairs legacy inflated weights from sortOrder rollup bug", () => {
    expect(resolveCorporateKpiWeight(1323)).toBe(1);
    expect(resolveCorporateKpiWeight(1431)).toBe(1);
  });
});
