export type ScorecardPerspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export type ScorecardLineFilterState = {
  searchQuery: string;
  perspective: ScorecardPerspective | "all";
  status: string;
};

export const DEFAULT_LINE_FILTERS: ScorecardLineFilterState = {
  searchQuery: "",
  perspective: "all",
  status: "all"
};

export type FilterableScorecardRow = {
  rowType: "parent" | "child";
  kpiTitle: string;
  initiativeTitle?: string | null;
  department?: string;
  strategicObjective?: string | null;
  specificObjective?: string | null;
  perspective: ScorecardPerspective;
  performance?: { status?: string | null } | null;
};

const rowSearchText = (row: FilterableScorecardRow): string =>
  [
    row.kpiTitle,
    row.initiativeTitle,
    row.department,
    row.strategicObjective,
    row.specificObjective
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

export const filterScorecardRows = <T extends FilterableScorecardRow>(
  rows: T[],
  filters: ScorecardLineFilterState
): T[] => {
  const query = filters.searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.perspective !== "all" && row.perspective !== filters.perspective) {
      return false;
    }
    const status = row.performance?.status ?? "Draft";
    if (filters.status !== "all" && status !== filters.status) {
      return false;
    }
    if (query && !rowSearchText(row).includes(query)) {
      return false;
    }
    return true;
  });
};

export const SCORECARD_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "Draft", label: "Draft" },
  { value: "Submitted", label: "Submitted" },
  { value: "Moderated", label: "Moderated" },
  { value: "Approved", label: "Approved" },
  { value: "Locked", label: "Locked" }
] as const;
