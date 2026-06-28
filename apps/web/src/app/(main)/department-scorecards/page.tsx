"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import { BalancedCardTabs } from "@/components/BalancedCardTabs";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { CascadeLineIndicators } from "@/components/CascadeIndicators";
import { PlanPerformanceTabs } from "@/components/PlanPerformanceTabs";
import { EvidenceModal } from "@/components/EvidenceModal";
import { ScorecardObjectivePinControl } from "@/components/ScorecardObjectivePinControl";
import { scorecardIdentityCellProps } from "@/lib/scorecardIdentityCell";
import { type ScorecardFreezeTier } from "@/lib/scorecardTableLayout";
import { useScorecardObjectivePin } from "@/lib/useScorecardObjectivePin";
import { useTableContainerWidth } from "@/lib/useTableContainerWidth";

const objectiveTextClamp = (tier: ScorecardFreezeTier) =>
  tier === "compact" || tier === "minimal" ? "line-clamp-3" : "";

type Me = { id: string; role: string };
type Department = { id: string; name: string };
type FiscalYear = { id: string; year: number; isActive?: boolean };
type Goal = { id: string; title?: string; fiscalYearId: string };
type StrategicObjectiveRef = { id: string; title: string; goalId: string };
type StrategicOutcomeRef = { id: string; title: string; strategicObjectiveId: string };
type KeyStrategicActionRef = { id: string; title: string; strategicOutcomeId: string };

type DepartmentKpi = {
  id: string;
  no: number;
  srNo?: string | null;
  title: string;
  goal?: string | null;
  strategicOutcome?: string | null;
  keyStrategicAction?: string | null;
  perspective: "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
  targetOutput: number;
  weight: number;
  measure: "Number" | "Percentage" | "Currency";
  specificObjective?: string;
  strategicObjective?: string;
  owningDepartment?: { id: string; name: string } | null;
  responsibleUsers?: { user: { id: string; name: string; email?: string } }[];
  initiatives?: {
    id: string;
    title: string;
    targetOutput?: number;
    department?: { name: string } | null;
    responsibleUsers?: { user: { id: string; name: string; email?: string } }[];
  }[];
  risks?: { id: string; title: string }[];
  aggregationMode?: string;
  isStandardsKpi?: boolean;
  technicalCommittee?: { id: string; code: string; name: string } | null;
};

const perspectiveOrder = ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"] as const;
const perspectiveLabel: Record<(typeof perspectiveOrder)[number], string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};
const perspectiveTargetWeights: Record<(typeof perspectiveOrder)[number], number> = {
  Financial: 15,
  Customer: 15,
  InternalProcess: 60,
  LearningAndGrowth: 10
};

const perspectiveDistributionCards = perspectiveOrder.map((perspective) => ({
  perspective,
  target: perspectiveTargetWeights[perspective]
}));

