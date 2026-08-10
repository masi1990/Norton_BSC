import { describe, expect, it } from "vitest";
import { Measure } from "#prisma";
import {
  assertMigrationKpiTargets,
  assertMigrationTargetOutputs,
  buildMigrationKpiList,
  kpiMatchKey,
  resolveKpisToMigrate
} from "../src/fiscalYearKpiMigration.js";

describe("kpiMatchKey", () => {
  it("prefers srNo when present", () => {
    expect(
      kpiMatchKey({
        srNo: "1.2.3",
        title: "A",
        perspective: "Financial",
        specificObjective: "O1"
      })
    ).toBe("sr:1.2.3");
  });

  it("falls back to title perspective and objective when srNo is empty", () => {
    expect(
      kpiMatchKey({
        srNo: "  ",
        title: "Revenue growth",
        perspective: "Financial",
        specificObjective: "Increase income"
      })
    ).toBe("t:Revenue growth|p:Financial|o:Increase income");
  });
});

describe("buildMigrationKpiList", () => {
  it("marks KPIs already in target year as migrated", () => {
    const source = [
      {
        id: "src-1",
        no: 1,
        srNo: "1.1",
        title: "Revenue",
        perspective: "Financial",
        specificObjective: "Grow",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        parentCorporateKpiId: null,
        initiatives: [],
        departmentKpis: [],
        fiscalYearId: "fy-old"
      }
    ] as never[];
    const targetByKey = new Map([
      [
        "sr:1.1",
        {
          id: "tgt-1",
          srNo: "1.1",
          title: "Revenue",
          perspective: "Financial",
          specificObjective: "Grow",
          targetOutput: 100,
          weight: 10
        }
      ]
    ]);
    const rows = buildMigrationKpiList(source, targetByKey, "fy-old");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("migrated");
    expect(rows[0]?.targetCorporateKpiId).toBe("tgt-1");
    expect(rows[0]?.assigneeNames).toEqual([]);
    expect(rows[0]?.needsTargetUpdate).toBe(false);
  });

  it("collects assignee names from individual cascades", () => {
    const source = [
      {
        id: "src-1",
        no: 1,
        srNo: "1.1",
        title: "Revenue",
        perspective: "Financial",
        specificObjective: "Grow",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        parentCorporateKpiId: null,
        initiatives: [],
        responsibleUsers: [],
        departmentKpis: [
          {
            individualKpis: [
              {
                fiscalYearId: "fy-old",
                isActive: true,
                user: { name: "Alice Example" }
              },
              {
                fiscalYearId: "fy-old",
                isActive: true,
                user: { name: "Bob Example" }
              }
            ]
          }
        ]
      }
    ] as never[];
    const rows = buildMigrationKpiList(source, new Map(), "fy-old");
    expect(rows[0]?.assigneeNames).toEqual(["Alice Example", "Bob Example"]);
    expect(rows[0]?.individualAssignmentCount).toBe(2);
  });

  it("flags migrated KPIs with zero target as needing target update", () => {
    const source = [
      {
        id: "src-1",
        no: 1,
        srNo: "1.1",
        title: "Revenue",
        perspective: "Financial",
        specificObjective: "Grow",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        parentCorporateKpiId: null,
        initiatives: [],
        departmentKpis: []
      }
    ] as never[];
    const targetByKey = new Map([
      [
        "sr:1.1",
        {
          id: "tgt-1",
          srNo: "1.1",
          title: "Revenue",
          perspective: "Financial",
          specificObjective: "Grow",
          targetOutput: 0,
          weight: 10
        }
      ]
    ]);
    const rows = buildMigrationKpiList(source, targetByKey, "fy-old");
    expect(rows[0]?.needsTargetUpdate).toBe(true);
  });

  it("excludes line-placeholder initiatives and sets hasInitiatives false", () => {
    const source = [
      {
        id: "src-1",
        no: 1,
        srNo: "1.1",
        title: "Revenue",
        perspective: "Financial",
        specificObjective: "Grow revenue",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        parentCorporateKpiId: null,
        initiatives: [
          { id: "init-line", title: "Grow revenue", sortOrder: 0, targetOutput: 100 }
        ],
        departmentKpis: []
      }
    ] as never[];
    const rows = buildMigrationKpiList(source, new Map(), "fy-old");
    expect(rows[0]?.hasInitiatives).toBe(false);
    expect(rows[0]?.initiatives).toEqual([]);
    expect(rows[0]?.initiativeCount).toBe(0);
  });

  it("includes real initiatives with prior target sum", () => {
    const source = [
      {
        id: "src-1",
        no: 1,
        srNo: "1.1",
        title: "Revenue",
        perspective: "Financial",
        specificObjective: "Grow revenue",
        measure: "Number",
        targetOutput: 100,
        weight: 10,
        parentCorporateKpiId: null,
        initiatives: [
          { id: "init-a", title: "Region A", sortOrder: 0, targetOutput: 40 },
          { id: "init-b", title: "Region B", sortOrder: 1, targetOutput: 60 }
        ],
        departmentKpis: []
      }
    ] as never[];
    const rows = buildMigrationKpiList(source, new Map(), "fy-old");
    expect(rows[0]?.hasInitiatives).toBe(true);
    expect(rows[0]?.priorInitiativeTargetSum).toBe(100);
    expect(rows[0]?.initiatives).toEqual([
      { sourceInitiativeId: "init-a", title: "Region A", sortOrder: 0, priorTargetOutput: 40 },
      { sourceInitiativeId: "init-b", title: "Region B", sortOrder: 1, priorTargetOutput: 60 }
    ]);
  });
});

