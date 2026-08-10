import { describe, expect, it } from "vitest";
import { KpiAggregationMode } from "#prisma";
import {
  achievementTargetFromAssignment,
  resolveAchievementTargetOutput
} from "../src/sharedKpiPerformance.js";

describe("resolveAchievementTargetOutput", () => {
  it("uses initiative (department line) target for DecomposedSum with initiative", () => {
    expect(
      resolveAchievementTargetOutput({
        aggregationMode: KpiAggregationMode.DecomposedSum,
        departmentKpiTarget: 326358,
        assignmentTarget: 81589.5,
        hasInitiative: true
      })
    ).toBe(326358);
  });

  it("uses assignment target for DecomposedSum standalone (no initiative)", () => {
    expect(
      resolveAchievementTargetOutput({
        aggregationMode: KpiAggregationMode.DecomposedSum,
        departmentKpiTarget: 683635,
        assignmentTarget: 683635,
        hasInitiative: false
      })
    ).toBe(683635);
  });

  it("uses assignment target for non-DecomposedSum modes even with initiative", () => {
    expect(
      resolveAchievementTargetOutput({
        aggregationMode: KpiAggregationMode.SharedOutcome,
        departmentKpiTarget: 100,
        assignmentTarget: 25,
        hasInitiative: true
      })
    ).toBe(25);
  });
});

describe("achievementTargetFromAssignment", () => {
  it("derives hasInitiative from corporateKpiInitiativeId", () => {
    expect(
      achievementTargetFromAssignment({
        aggregationMode: KpiAggregationMode.DecomposedSum,
        departmentKpiTarget: 357277,
        assignmentTarget: 89319.25,
        corporateKpiInitiativeId: "init-1"
      })
    ).toBe(357277);

    expect(
      achievementTargetFromAssignment({
        aggregationMode: KpiAggregationMode.DecomposedSum,
        departmentKpiTarget: 683635,
        assignmentTarget: 683635,
        corporateKpiInitiativeId: null
      })
    ).toBe(683635);
  });
});
