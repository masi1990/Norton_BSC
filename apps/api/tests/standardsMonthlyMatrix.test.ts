import { describe, expect, it } from "vitest";
import { StandardsStage } from "#prisma";
import { buildStandardsMonthlyMatrixReport } from "../src/standardsMonthlyMatrix.js";

describe("standardsMonthlyMatrix", () => {
  const fiscalYear = { year: 2026, startMonth: 1, endMonth: 12 };

  it("counts stage transitions per fiscal month from events", () => {
    const report = buildStandardsMonthlyMatrixReport({
      fiscalYear,
      events: [
        { toStage: StandardsStage.Proposal, changedAt: new Date("2026-02-15") },
        { toStage: StandardsStage.PublishedStandard, changedAt: new Date("2026-03-10") }
      ],
      projects: [],
      kinds: []
    });
    expect(report.pipeline.find((row) => row.stage === StandardsStage.Proposal)?.months[1]).toBe(1);
    expect(report.published[0]?.months[2]).toBe(1);
    expect(report.monthLabels[0]).toBe("M1");
  });
});