describe("assertMigrationKpiTargets", () => {
  const sourceKpis = [
    {
      id: "corp-with-init",
      title: "Revenue",
      measure: Measure.Number,
      specificObjective: "Grow revenue",
      initiatives: [
        { id: "init-a", title: "Region A", sortOrder: 0, targetOutput: 40 },
        { id: "init-b", title: "Region B", sortOrder: 1, targetOutput: 60 }
      ]
    },
    {
      id: "corp-percent-init",
      title: "Compliance",
      measure: Measure.Percentage,
      specificObjective: "Meet timelines",
      initiatives: [
        { id: "init-p1", title: "Weekly", sortOrder: 0, targetOutput: 100 },
        { id: "init-p2", title: "Monthly", sortOrder: 1, targetOutput: 100 }
      ]
    },
    {
      id: "corp-standalone",
      title: "Cost",
      measure: Measure.Number,
      specificObjective: "Reduce cost",
      initiatives: []
    }
  ] as never[];

  it("accepts initiative targets that sum to the parent KPI target", () => {
    expect(() =>
      assertMigrationKpiTargets(
        sourceKpis,
        ["corp-with-init"],
        [
          {
            sourceCorporateKpiId: "corp-with-init",
            targetOutput: 100,
            initiativeTargets: [
              { sourceInitiativeId: "init-a", targetOutput: 40 },
              { sourceInitiativeId: "init-b", targetOutput: 60 }
            ]
          }
        ]
      )
    ).not.toThrow();
  });

  it("accepts Percentage initiative targets that average to the parent KPI target", () => {
    expect(() =>
      assertMigrationKpiTargets(
        sourceKpis,
        ["corp-percent-init"],
        [
          {
            sourceCorporateKpiId: "corp-percent-init",
            targetOutput: 100,
            initiativeTargets: [
              { sourceInitiativeId: "init-p1", targetOutput: 100 },
              { sourceInitiativeId: "init-p2", targetOutput: 100 }
            ]
          }
        ]
      )
    ).not.toThrow();
  });

  it("rejects Percentage initiative targets that do not average to the parent KPI target", () => {
    expect(() =>
      assertMigrationKpiTargets(
        sourceKpis,
        ["corp-percent-init"],
        [
          {
            sourceCorporateKpiId: "corp-percent-init",
            targetOutput: 100,
            initiativeTargets: [
              { sourceInitiativeId: "init-p1", targetOutput: 80 },
              { sourceInitiativeId: "init-p2", targetOutput: 100 }
            ]
          }
        ]
      )
    ).toThrow(/must average to the KPI line target/i);
  });

  it("rejects initiative targets that do not sum to the parent KPI target", () => {
    expect(() =>
      assertMigrationKpiTargets(
        sourceKpis,
        ["corp-with-init"],
        [
          {
            sourceCorporateKpiId: "corp-with-init",
            targetOutput: 100,
            initiativeTargets: [
              { sourceInitiativeId: "init-a", targetOutput: 30 },
              { sourceInitiativeId: "init-b", targetOutput: 60 }
            ]
          }
        ]
      )
    ).toThrow(/must sum to the KPI line target/i);
  });

  it("requires every initiative target when the KPI has child initiatives", () => {
    expect(() =>
      assertMigrationKpiTargets(
        sourceKpis,
        ["corp-with-init"],
        [
          {
            sourceCorporateKpiId: "corp-with-init",
            targetOutput: 100,
            initiativeTargets: [{ sourceInitiativeId: "init-a", targetOutput: 100 }]
          }
        ]
      )
    ).toThrow(/each initiative/i);
  });
});

describe("assertMigrationTargetOutputs", () => {
  it("requires a positive target for every selected KPI", () => {
    expect(() =>
      assertMigrationTargetOutputs(["a"], new Map([["a", 10]]))
    ).not.toThrow();
    expect(() => assertMigrationTargetOutputs(["a"], new Map())).toThrow(/target output/i);
    expect(() => assertMigrationTargetOutputs(["a"], new Map([["a", 0]]))).toThrow(/target output/i);
  });
});

describe("resolveKpisToMigrate", () => {
  it("skips KPIs that already exist in target and includes programme parents", () => {
    const source = [
      {
        id: "parent",
        srNo: "P1",
        title: "Programme",
        perspective: "Financial",
        specificObjective: "P",
        parentCorporateKpiId: null
      },
      {
        id: "child",
        srNo: "C1",
        title: "Child",
        perspective: "Financial",
        specificObjective: "C",
        parentCorporateKpiId: "parent"
      },
      {
        id: "done",
        srNo: "D1",
        title: "Done",
        perspective: "Financial",
        specificObjective: "D",
        parentCorporateKpiId: null
      }
    ] as never[];
    const targetByKey = new Map([["sr:D1", { id: "t-done" } as never]]);
    const { toMigrate, skippedSourceIds } = resolveKpisToMigrate(source, ["child", "done"], targetByKey);
    expect(skippedSourceIds).toContain("done");
    expect(toMigrate.map((row) => row.id).sort()).toEqual(["child", "parent"]);
  });
});
