"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import { BalancedCardTabs } from "@/components/BalancedCardTabs";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { PlanPerformanceTabs } from "@/components/PlanPerformanceTabs";
import { ScorecardPerformanceGrid } from "@/components/ScorecardPerformanceGrid";

type Me = { id: string; role: string };
type Department = { id: string; name: string };
type FiscalYear = { id: string; year: number; isActive?: boolean };

export default function DepartmentCardPerformancePage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [departmentId, setDepartmentId] = useState("");
  const [fiscalYearId, setFiscalYearId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(user.role, "Manager");
      const [deptRows, fyRows] = await Promise.all([
        apiJson<Department[]>("/api/ref/departments"),
        apiJson<FiscalYear[]>(`/api/ref/fiscal-years${elevated ? "?all=1" : ""}`)
      ]);
      setDepartments(deptRows);
      setFiscalYears(fyRows);
      setDepartmentId((prev) =>
        prev && deptRows.some((row) => row.id === prev) ? prev : (deptRows[0]?.id ?? "")
      );
      setFiscalYearId((prev) => {
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Department Card — Performance</h1>
        <p className="mt-2 text-sm text-slate-600">
          Upward roll-up of individual actuals into department KPI lines for the selected department. Plan targets live
          on the Plan tab.
        </p>
        <BalancedCardTabs active="department" />
        <PlanPerformanceTabs level="department" active="performance" />
        <CascadeHelpCallout />

        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Department</span>
            <select
              className="mt-1 block min-w-[12rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              disabled={loading}
            >
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fiscal year</span>
            <select
              className="mt-1 block min-w-[8rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={fiscalYearId}
              onChange={(e) => setFiscalYearId(e.target.value)}
              disabled={loading}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-slate-600">
            <Link href="/department-scorecards" className="font-medium text-cyan-800 underline hover:text-cyan-900">
              ← Back to Plan
            </Link>
          </p>
        </div>

        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
      </section>

      {fiscalYearId && departmentId ? (
        <ScorecardPerformanceGrid
          level="department"
          fiscalYearId={fiscalYearId}
          departmentId={departmentId}
          departmentName={departments.find((dept) => dept.id === departmentId)?.name}
          fiscalYearLabel={
            fiscalYears.find((fy) => fy.id === fiscalYearId)
              ? `FY ${fiscalYears.find((fy) => fy.id === fiscalYearId)!.year}`
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
