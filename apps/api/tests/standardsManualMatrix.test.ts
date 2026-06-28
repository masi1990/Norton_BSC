import { describe, expect, it } from "vitest";
import { StandardsKpiKind, StandardsStage } from "#prisma";
import {
  buildMatrixFromManualCounts,
  manualStageCountsFromInput,
  scorecardMonthsFromManualMatrix
} from "../src/standardsManualMatrix.js";

describe("standardsManualMatrix", () => {
  const fiscalYear = { year: 2026, startMonth: 7, endMonth: 6 };

  it("builds scorecard months from manual pipeline stage counts", () => {
    const manual = manualStageCountsFromInput(
      [
        {
          stage: StandardsStage.Proposal,
          months: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        },
        {
          stage: StandardsStage.Preliminary,
          months: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        }
      ],
      StandardsKpiKind.PipelineStatus
    );
    const months = scorecardMonthsFromManualMatrix(manual, StandardsKpiKind.PipelineStatus, fiscalYear);
    expect(months[1]).toBe(3);
    const report = buildMatrixFromManualCounts(manual, fiscalYear);
    expect(report.pipelineTotals[1]).toBe(3);
  });

  it("uses published row only for sector deliverables", () => {
    const manual = manualStageCountsFromInput(
      [
        {
          stage: StandardsStage.PublishedStandard,
          months: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        }
      ],
      StandardsKpiKind.SectorDeliverables
    );
    const months = scorecardMonthsFromManualMatrix(manual, StandardsKpiKind.SectorDeliverables, fiscalYear);
    expect(months[0]).toBe(1);
    expect(months[1]).toBe(0);
  });
});