export default function DepartmentScorecardsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [objectives, setObjectives] = useState<StrategicObjectiveRef[]>([]);
  const [strategicOutcomes, setStrategicOutcomes] = useState<StrategicOutcomeRef[]>([]);
  const [keyStrategicActions, setKeyStrategicActions] = useState<KeyStrategicActionRef[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState("");
  const [kpis, setKpis] = useState<DepartmentKpi[]>([]);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [objectiveDetailsRow, setObjectiveDetailsRow] = useState<DepartmentKpi | null>(null);
  const { containerWidth, attachTableContainerRef } = useTableContainerWidth();
  const { pinObjectives, setPinObjectives, freezeTier, freezeTierMessage } = useScorecardObjectivePin({
    containerWidth
  });
  const [responsibilityDetailsRow, setResponsibilityDetailsRow] = useState<DepartmentKpi | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingKpis, setLoadingKpis] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [evidenceModal, setEvidenceModal] = useState<{
    departmentKpiId: string;
    kpiTitle: string;
  } | null>(null);
  const [resolvingEvidence, setResolvingEvidence] = useState<string | null>(null);

  const canViewAllYears = roleHasAtLeast(me?.role, "Manager");

  const openInitiativeEvidence = useCallback(
    async (kpi: DepartmentKpi, initiative: NonNullable<DepartmentKpi["initiatives"]>[number]) => {
      if (!selectedFiscalYearId || !selectedDepartmentId) return;
      setResolvingEvidence(initiative.id);
      try {
        const params = new URLSearchParams({
          corporateKpiId: kpi.id,
          initiativeId: initiative.id,
          departmentId: selectedDepartmentId,
          fiscalYearId: selectedFiscalYearId
        });
        const resolved = await apiJson<{ departmentKpiId: string | null }>(
          `/api/kpi-lines/resolve?${params.toString()}`
        );
        if (!resolved.departmentKpiId) {
          setError("No department KPI line found for this initiative yet.");
          return;
        }
        setEvidenceModal({
          departmentKpiId: resolved.departmentKpiId,
          kpiTitle: `${kpi.title} — ${initiative.title}`
        });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setResolvingEvidence(null);
      }
    },
    [selectedDepartmentId, selectedFiscalYearId]
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(user.role, "Manager");
      const [deptRows, fyRows, goalRows, objectiveRows, outcomeRows, actionRows] = await Promise.all([
        apiJson<Department[]>("/api/ref/departments"),
        apiJson<FiscalYear[]>(`/api/ref/fiscal-years${elevated ? "?all=1" : ""}`),
        apiJson<Goal[]>("/api/ref/goals"),
        apiJson<StrategicObjectiveRef[]>("/api/ref/strategic-objectives"),
        apiJson<StrategicOutcomeRef[]>("/api/ref/strategic-outcomes"),
        apiJson<KeyStrategicActionRef[]>("/api/ref/key-strategic-actions")
      ]);
      setMe(user);
      setDepartments(deptRows);
      setFiscalYears(fyRows);
      setGoals(goalRows);
      setObjectives(objectiveRows);
      setStrategicOutcomes(outcomeRows);
      setKeyStrategicActions(actionRows);
      setSelectedDepartmentId((prev) => (prev && deptRows.some((row) => row.id === prev) ? prev : (deptRows[0]?.id ?? "")));
      setSelectedFiscalYearId((prev) => {
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadKpis = useCallback(async () => {
    if (!selectedDepartmentId) {
      setKpis([]);
      return;
    }
    setLoadingKpis(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedFiscalYearId) params.set("fiscalYearId", selectedFiscalYearId);
      if (canViewAllYears) params.set("all", "1");
      const query = params.toString() ? `?${params.toString()}` : "";
      const rows = await apiJson<DepartmentKpi[]>(
        `/api/kpis/corporate/applicable-department/${selectedDepartmentId}${query}`
      );
      setKpis(rows);
    } catch (e) {
      setError((e as Error).message);
      setKpis([]);
    } finally {
      setLoadingKpis(false);
    }
  }, [selectedDepartmentId, selectedFiscalYearId, canViewAllYears]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadInitial();
    });
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedDepartmentId) return;
    queueMicrotask(() => {
      void loadKpis();
    });
  }, [loadKpis, selectedDepartmentId, selectedFiscalYearId]);

  const groupedByPerspective = useMemo(() => {
    const grouped = new Map<string, DepartmentKpi[]>();
    for (const key of perspectiveOrder) grouped.set(key, []);
    for (const row of kpis) {
      const existing = grouped.get(row.perspective) ?? [];
      grouped.set(row.perspective, [...existing, row]);
    }
    return grouped;
  }, [kpis]);

  const redistributedWeightByKpiId = useMemo(() => {
    const byId: Record<string, number> = {};
    for (const perspective of perspectiveOrder) {
      const rows = groupedByPerspective.get(perspective) ?? [];
      if (rows.length === 0) continue;
      const target = perspectiveTargetWeights[perspective];
      const originalTotal = rows.reduce((sum, row) => sum + Number(row.weight || 0), 0);
      if (originalTotal > 0) {
        let assigned = 0;
        rows.forEach((row, index) => {
          const raw = (Number(row.weight || 0) / originalTotal) * target;
          const normalized = index === rows.length - 1 ? target - assigned : Number(raw.toFixed(4));
          byId[row.id] = Number(normalized.toFixed(4));
          assigned += byId[row.id];
        });
      } else {
        const even = Number((target / rows.length).toFixed(4));
        let assigned = 0;
        rows.forEach((row, index) => {
          const normalized = index === rows.length - 1 ? target - assigned : even;
          byId[row.id] = Number(normalized.toFixed(4));
          assigned += byId[row.id];
        });
      }
    }
    return byId;
  }, [groupedByPerspective]);

  const totals = useMemo(() => {
    const redistributedTotal = Object.values(redistributedWeightByKpiId).reduce((sum, weight) => sum + Number(weight || 0), 0);
    return {
      lines: kpis.length,
      totalWeight: Number(redistributedTotal.toFixed(4)),
      initiatives: kpis.reduce((sum, row) => sum + (row.initiatives?.length ?? 0), 0)
    };
  }, [kpis, redistributedWeightByKpiId]);

  const objectiveDetails = useMemo(() => {
    if (!objectiveDetailsRow) return null;
    const objective =
      objectives.find(
        (item) => item.title.trim().toLowerCase() === (objectiveDetailsRow.strategicObjective ?? "").trim().toLowerCase()
      ) ?? null;
    const goal = objective ? goals.find((item) => item.id === objective.goalId) : null;
    const relatedOutcomes = objective ? strategicOutcomes.filter((item) => item.strategicObjectiveId === objective.id) : [];
    const selectedOutcome =
      relatedOutcomes.find(
        (item) =>
          item.title.trim().toLowerCase() === (objectiveDetailsRow.strategicOutcome ?? "").trim().toLowerCase()
      ) ?? relatedOutcomes[0];
    const relatedActions = selectedOutcome
      ? keyStrategicActions.filter((item) => item.strategicOutcomeId === selectedOutcome.id)
      : [];
    const selectedAction =
      relatedActions.find(
        (item) =>
          item.title.trim().toLowerCase() === (objectiveDetailsRow.keyStrategicAction ?? "").trim().toLowerCase()
      ) ?? relatedActions[0];
    return {
      goal: objectiveDetailsRow.goal || goal?.title || "Not specified",
      strategicObjective: objectiveDetailsRow.strategicObjective || objective?.title || "Not specified",
      strategicOutcome: objectiveDetailsRow.strategicOutcome || selectedOutcome?.title || "Not specified",
      keyStrategicAction: objectiveDetailsRow.keyStrategicAction || selectedAction?.title || "Not specified",
      kpi: objectiveDetailsRow.specificObjective || objectiveDetailsRow.title || "Not specified"
    };
  }, [objectiveDetailsRow, goals, objectives, strategicOutcomes, keyStrategicActions]);

  const responsibilityDetails = useMemo(() => {
    if (!responsibilityDetailsRow) return [];
    const uniqueById = new Map<string, { id: string; name: string; email?: string }>();
    const initiativeUsers = (responsibilityDetailsRow.initiatives ?? []).flatMap(
      (initiative) => initiative.responsibleUsers ?? []
    );
    if (initiativeUsers.length > 0) {
      for (const join of initiativeUsers) uniqueById.set(join.user.id, join.user);
      return [...uniqueById.values()];
    }
    for (const join of responsibilityDetailsRow.responsibleUsers ?? []) {
      uniqueById.set(join.user.id, join.user);
    }
    return [...uniqueById.values()];
  }, [responsibilityDetailsRow]);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading department card workspace...</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Department Card — Plan</h1>
        <p className="mt-2 text-sm text-slate-600">
          Department-level planning view — cascade targets and weights from corporate KPI lines.
        </p>
        <BalancedCardTabs active="department" />
        <PlanPerformanceTabs level="department" active="plan" />
        <CascadeHelpCallout variant="plan" />
      </section>

      <SectionJumpNav
        sections={[
          { id: "dept-plan-filters", label: "Filters" },
          { id: "dept-plan-summary", label: "Summary" },
          { id: "dept-plan-weights", label: "Weights" },
          ...(kpis.length > 0
            ? [{ id: "dept-plan-kpi-lines", label: "KPI lines", badge: String(kpis.length) }]
            : [])
        ]}
        accent="plan"
      />

      <section
        id="dept-plan-filters"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">Filters</h2>
        <p className="mt-1 text-sm text-slate-600">
          Choose a department and fiscal year to view applicable KPI lines.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Department</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
            >
              {departments.length === 0 ? <option value="">No departments</option> : null}
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Fiscal year</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={selectedFiscalYearId}
              onChange={(e) => setSelectedFiscalYearId(e.target.value)}
            >
              {fiscalYears.length === 0 ? <option value="">No fiscal years</option> : null}
              {fiscalYears.map((fiscalYear) => (
                <option key={fiscalYear.id} value={fiscalYear.id}>
                  FY {fiscalYear.year}
                  {fiscalYear.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section
        id="dept-plan-summary"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">Department Summary</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">KPI Lines</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.lines}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Total Weight</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.totalWeight}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Initiatives</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{totals.initiatives}</p>
          </div>
        </div>
      </section>

      <section
        id="dept-plan-weights"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">Perspective Weight Distribution</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {perspectiveDistributionCards.map((item) => (
            <div key={item.perspective} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {perspectiveLabel[item.perspective]}
              </p>
              <p className="mt-2 text-sm text-slate-700">Target: {item.target}%</p>
            </div>
          ))}
        </div>
      </section>

      <section
        id="dept-plan-kpi-lines"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">KPI Lines by Perspective</h2>
        {error ? <p className="mt-2 text-sm text-rose-700">{error}</p> : null}
        {loadingKpis ? <p className="mt-2 text-sm text-slate-600">Loading KPI lines...</p> : null}
        {!loadingKpis && kpis.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No KPI lines found for this department and fiscal year.</p>
        ) : null}
        <div className="mt-4">
          <ScorecardObjectivePinControl
            pinned={pinObjectives}
            onPinnedChange={setPinObjectives}
            freezeTierMessage={freezeTierMessage}
          />
        </div>
        <div ref={attachTableContainerRef} className="mt-4 space-y-4">
          {perspectiveOrder.map((perspective) => {
            const items = groupedByPerspective.get(perspective) ?? [];
            if (items.length === 0) return null;
            return (
              <article key={perspective} className="overflow-hidden rounded-lg border border-slate-200">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                  <h3 className="font-semibold text-slate-900">{perspectiveLabel[perspective]}</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-600">{items.length} line(s)</span>
                    <ScorecardObjectivePinControl
                      variant="button"
                      pinned={pinObjectives}
                      onPinnedChange={setPinObjectives}
                    />
                  </div>
                </header>
                <div
                  className="overflow-x-auto"
                  tabIndex={0}
                  role="region"
                  aria-label={`${perspectiveLabel[perspective]} KPI lines`}
                >
                  <table className="w-full min-w-[1050px] table-fixed break-words text-left text-sm">
                    <thead className="sticky top-0 z-20 bg-slate-50">
                      <tr>
                        <th scope="col" className="w-12 p-2 text-left align-top">No.</th>
                        <th scope="col" className="w-16 p-2 text-left align-top">SR No.</th>
                        <th
                          scope="col"
                          {...scorecardIdentityCellProps(2, freezeTier, { isHeader: true, background: "bg-slate-50" })}
                        >
                          Strategic Objective
                        </th>
                        <th
                          scope="col"
                          {...scorecardIdentityCellProps(3, freezeTier, { isHeader: true, background: "bg-slate-50" })}
                        >
                          Specific objective/Performance Indicator
                        </th>
                        <th className="w-20 whitespace-nowrap p-2 text-left align-top">Weight</th>
                        <th className="w-24 p-2 text-left align-top">Measure</th>
                        <th className="w-20 p-2 text-left align-top">Target Output</th>
                        <th className="w-36 p-2 text-left align-top">Cascade</th>
                        <th className="w-32 whitespace-nowrap p-2 text-left align-top">Responsibility</th>
                        <th className="w-24 p-2 text-left align-top">Initiatives</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((kpi) => {
                        const expanded = !!expandedRows[kpi.id];
                        const responsibilityCount = new Set([
                          ...(kpi.initiatives ?? []).flatMap((initiative) =>
                            (initiative.responsibleUsers ?? []).map((join) => join.user.id)
                          ),
                          ...((kpi.initiatives?.length ?? 0) === 0
                            ? (kpi.responsibleUsers ?? []).map((join) => join.user.id)
                            : [])
                        ]).size;
                        return (
                          <Fragment key={kpi.id}>
                            <tr className="border-t border-slate-100 align-top">
                              <td className="p-2 font-semibold text-slate-900">{kpi.no}</td>
                              <td className="p-2">{kpi.srNo || "—"}</td>
                              <td {...scorecardIdentityCellProps(2, freezeTier, { background: "bg-white" })}>
                                <button
                                  type="button"
                                  className={`text-left text-indigo-700 underline hover:text-indigo-900 ${objectiveTextClamp(freezeTier)}`}
                                  onClick={() => setObjectiveDetailsRow(kpi)}
                                >
                                  {kpi.strategicObjective || "Not specified"}
                                </button>
                              </td>
                              <td {...scorecardIdentityCellProps(3, freezeTier, { background: "bg-white" })}>
                                <span className={`block break-words ${objectiveTextClamp(freezeTier)}`}>
                                  {kpi.specificObjective || kpi.title}
                                </span>
                              </td>
                              <td className="p-2">
                                <span className="font-medium text-slate-900">
                                  {(redistributedWeightByKpiId[kpi.id] ?? 0).toFixed(2)}
                                </span>
                              </td>
                              <td className="p-2">{kpi.measure}</td>
                              <td className="p-2">{kpi.targetOutput}</td>
                              <td className="p-2">
                                <CascadeLineIndicators
                                  aggregationMode={kpi.aggregationMode}
                                  isStandardsKpi={kpi.isStandardsKpi}
                                  technicalCommittee={kpi.technicalCommittee}
                                />
                              </td>
                              <td className="p-2">
                                <button
                                  type="button"
                                  className="text-indigo-700 underline hover:text-indigo-900 disabled:cursor-not-allowed disabled:text-slate-400"
                                  onClick={() => setResponsibilityDetailsRow(kpi)}
                                  disabled={responsibilityCount === 0}
                                >
                                  {responsibilityCount > 0 ? `${responsibilityCount} user${responsibilityCount === 1 ? "" : "s"}` : "—"}
                                </button>
                              </td>
                              <td className="p-2">
                                <button
                                  type="button"
                                  className="text-indigo-700 underline hover:text-indigo-900"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [kpi.id]: !prev[kpi.id]
                                    }))
                                  }
                                >
                                  {kpi.initiatives?.length || 0} {expanded ? "hide" : "show"}
                                </button>
                              </td>
                            </tr>
                            {expanded ? (
                              <tr className="border-t border-slate-100 bg-slate-50/60">
                                <td className="p-2" colSpan={9}>
                                  <div className="ml-6 overflow-x-auto rounded-md border border-slate-200 bg-white">
                                    {kpi.initiatives && kpi.initiatives.length > 0 ? (
                                      <table className="w-full min-w-[920px] table-fixed break-words text-xs">
                                        <thead className="bg-slate-50">
                                          <tr>
                                            <th className="p-2 text-left align-top font-semibold text-slate-700">Initiative</th>
                                            <th className="w-20 p-2 text-left align-top font-semibold text-slate-700">Target</th>
                                            <th className="w-40 p-2 text-left align-top font-semibold text-slate-700">Department</th>
                                            <th className="w-64 p-2 text-left align-top font-semibold text-slate-700">Responsibility</th>
                                            <th className="w-28 p-2 text-left align-top font-semibold text-slate-700">Evidence</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {kpi.initiatives.map((initiative) => {
                                            const responsibility =
                                              initiative.responsibleUsers && initiative.responsibleUsers.length > 0
                                                ? initiative.responsibleUsers.map((join) => join.user.name).join(", ")
                                                : "Unassigned";
                                            return (
                                            <tr key={initiative.id} className="border-t border-slate-100 align-top">
                                              <td className="p-2 text-slate-800">{initiative.title}</td>
                                              <td className="p-2 text-slate-700">{initiative.targetOutput ?? 0}</td>
                                              <td className="p-2 text-slate-700">
                                                {initiative.department?.name ?? kpi.owningDepartment?.name ?? "Unassigned"}
                                              </td>
                                              <td className="p-2 text-slate-700">{responsibility}</td>
                                              <td className="p-2">
                                                <button
                                                  type="button"
                                                  className="text-indigo-700 underline hover:text-indigo-900 disabled:opacity-50"
                                                  disabled={resolvingEvidence === initiative.id}
                                                  onClick={() => void openInitiativeEvidence(kpi, initiative)}
                                                >
                                                  {resolvingEvidence === initiative.id ? "Loading…" : "Open evidence"}
                                                </button>
                                              </td>
                                            </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    ) : (
                                      <p className="p-2 text-xs text-slate-500">No child initiatives.</p>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {objectiveDetailsRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="objective-details-title"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="objective-details-title" className="text-lg font-semibold text-slate-900">
                  Strategy details
                </h3>
                <p className="mt-1 text-sm text-slate-600">Context for this department KPI line.</p>
              </div>
              <button
                type="button"
                onClick={() => setObjectiveDetailsRow(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="rounded-md border border-emerald-300 bg-emerald-50/40 px-3 py-2">
                <dt className="font-medium text-emerald-800">Goal</dt>
                <dd className="text-slate-900">{objectiveDetails?.goal ?? "Not specified"}</dd>
              </div>
              <div className="rounded-md border border-blue-300 bg-blue-50/40 px-3 py-2">
                <dt className="font-medium text-blue-800">Strategic Objective</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicObjective ?? "Not specified"}</dd>
              </div>
              <div className="rounded-md border border-purple-300 bg-purple-50/40 px-3 py-2">
                <dt className="font-medium text-purple-800">Strategic Outcome</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicOutcome ?? "Not specified"}</dd>
              </div>
              <div className="rounded-md border border-amber-300 bg-amber-50/40 px-3 py-2">
                <dt className="font-medium text-amber-800">Key Strategic Action</dt>
                <dd className="text-slate-900">{objectiveDetails?.keyStrategicAction ?? "Not specified"}</dd>
              </div>
              <div className="rounded-md border border-rose-300 bg-rose-50/40 px-3 py-2">
                <dt className="font-medium text-rose-800">KPI</dt>
                <dd className="text-slate-900">{objectiveDetails?.kpi ?? "Not specified"}</dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}

      {responsibilityDetailsRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="responsibility-details-title"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="responsibility-details-title" className="text-lg font-semibold text-slate-900">
                  Responsibility details
                </h3>
                <p className="mt-1 text-sm text-slate-600">Users assigned across initiatives for this KPI line.</p>
              </div>
              <button
                type="button"
                onClick={() => setResponsibilityDetailsRow(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            {responsibilityDetails.length > 0 ? (
              <ul className="space-y-2">
                {responsibilityDetails.map((user) => (
                  <li key={user.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-sm font-medium text-slate-900">{user.name}</p>
                    {user.email ? <p className="text-xs text-slate-600">{user.email}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No users assigned.</p>
            )}
          </div>
        </div>
      ) : null}

      {evidenceModal && selectedFiscalYearId ? (
        <EvidenceModal
          open
          onClose={() => setEvidenceModal(null)}
          departmentKpiId={evidenceModal.departmentKpiId}
          fiscalYearId={selectedFiscalYearId}
          kpiTitle={evidenceModal.kpiTitle}
          canEdit
        />
      ) : null}
    </div>
  );
}
