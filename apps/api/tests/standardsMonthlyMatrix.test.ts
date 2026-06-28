import { describe, expect, it } from "vitest";
import { StandardsStage } from "#prisma";
import {
  buildStandardsMonthlyMatrixReport,
  buildStageMonthCountsFromEvents
} from "../src/standardsMonthlyMatrix.js";
import { resolveFiscalMonthSlot } from "../src/standardsSync.js";

describe("standardsMonthlyMatrix", () => {
  const calendarFy = { year: 2026, startMonth: 1, endMonth: 12 };
  const julJunFy = { year: 2026, startMonth: 7, endMonth: 6 };

  it("maps Jul–Jun FY dates outside strict window to fiscal month columns", () => {
    expect(resolveFiscalMonthSlot(new Date("2026-06-15"), julJunFy)).toBe(11);
    expect(resolveFiscalMonthSlot(new Date("2026-07-01"), julJunFy)).toBe(0);
    expect(resolveFiscalMonthSlot(new Date("2026-03-10"), julJunFy)).toBe(8);
  });

  it("counts pipeline from current project stage and published ARS from publication dates", () => {
    const report = buildStandardsMonthlyMatrixReport({
      fiscalYear: julJunFy,
      events: [
        { toStage: StandardsStage.Proposal, changedAt: new Date("2026-02-15") }
      ],
      projects: [
        {
          proceduralStage: StandardsStage.Ballot,
          publishedAt: null,
          updatedAt: new Date("2026-06-15"),
          createdAt: new Date("2026-06-15")
        },
        {
          proceduralStage: StandardsStage.PublishedStandard,
          publishedAt: new Date("2026-03-10"),
          updatedAt: new Date("2026-03-10"),
          createdAt: new Date("2026-03-10")
        }
      ],
      kinds: []
    });
    expect(report.pipeline.find((row) => row.stage === StandardsStage.Ballot)?.months[11]).toBe(1);
    expect(report.pipeline.find((row) => row.stage === StandardsStage.Ballot)?.total).toBe(1);
    expect(report.published[0]?.months[8]).toBe(1);
    expect(report.monthLabels[0]).toBe("M7");
    expect(report.monthLabels[11]).toBe("M6");
  });

  it("still counts stage transitions from events when used directly", () => {
    const counts = buildStageMonthCountsFromEvents(
      [{ toStage: StandardsStage.Proposal, changedAt: new Date("2026-02-15") }],
      calendarFy
    );
    expect(counts[StandardsStage.Proposal][1]).toBe(1);
  });
});
