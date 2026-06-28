"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import {
  QUADRANT_VIEW_TABS,
  PERSP_LABEL,
  PERSPECTIVE_ORDER,
  PERSPECTIVE_STYLES,
  diffClass,
  employeeSortScore,
  fmtDiff,
  fmtScore,
  type Perspective,
  type QuadrantEmployeeRow,
  type QuadrantTotalsReportResponse,
  type QuadrantViewKey
} from "@/lib/quadrant-totals";

type Props = {
  variant: "dashboard" | "page";
  fiscalYearId?: string;
  departmentId?: string;
  initialPerspective?: Perspective;
  initialActiveView?: QuadrantViewKey;
  onFiscalYearResolved?: (id: string) => void;
};

const RANK_STYLES = [
  "bg-amber-100 text-amber-900 ring-1 ring-amber-200",
  "bg-slate-200 text-slate-800 ring-1 ring-slate-300",
  "bg-orange-100 text-orange-900 ring-1 ring-orange-200"
] as const;

const fmtQuadrantScore = (value: number) => (value !== 0 ? fmtScore(value) : "—");

function DashboardCumulativeEmployeeTable({ employees }: { employees: QuadrantEmployeeRow[] }) {
  const view: QuadrantViewKey = "cumulative";
  const sorted = useMemo(
    () =>
      [...employees].sort(
        (a, b) =>
          employeeSortScore(b, view, "all") - employeeSortScore(a, view, "all") ||
          a.userName.localeCompare(b.userName)
      ),
    [employees]
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <th rowSpan={2} className="w-14 px-3 py-2 align-bottom">
              #
            </th>
            <th rowSpan={2} className="min-w-[140px] px-3 py-2 align-bottom">
              Employee
            </th>
            <th
              colSpan={PERSPECTIVE_ORDER.length}
              className="border-l border-slate-200 px-3 py-1.5 text-center text-slate-600"
            >
              Quadrants · moderated
            </th>
            <th
              colSpan={3}
              className="border-l border-slate-200 px-3 py-1.5 text-center text-slate-600"
            >
              Cumulative totals
            </th>
          </tr>
          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {PERSPECTIVE_ORDER.map((persp) => {
              const styles = PERSPECTIVE_STYLES[persp];
              return (
                <th
                  key={persp}
                  className={`border-l border-slate-200 px-2 py-2 ${styles.header} ${styles.pillText}`}
                >
                  <span className="inline-flex items-center gap-1">
                    <span className={`inline-block h-1.5 w-1.5 rounded-full ${styles.swatch}`} aria-hidden />
                    <span className="hidden sm:inline">{PERSP_LABEL[persp]}</span>
                    <span className="sm:hidden">{PERSP_LABEL[persp].split(" ")[0]}</span>
                  </span>
                </th>
              );
            })}
            <th className="border-l border-slate-200 px-2 py-2">Self</th>
            <th className="px-2 py-2 text-violet-800">Moderated</th>
            <th className="px-2 py-2">Delta</th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                No employees match the selected filters.
              </td>
            </tr>
          ) : (
            sorted.map((employee, index) => {
              const slice = employee.byView[view];
              const rankStyle = index < 3 ? RANK_STYLES[index] : "bg-slate-100 text-slate-600";
              return (
                <tr
                  key={employee.userId}
                  className="border-t border-slate-100 transition-colors hover:bg-amber-50/30"
                >
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums ${rankStyle}`}
                    >
                      {index + 1}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900">{employee.userName}</p>
                    <p className="text-xs text-slate-500">{employee.department}</p>
                  </td>
                  {slice.perspectives.map((row) => {
                    const styles = PERSPECTIVE_STYLES[row.perspective];
                    return (
                      <td
                        key={row.perspective}
                        className={`border-l border-slate-100 px-2 py-3 text-center tabular-nums ${styles.surface}/40`}
                      >
                        <span className={row.moderated !== 0 ? "font-medium text-slate-800" : "text-slate-300"}>
                          {fmtQuadrantScore(row.moderated)}
                        </span>
                      </td>
                    );
                  })}
                  <td className="border-l border-slate-200 bg-slate-50/50 px-2 py-3 text-center tabular-nums text-slate-700">
                    {fmtScore(slice.all.self)}
                  </td>
                  <td className="bg-violet-50/60 px-2 py-3 text-center text-base font-semibold tabular-nums text-violet-900">
                    {fmtScore(slice.all.moderated)}
                  </td>
                  <td
                    className={`bg-slate-50/50 px-2 py-3 text-center tabular-nums font-medium ${diffClass(slice.all.delta)}`}
                  >
                    {fmtDiff(slice.all.delta)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function PageEmployeeTable({
  employees,
  view,
  perspective
}: {
  employees: QuadrantEmployeeRow[];
  view: QuadrantViewKey;
  perspective: "all" | Perspective;
}) {
  const sorted = useMemo(
    () =>
      [...employees].sort(
        (a, b) =>
          employeeSortScore(b, view, perspective) - employeeSortScore(a, view, perspective) ||
          a.userName.localeCompare(b.userName)
      ),
    [employees, view, perspective]
  );

  const colSpan = 3 + PERSPECTIVE_ORDER.length * 2 + 3;
  const highlightPersp = (persp: Perspective) => (perspective === persp ? "bg-amber-50/60" : "");
  const highlightAll = perspective === "all" ? "bg-amber-50/60" : "";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th rowSpan={2} className="border-b border-slate-200 p-2 font-medium align-bottom">
              Rank
            </th>
            <th rowSpan={2} className="border-b border-slate-200 p-2 font-medium align-bottom">
              Employee
            </th>
            <th rowSpan={2} className="border-b border-slate-200 p-2 font-medium align-bottom">
              Department
            </th>
            {PERSPECTIVE_ORDER.map((persp) => (
              <th
                key={persp}
                colSpan={2}
                className={`border-b border-l border-slate-200 p-2 text-center font-medium ${
                  perspective === persp ? "bg-amber-50 text-amber-900" : ""
                }`}
              >
                {PERSP_LABEL[persp]}
              </th>
            ))}
            <th
              colSpan={3}
              className={`border-b border-l border-slate-200 p-2 text-center font-medium ${
                perspective === "all" ? "bg-amber-50 text-amber-900" : ""
              }`}
            >
              All quadrants
            </th>
          </tr>
          <tr>
            {PERSPECTIVE_ORDER.flatMap((persp) => [
              <th
                key={`${persp}-self`}
                className={`border-l border-slate-200 p-2 font-medium ${perspective === persp ? "bg-amber-50/80" : ""}`}
              >
                Self
              </th>,
              <th
                key={`${persp}-mod`}
                className={`p-2 font-medium text-violet-800 ${perspective === persp ? "bg-amber-50/80" : ""}`}
              >
                Moderated
              </th>
            ])}
            <th className={`border-l border-slate-200 p-2 font-medium ${highlightAll}`}>Self</th>
            <th className={`p-2 font-medium text-violet-800 ${highlightAll}`}>Moderated</th>
            <th className={`p-2 font-medium ${highlightAll}`}>Delta</th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={colSpan} className="p-4 text-slate-500">
                No employees match the selected filters.
              </td>
            </tr>
          ) : (
            sorted.map((employee, index) => {
              const slice = employee.byView[view];
              return (
                <tr key={employee.userId} className="border-t border-slate-100">
                  <td className="p-2 tabular-nums text-slate-600">{index + 1}</td>
                  <td className="p-2 font-medium text-slate-900">{employee.userName}</td>
                  <td className="p-2 text-slate-600">{employee.department}</td>
                  {slice.perspectives.flatMap((row) => [
                    <td
                      key={`${row.perspective}-self`}
                      className={`border-l border-slate-100 p-2 tabular-nums ${highlightPersp(row.perspective)}`}
                    >
                      {fmtScore(row.self)}
                    </td>,
                    <td
                      key={`${row.perspective}-mod`}
                      className={`p-2 tabular-nums font-medium text-violet-900 ${highlightPersp(row.perspective)}`}
                    >
                      {fmtScore(row.moderated)}
                    </td>
                  ])}
                  <td className={`border-l border-slate-100 p-2 tabular-nums ${highlightAll}`}>
                    {fmtScore(slice.all.self)}
                  </td>
                  <td className={`p-2 tabular-nums font-semibold text-violet-900 ${highlightAll}`}>
                    {fmtScore(slice.all.moderated)}
                  </td>
                  <td className={`p-2 tabular-nums ${highlightAll} ${diffClass(slice.all.delta)}`}>
                    {fmtDiff(slice.all.delta)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export function QuadrantTotalsReportPanel({
  variant,
  fiscalYearId: fiscalYearIdProp,
  departmentId: departmentIdProp,
  initialPerspective,
  initialActiveView = "cumulative",
  onFiscalYearResolved
}: Props) {
  const [data, setData] = useState<QuadrantTotalsReportResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState(fiscalYearIdProp ?? "");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState(departmentIdProp ?? "");
  const [selectedPerspective, setSelectedPerspective] = useState<"all" | Perspective>(
    initialPerspective ?? "all"
  );
  const [activeView, setActiveView] = useState<QuadrantViewKey>(initialActiveView);

  useEffect(() => {
    setActiveView(initialActiveView);
  }, [initialActiveView, selectedFiscalYearId]);

  useEffect(() => {
    if (fiscalYearIdProp) setSelectedFiscalYearId(fiscalYearIdProp);
  }, [fiscalYearIdProp]);

  useEffect(() => {
    if (departmentIdProp !== undefined) setSelectedDepartmentId(departmentIdProp);
  }, [departmentIdProp]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedFiscalYearId) params.set("fiscalYearId", selectedFiscalYearId);
    if (selectedDepartmentId) params.set("departmentId", selectedDepartmentId);
    if (selectedPerspective !== "all") params.set("perspective", selectedPerspective);
    if (variant === "dashboard") {
      params.set("sortView", "cumulative");
      params.set("employeeLimit", "5");
    }

    apiJson<QuadrantTotalsReportResponse>(`/api/reports/quadrant-totals?${params.toString()}`)
      .then((response) => {
        setData(response);
        setErr(null);
        if (!selectedFiscalYearId && response.fiscalYear.id) {
          setSelectedFiscalYearId(response.fiscalYear.id);
        }
        if (response.fiscalYear.id) {
          onFiscalYearResolved?.(response.fiscalYear.id);
        }
      })
      .catch((e: Error) => setErr(e.message));
  }, [onFiscalYearResolved, selectedDepartmentId, selectedFiscalYearId, selectedPerspective, variant]);

  if (err) {
    return <p className="text-sm text-rose-700">{err}</p>;
  }

  if (!data) {
    return <p className="text-sm text-slate-600">Loading quadrant totals…</p>;
  }

  const moreHref = `/executive?fiscalYearId=${encodeURIComponent(data.fiscalYear.id)}${
    selectedDepartmentId ? `&departmentId=${encodeURIComponent(selectedDepartmentId)}` : ""
  }${selectedPerspective !== "all" ? `&perspective=${encodeURIComponent(selectedPerspective)}` : ""}`;

  const activeTab = QUADRANT_VIEW_TABS.find((tab) => tab.key === activeView);

  if (variant === "dashboard") {
    return (
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Top performers</h3>
            <p className="mt-1 text-sm text-slate-600">
              Highest cumulative moderated scores for FY {data.fiscalYear.year}.
            </p>
          </div>
          <Link
            href={moreHref}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            View full report →
          </Link>
        </div>
        <div className="mt-4">
          <DashboardCumulativeEmployeeTable employees={data.employees} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Quadrant totals report</h3>
          <p className="mt-1 text-sm text-slate-600">
            Per-employee self-evaluated and moderated weighted scores by balanced-scorecard quadrant. FY{" "}
            {data.fiscalYear.year}.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Fiscal year
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedFiscalYearId}
              onChange={(e) => setSelectedFiscalYearId(e.target.value)}
            >
              {data.filterOptions.fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Department
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
            >
              <option value="">All departments</option>
              {data.filterOptions.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Quadrant filter
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedPerspective}
              onChange={(e) => setSelectedPerspective(e.target.value as "all" | Perspective)}
            >
              <option value="all">All quadrants</option>
              {PERSPECTIVE_ORDER.map((perspective) => (
                <option key={perspective} value={perspective}>
                  {PERSP_LABEL[perspective]}
                </option>
              ))}
            </select>
          </div>
        </div>

      <div className="flex flex-wrap gap-2">
        {QUADRANT_VIEW_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveView(tab.key)}
            className={
              activeView === tab.key
                ? "rounded-md bg-amber-800 px-3 py-1.5 text-sm font-medium text-white"
                : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            }
          >
            {tab.label}
            {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-slate-900">
              {`All employees — ${activeTab?.label ?? activeView}${activeTab?.hint ? ` (${activeTab.hint})` : ""}`}
            </h4>
            <p className="mt-1 text-sm text-slate-600">
              {`${data.employeeCount} employees ranked by moderated weighted score${
                selectedPerspective !== "all" ? ` in ${PERSP_LABEL[selectedPerspective]}` : ""
              }. Each quadrant shows self evaluation and moderated scores.`}
            </p>
          </div>
          {selectedPerspective !== "all" ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
              Sorted by {PERSP_LABEL[selectedPerspective]}
            </span>
          ) : null}
        </div>
        <div className="mt-4">
          <PageEmployeeTable
            employees={data.employees}
            view={activeView}
            perspective={selectedPerspective}
          />
        </div>
      </div>
    </div>
  );
}
