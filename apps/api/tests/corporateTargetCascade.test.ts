import { describe, expect, it } from "vitest";
import { KpiAggregationMode, Measure } from "#prisma";
import { resolveAssigneeTargetOutputs } from "../src/corporateTargetCascade.js";

describe("resolveAssigneeTargetOutputs", () => {
  it("assigns the parent target to each assignee for shared lines", () => {
    const result = resolveAssigneeTargetOutputs(
      KpiAggregationMode.SharedOutcome,
      [
        { id: "a", targetOutput: 50 },
        { id: "b", targetOutput: 50 }
      ],
      200,
      Measure.Number
    );
    expect(result.get("a")).toBe(200);
    expect(result.get("b")).toBe(200);
  });

  it("scales DecomposedSum assignee targets proportionally", () => {
    const result = resolveAssigneeTargetOutputs(
      KpiAggregationMode.DecomposedSum,
      [
        { id: "a", targetOutput: 30 },
        { id: "b", targetOutput: 70 }
      ],
      200,
      Measure.Number
    );
    expect(result.get("a")).toBe(60);
    expect(result.get("b")).toBe(140);
  });

  it("caps percentage targets at 100", () => {
    const result = resolveAssigneeTargetOutputs(
      KpiAggregationMode.SharedOutcome,
      [{ id: "a", targetOutput: 1000 }],
      1000,
      Measure.Percentage
    );
    expect(result.get("a")).toBe(100);
  });
});
