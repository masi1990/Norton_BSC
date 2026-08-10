import { describe, expect, it } from "vitest";
import {
  findTechnicalCommitteeCodeConflict,
  normalizeTechnicalCommitteeCode
} from "../src/technicalCommitteeRef.js";

describe("normalizeTechnicalCommitteeCode", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeTechnicalCommitteeCode("  TC   123  ")).toBe("TC 123");
  });
});

describe("findTechnicalCommitteeCodeConflict", () => {
  it("returns null when code is available", async () => {
    const db = {
      findFirst: async () => null
    };
    await expect(findTechnicalCommitteeCodeConflict(db, "TC 1")).resolves.toBeNull();
  });

  it("returns message when duplicate exists", async () => {
    const db = {
      findFirst: async () => ({ id: "a", code: "TC 1" })
    };
    await expect(findTechnicalCommitteeCodeConflict(db, "tc 1")).resolves.toMatch(/already exists/);
  });

  it("allows same record on update", async () => {
    const db = {
      findFirst: async () => null
    };
    await expect(findTechnicalCommitteeCodeConflict(db, "TC 1", "a")).resolves.toBeNull();
  });
});
