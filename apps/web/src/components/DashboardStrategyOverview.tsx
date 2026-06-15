"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

type StrategyDashboardResponse = {
  filters: {
    strategicPeriodId?: string;
    fiscalYearId?: string;
    departmentId?: string;
    startYear?: number;
    endYear?: number;
  };
  filterOptions: {
    strategicPeriods: Array<{ id: string; name: string; startYear: number; endYear: number }>;
    fiscalYears: Array<{ id: string; year: number; strategicPeriodId: string }>;
    departments: Array<{ id: string; name: string }>;
  };
  summary: {
    strategicPeriods: number;
    fiscalYears: number;
    goals: number;
    totalScorecards: number;
    moderatedScorecards: number;
    moderatedCoverage: number;
    averageModeratedWeightedScore: number;
    riskCounts: { Green: number; Yellow: number; Red: number };
  };
  strategicPeriods: Array<{
    id: string;
    name: string;
    startYear: number;
    endYear: number;
    fiscalYearCount: number;
    completedFiscalYears: number;
  }>;
  goals: Array<{
    goal: string;
    fiscalYearCount: number;
    strategicObjectiveCount: number;
    strategicOutcomeCount: number;
    keyStrategicActionCount: number;
    kpiCount: number;
    minYear: number | null;
    maxYear: number | null;
  }>;
  departments: Array<{
    department: string;
    scorecards: number;
    moderated: number;
    moderatedCoverage: number;
  }>;
  trend: Array<{
    fiscalYearId: string;
    year: number;
    scorecards: number;
    moderatedScorecards: number;
    moderatedCoverage: number;
    averageModeratedWeighted: number;
    averageModeratedAchieve: number;
  }>;
};

type Me = { id: string; email: string; name: string; role: string };

