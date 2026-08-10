/** Compare display SR No. (natural numeric), then fall back to integer `no`. */
export type SrNoSortable = {
  srNo?: string | null;
  no: number;
};

export const compareSrNoThenNo = (a: SrNoSortable, b: SrNoSortable): number => {
  const aSr = (a.srNo ?? "").trim();
  const bSr = (b.srNo ?? "").trim();
  if (aSr && bSr) {
    const bySr = aSr.localeCompare(bSr, undefined, { numeric: true, sensitivity: "base" });
    if (bySr !== 0) return bySr;
  } else if (aSr && !bSr) {
    return -1;
  } else if (!aSr && bSr) {
    return 1;
  }
  return a.no - b.no;
};
