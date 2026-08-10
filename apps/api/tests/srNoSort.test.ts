import { describe, expect, it } from "vitest";
import { compareSrNoThenNo } from "../src/srNoSort.js";

describe("compareSrNoThenNo", () => {
  it("orders by natural SR No. when both present", () => {
    const rows = [
      { srNo: "10", no: 1 },
      { srNo: "2", no: 99 },
      { srNo: "2.1", no: 50 }
    ];
    const sorted = [...rows].sort(compareSrNoThenNo);
    expect(sorted.map((row) => row.srNo)).toEqual(["2", "2.1", "10"]);
  });

  it("falls back to integer no when SR No. missing", () => {
    const rows = [
      { srNo: null, no: 3 },
      { srNo: "1", no: 9 },
      { srNo: "", no: 2 }
    ];
    const sorted = [...rows].sort(compareSrNoThenNo);
    expect(sorted.map((row) => row.no)).toEqual([9, 2, 3]);
  });
});
