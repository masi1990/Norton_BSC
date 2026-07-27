import { describe, expect, it } from "vitest";
import {
  initiativeMatchesSearch,
  resolveInitiativeTcCode,
  sortInitiativesForDisplay
} from "@/lib/initiativeDisplaySort";

describe("sortInitiativesForDisplay", () => {
  it("sorts normal KPI initiatives A→Z by title", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "Zebra", technicalCommittee: { code: "TC/01" } },
        { title: "alpha", technicalCommittee: { code: "TC/99" } },
        { title: "Beta" }
      ],
      { isStandardsKpi: false }
    );
    expect(sorted.map((row) => row.title)).toEqual(["alpha", "Beta", "Zebra"]);
  });

  it("sorts standards KPI initiatives by technical committee code", () => {
    const committees = [
      { id: "tc-b", code: "TC/02" },
      { id: "tc-a", code: "TC/01" },
      { id: "tc-c", code: "TC/10" }
    ];
    const sorted = sortInitiativesForDisplay(
      [
        { title: "Second", technicalCommitteeId: "tc-b" },
        { title: "Tenth", technicalCommitteeId: "tc-c" },
        { title: "First", technicalCommitteeId: "tc-a" }
      ],
      { isStandardsKpi: true, technicalCommittees: committees }
    );
    expect(sorted.map((row) => row.title)).toEqual(["First", "Second", "Tenth"]);
  });

  it("uses nested technicalCommittee.code when present", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "B", technicalCommittee: { code: "TC/09" } },
        { title: "A", technicalCommittee: { code: "TC/02" } }
      ],
      { isStandardsKpi: true, technicalCommittees: [] }
    );
    expect(sorted.map((row) => row.title)).toEqual(["A", "B"]);
  });

  it("falls back to title when standards initiative has no TC code", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "No TC Z" },
        { title: "No TC A", technicalCommitteeId: "missing" }
      ],
      {
        isStandardsKpi: true,
        technicalCommittees: [{ id: "other", code: "TC/01" }]
      }
    );
    expect(sorted.map((row) => row.title)).toEqual(["No TC A", "No TC Z"]);
  });

  it("for explicit flat mixed lists, prefers TC code when present else title", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "Zebra" },
        { title: "TC line", technicalCommittee: { code: "TC/01" } },
        { title: "alpha" }
      ],
      { mode: "flat", technicalCommittees: [] }
    );
    // Comparator: if either side has a TC code, compare by code (empty codes sort after coded rows),
    // else by title. Spec allows "TC code when present else title".
    expect(sorted.map((row) => row.title)).toEqual(["TC line", "alpha", "Zebra"]);
  });
});

describe("resolveInitiativeTcCode", () => {
  it("prefers nested code then setup lookup", () => {
    expect(
      resolveInitiativeTcCode(
        { title: "X", technicalCommittee: { code: "TC/05" }, technicalCommitteeId: "tc-1" },
        [{ id: "tc-1", code: "TC/99" }]
      )
    ).toBe("TC/05");
    expect(
      resolveInitiativeTcCode({ title: "X", technicalCommitteeId: "tc-1" }, [
        { id: "tc-1", code: "TC/99" }
      ])
    ).toBe("TC/99");
  });
});

describe("initiativeMatchesSearch", () => {
  it("matches case-insensitive substring across haystacks", () => {
    expect(initiativeMatchesSearch(["Salaries", "TC/01", "Budget KPI"], "sal")).toBe(true);
    expect(initiativeMatchesSearch(["Salaries", "TC/01"], "tc/01")).toBe(true);
    expect(initiativeMatchesSearch(["Salaries"], "other")).toBe(false);
    expect(initiativeMatchesSearch(["Salaries"], "   ")).toBe(true);
  });
});
