export type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export type QuadrantViewKey = "Q1" | "Q2" | "Q3" | "Q4" | "halfYear" | "allMonths" | "cumulative";

export type QuadrantPerspectiveRow = {
  perspective: Perspective;
  self: number;
  moderated: number;
  delta: number;
};

export type QuadrantTotalsSlice = {
  perspectives: QuadrantPerspectiveRow[];
  all: { self: number; moderated: number; delta: number };
};

export type QuadrantEmployeeRow = {
  userId: string;
  userName: string;
  department: string;
  byView: Record<QuadrantViewKey, QuadrantTotalsSlice>;
};

export type QuadrantTotalsReportResponse = {
  filters: {
    fiscalYearId: string;
    departmentId?: string;
    perspective?: Perspective;
    sortView: QuadrantViewKey;
    employeeLimit?: number;
  };
  fiscalYear: { id: string; year: number; isActive: boolean };
  filterOptions: {
    fiscalYears: Array<{ id: string; year: number; isActive?: boolean }>;
    departments: Array<{ id: string; name: string }>;
  };
  views: Array<{
    key: QuadrantViewKey;
    label: string;
    hint?: string;
    organization: QuadrantTotalsSlice;
  }>;
  employees: QuadrantEmployeeRow[];
  employeeCount: number;
};

export const PERSPECTIVE_ORDER: readonly Perspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

export const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

export const PERSPECTIVE_STYLES: Record<
  Perspective,
  { surface: string; header: string; border: string; pillText: string; swatch: string }
> = {
  Financial: {
    surface: "bg-sky-50",
    header: "bg-sky-100",
    border: "border-sky-200",
    pillText: "text-sky-900",
    swatch: "bg-sky-400"
  },
  Customer: {
    surface: "bg-emerald-50",
    header: "bg-emerald-100",
    border: "border-emerald-200",
    pillText: "text-emerald-900",
    swatch: "bg-emerald-400"
  },
  InternalProcess: {
    surface: "bg-amber-50",
    header: "bg-amber-100",
    border: "border-amber-200",
    pillText: "text-amber-900",
    swatch: "bg-amber-400"
  },
  LearningAndGrowth: {
    surface: "bg-violet-50",
    header: "bg-violet-100",
    border: "border-violet-200",
    pillText: "text-violet-900",
    swatch: "bg-violet-400"
  }
};

export const QUADRANT_VIEW_TABS: Array<{
  key: QuadrantViewKey;
  label: string;
  hint?: string;
}> = [
  { key: "Q1", label: "Q1", hint: "M1–3" },
  { key: "Q2", label: "Q2", hint: "M4–6" },
  { key: "Q3", label: "Q3", hint: "M7–9" },
  { key: "Q4", label: "Q4", hint: "M10–12" },
  { key: "halfYear", label: "Half-year", hint: "M1–6" },
  { key: "allMonths", label: "All months", hint: "M1–12" },
  { key: "cumulative", label: "Cumulative" }
];

export const QUADRANT_TOTALS_GRID = "grid grid-cols-[1fr_4rem_4rem_4rem] gap-x-2";
export const QUADRANT_SCORE_CELL = "w-16 shrink-0 text-right tabular-nums";

export const fmtScore = (value: number, digits = 2) =>
  Number.isFinite(value) ? value.toFixed(digits) : "—";

export const fmtDiff = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
};

export const diffClass = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "text-slate-400";
  if (value > 0) return "text-emerald-700";
  return "text-rose-700";
};

export const canViewQuadrantTotalsReport = (role: string | undefined) => {
  const normalized = role?.trim().toLowerCase();
  return normalized === "ceo" || normalized === "manager";
};

export const employeeSortScore = (
  employee: QuadrantEmployeeRow,
  view: QuadrantViewKey,
  perspective: "all" | Perspective
) => {
  const slice = employee.byView[view];
  if (perspective !== "all") {
    const row = slice.perspectives.find((item) => item.perspective === perspective);
    return row?.moderated ?? 0;
  }
  return slice.all.moderated;
};
