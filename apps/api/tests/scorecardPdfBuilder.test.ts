import { describe, expect, it } from "vitest";
import {
  buildStaffScorecardPdfSections,
  buildStandardsPipelinePdfSections
} from "../../web/src/lib/scorecardPdfBuilder";

describe("buildStaffScorecardPdfSections", () => {
  it("groups rows by perspective and builds performance columns", () => {
    const grouped = new Map([
      [
        "Financial" as const,
        [
          {
            rowType: "parent" as const,
            no: 1,
            srNo: "F1",
            strategicObjective: "Grow revenue",
            specificObjective: "Increase sales",
            department: "Sales",
            measure: "Number",
            targetOutput: 100,
            weight: 25,
            perspective: "Financial" as const,
            kpiTitle: "Sales KPI",
            initiativeTitle: null,
            performance: {
              month1: 1,
              month2: 2,
              month3: 3,
              month4: 0,
              month5: 0,
              month6: 0,
              month7: 0,
              month8: 0,
              month9: 0,
              month10: 0,
              month11: 0,
              month12: 0,
              q1Total: 6,
              q2Total: 0,
              q3Total: 0,
              q4Total: 0,
              q1Achieve: 6,
              q2Achieve: 0,
              q3Achieve: 0,
              q4Achieve: 0,
              q1Weighted: 1.5,
              q2Weighted: 0,
              q3Weighted: 0,
              q4Weighted: 0,
              cumulativeTotal: 6,
              cumulativeAchieve: 6,
              cumulativeWeighted: 1.5
            }
          }
        ]
      ]
    ]);

    const { sections, weightSummary } = buildStaffScorecardPdfSections(grouped, "Q1");

    expect(sections).toHaveLength(1);
    expect(sections[0]?.title).toBe("Financial");
    expect(sections[0]?.rows).toHaveLength(1);
    expect(sections[0]?.rows[0]?.cells[0]).toBe("1");
    expect(weightSummary.totalWeight).toBe(25);
  });
});

describe("buildStandardsPipelinePdfSections", () => {
  it("builds funnel and register tables from pipeline report data", () => {
    const sections = buildStandardsPipelinePdfSections({
      fiscalYear: { year: 2025 },
      summary: {
        totalProjects: 2,
        pipelineCount: 1,
        publishedCount: 1,
        publishedTarget: 10,
        publishedProgressPct: 10,
        agingCount: 0
      },
      funnel: [
        { label: "1 — Proposal", count: 1 },
        { label: "7 — Published", count: 1 }
      ],
      byTechnicalCommittee: [
        {
          code: "TC-53",
          name: "Committee 53",
          pipelineCount: 1,
          publishedCount: 1,
          projectCount: 2,
          lastUpdatedAt: "2025-06-01T10:00:00.000Z",
          lastUpdatedBy: "TC Manager"
        }
      ],
      recentActivity: [
        {
          projectRef: "NWIP-001",
          title: "Draft standard",
          documentType: "NWIP",
          proceduralStage: "Proposal",
          technicalCommitteeCode: "TC-53",
          enteredByName: "TC Manager",
          updatedAt: "2025-06-01T10:00:00.000Z"
        }
      ]
    });

    expect(sections).toHaveLength(4);
    expect(sections[0]?.title).toBe("FY summary");
    expect(sections[1]?.rows).toHaveLength(2);
    expect(sections[3]?.title).toBe("Standards project register");
    expect(sections[3]?.rows[0]?.cells[0]).toBe("NWIP-001");
  });
});