export function DashboardStrategyOverview() {
  const [data, setData] = useState<StrategyDashboardResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [selectedStrategicPeriodId, setSelectedStrategicPeriodId] = useState("");
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState("");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");

  useEffect(() => {
    apiJson<Me>("/api/auth/me").then(setMe).catch(() => setMe(null));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedStrategicPeriodId) params.set("strategicPeriodId", selectedStrategicPeriodId);
    if (selectedFiscalYearId) params.set("fiscalYearId", selectedFiscalYearId);
    if (selectedDepartmentId) params.set("departmentId", selectedDepartmentId);
    if (startYear) params.set("startYear", startYear);
    if (endYear) params.set("endYear", endYear);
    const suffix = params.toString();

    apiJson<StrategyDashboardResponse>(`/api/reports/strategy-dashboard${suffix ? `?${suffix}` : ""}`)
      .then((response) => {
        setData(response);
        setErr(null);
      })
      .catch((e: Error) => setErr(e.message));
  }, [selectedStrategicPeriodId, selectedFiscalYearId, selectedDepartmentId, startYear, endYear]);

  if (err) {
    return (
      <p className="text-rose-700">
        {err}{" "}
        <Link className="underline" href="/login">
          Sign in
        </Link>{" "}
        (Manager+).
      </p>
    );
  }

  if (!data) {
    return <p className="text-slate-600">Loading dashboard...</p>;
  }

  const topGoals = data.goals.slice(0, 6);
  const fiscalYearOptions = data.filterOptions.fiscalYears.filter(
    (fy) => !selectedStrategicPeriodId || fy.strategicPeriodId === selectedStrategicPeriodId
  );

  const maxTrendCoverage = Math.max(...data.trend.map((item) => item.moderatedCoverage), 100);
  const maxTrendWeighted = Math.max(...data.trend.map((item) => item.averageModeratedWeighted), 100);

  const exportCsv = () => {
    const lines: string[] = [];
    const push = (row: Array<string | number>) => {
      lines.push(
        row
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(",")
      );
    };

    const strategicPeriodLabel =
      data.filterOptions.strategicPeriods.find((item) => item.id === selectedStrategicPeriodId)?.name || "All";
    const fiscalYearLabel =
      data.filterOptions.fiscalYears.find((item) => item.id === selectedFiscalYearId)?.year?.toString() || "All";
    const departmentLabel =
      data.filterOptions.departments.find((item) => item.id === selectedDepartmentId)?.name || "All";

    push(["Metadata", "Exported by", me ? `${me.name} <${me.email}>` : "Unknown"]);
    push(["Metadata", "Exported role", me?.role ?? "Unknown"]);
    push(["Metadata", "Exported at", new Date().toISOString()]);
    push(["Metadata", "Filter strategic period", strategicPeriodLabel]);
    push(["Metadata", "Filter fiscal year", fiscalYearLabel]);
    push(["Metadata", "Filter department", departmentLabel]);
    push(["Metadata", "Filter start year", startYear || "All"]);
    push(["Metadata", "Filter end year", endYear || "All"]);
    push(["", "", ""]);

    push(["Section", "Metric", "Value"]);
    push(["Summary", "Strategic periods", data.summary.strategicPeriods]);
    push(["Summary", "Fiscal years", data.summary.fiscalYears]);
    push(["Summary", "Goals", data.summary.goals]);
    push(["Summary", "Total scorecards", data.summary.totalScorecards]);
    push(["Summary", "Moderated scorecards", data.summary.moderatedScorecards]);
    push(["Summary", "Moderation coverage (%)", data.summary.moderatedCoverage.toFixed(2)]);
    push(["Summary", "Average moderated weighted", data.summary.averageModeratedWeightedScore.toFixed(2)]);
    push(["Risk", "Green", data.summary.riskCounts.Green]);
    push(["Risk", "Yellow", data.summary.riskCounts.Yellow]);
    push(["Risk", "Red", data.summary.riskCounts.Red]);

    push(["", "", ""]);
    push(["Trend", "Year", "Coverage(%) / AvgWeighted / AvgAchieve"]);
    data.trend.forEach((item) => {
      push([
        "Trend",
        item.year,
        `${item.moderatedCoverage.toFixed(2)} / ${item.averageModeratedWeighted.toFixed(2)} / ${item.averageModeratedAchieve.toFixed(2)}`
      ]);
    });

    push(["", "", ""]);
    push(["Goals", "Goal", "FYs / Objectives / Outcomes / Actions / KPIs"]);
    data.goals.forEach((item) => {
      push([
        "Goals",
        item.goal,
        `${item.fiscalYearCount} / ${item.strategicObjectiveCount} / ${item.strategicOutcomeCount} / ${item.keyStrategicActionCount} / ${item.kpiCount}`
      ]);
    });

    push(["", "", ""]);
    push(["Departments", "Department", "Scorecards / Moderated / Coverage(%)"]);
    data.departments.forEach((item) => {
      push([
        "Departments",
        item.department,
        `${item.scorecards} / ${item.moderated} / ${item.moderatedCoverage.toFixed(2)}`
      ]);
    });

    const csv = lines.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `strategy-dashboard-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Strategy overview</h2>
          <p className="mt-1 text-slate-600">
            Consolidated view of strategic periods, fiscal-year hierarchy, moderation progress, and risk distribution.
          </p>
        </div>
        <Link
          href="/setup"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Manage hierarchy in Setup Hub
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Strategic period
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedStrategicPeriodId}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedStrategicPeriodId(next);
                setSelectedFiscalYearId("");
              }}
            >
              <option value="">All strategic periods</option>
              {data.filterOptions.strategicPeriods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name} ({period.startYear}-{period.endYear})
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Fiscal year</label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedFiscalYearId}
              onChange={(e) => setSelectedFiscalYearId(e.target.value)}
            >
              <option value="">All fiscal years</option>
              {fiscalYearOptions.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Department</label>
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
          <div className="min-w-[140px]">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Start year</label>
            <input
              type="number"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={startYear}
              onChange={(e) => setStartYear(e.target.value)}
              placeholder="e.g. 2025"
            />
          </div>
          <div className="min-w-[140px]">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">End year</label>
            <input
              type="number"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={endYear}
              onChange={(e) => setEndYear(e.target.value)}
              placeholder="e.g. 2029"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedStrategicPeriodId("");
              setSelectedFiscalYearId("");
              setSelectedDepartmentId("");
              setStartYear("");
              setEndYear("");
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Clear filters
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Export CSV
          </button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Strategic periods</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.strategicPeriods}</p>
          <p className="mt-1 text-xs text-slate-500">5-year planning windows</p>
        </article>
        <article className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Fiscal years mapped</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.fiscalYears}</p>
          <p className="mt-1 text-xs text-slate-500">Performance cycles configured</p>
        </article>
        <article className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Moderation coverage</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.moderatedCoverage.toFixed(1)}%</p>
          <p className="mt-1 text-xs text-slate-500">
            {data.summary.moderatedScorecards}/{data.summary.totalScorecards} scorecards
          </p>
        </article>
        <article className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg weighted score</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {data.summary.averageModeratedWeightedScore.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Moderated portfolio average</p>
        </article>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-lg font-medium">Trend chart by fiscal year</h3>
        <p className="mt-1 text-sm text-slate-600">Coverage % and average moderated weighted score trend.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="flex h-56 items-end gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
              {data.trend.length === 0 ? (
                <p className="text-sm text-slate-500">No trend data for selected filters.</p>
              ) : (
                data.trend.map((item) => (
                  <div key={item.fiscalYearId} className="flex flex-1 items-end gap-1">
                    <div
                      className="w-1/2 rounded-t bg-slate-900"
                      style={{ height: `${(item.moderatedCoverage / maxTrendCoverage) * 100}%` }}
                      title={`FY ${item.year} coverage: ${item.moderatedCoverage.toFixed(1)}%`}
                    />
                    <div
                      className="w-1/2 rounded-t bg-blue-500"
                      style={{ height: `${(item.averageModeratedWeighted / maxTrendWeighted) * 100}%` }}
                      title={`FY ${item.year} weighted: ${item.averageModeratedWeighted.toFixed(2)}`}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded bg-slate-900" />
              <span>Moderation coverage %</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded bg-blue-500" />
              <span>Average moderated weighted score</span>
            </div>
            <div className="mt-3 rounded-md bg-slate-50 p-2 text-slate-600">
              Coverage max: {maxTrendCoverage.toFixed(1)}% <br />
              Weighted max: {maxTrendWeighted.toFixed(2)}
            </div>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2">Fiscal year</th>
                <th className="p-2">Scorecards</th>
                <th className="p-2">Moderated</th>
                <th className="p-2">Coverage %</th>
                <th className="p-2">Avg weighted</th>
                <th className="p-2">Avg achieve %</th>
              </tr>
            </thead>
            <tbody>
              {data.trend.map((item) => (
                <tr key={item.fiscalYearId} className="border-t border-slate-100">
                  <td className="p-2 font-medium">{item.year}</td>
                  <td className="p-2 tabular-nums">{item.scorecards}</td>
                  <td className="p-2 tabular-nums">{item.moderatedScorecards}</td>
                  <td className="p-2 tabular-nums">{item.moderatedCoverage.toFixed(1)}</td>
                  <td className="p-2 tabular-nums">{item.averageModeratedWeighted.toFixed(2)}</td>
                  <td className="p-2 tabular-nums">{item.averageModeratedAchieve.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-medium">Risk distribution</h3>
          <div className="mt-4 space-y-3">
            {[
              { label: "Green", count: data.summary.riskCounts.Green, color: "bg-emerald-500" },
              { label: "Yellow", count: data.summary.riskCounts.Yellow, color: "bg-amber-400" },
              { label: "Red", count: data.summary.riskCounts.Red, color: "bg-rose-500" }
            ].map((item) => (
              <div key={item.label}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-slate-700">{item.label}</span>
                  <span className="font-medium tabular-nums">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className={`h-2 rounded-full ${item.color}`}
                    style={{
                      width: `${
                        data.summary.moderatedScorecards === 0
                          ? 0
                          : (item.count / data.summary.moderatedScorecards) * 100
                      }%`
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <h3 className="text-lg font-medium">Strategic periods</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Period</th>
                  <th className="p-2">Range</th>
                  <th className="p-2">Fiscal years</th>
                  <th className="p-2">Completed years</th>
                </tr>
              </thead>
              <tbody>
                {data.strategicPeriods.map((period) => (
                  <tr key={period.id} className="border-t border-slate-100">
                    <td className="p-2 font-medium">{period.name}</td>
                    <td className="p-2 tabular-nums">
                      {period.startYear} - {period.endYear}
                    </td>
                    <td className="p-2 tabular-nums">{period.fiscalYearCount}</td>
                    <td className="p-2 tabular-nums">{period.completedFiscalYears}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-medium">Goals hierarchy coverage</h3>
          <p className="mt-1 text-sm text-slate-600">
            Goal → strategic objective → strategic outcome → key action → KPI mapping across fiscal years.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Goal</th>
                  <th className="p-2">Years</th>
                  <th className="p-2">Objectives</th>
                  <th className="p-2">Outcomes</th>
                  <th className="p-2">Actions</th>
                  <th className="p-2">KPIs</th>
                </tr>
              </thead>
              <tbody>
                {topGoals.map((goal) => (
                  <tr key={goal.goal} className="border-t border-slate-100 align-top">
                    <td className="p-2 font-medium">{goal.goal}</td>
                    <td className="p-2 tabular-nums">
                      {goal.minYear && goal.maxYear ? `${goal.minYear}-${goal.maxYear}` : "-"}
                    </td>
                    <td className="p-2 tabular-nums">{goal.strategicObjectiveCount}</td>
                    <td className="p-2 tabular-nums">{goal.strategicOutcomeCount}</td>
                    <td className="p-2 tabular-nums">{goal.keyStrategicActionCount}</td>
                    <td className="p-2 tabular-nums">{goal.kpiCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-medium">Department moderation progress</h3>
          <p className="mt-1 text-sm text-slate-600">Readiness for governance review by department.</p>
          <div className="mt-3 space-y-3">
            {data.departments.slice(0, 8).map((item) => (
              <div key={item.department}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-700">{item.department}</span>
                  <span className="tabular-nums text-slate-600">
                    {item.moderated}/{item.scorecards}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-slate-900"
                    style={{ width: `${item.moderatedCoverage}%` }}
                  />
                </div>
              </div>
            ))}
            {data.departments.length === 0 ? (
              <p className="text-sm text-slate-500">No department cards available yet.</p>
            ) : null}
          </div>
        </article>
      </section>
    </div>
  );
}
