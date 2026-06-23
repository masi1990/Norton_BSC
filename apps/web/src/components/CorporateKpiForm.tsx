"use client";

import { useMemo, useState } from "react";
import {
  aggregationModeHelp,
  aggregationModeLabel,
  KPI_AGGREGATION_MODES,
  type KpiAggregationMode
} from "@/lib/kpiAggregationMode";

type KpiScope = "SelectedDepartments" | "AllDepartments" | "OrganizationWide";

export type BscPerspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export type CorporateKpiFormState = {
  perspective: BscPerspective;
  /** Strategy hierarchy: parent strategic objective (dropdown). */
  strategicObjectiveId: string;
  strategicObjective: string;
  specificObjective: string;
  measure: string;
  targetOutput: number;
  weight: number;
  fiscalYearId: string;
  owningDepartmentId: string;
  applicabilityScope: KpiScope;
  applicableDepartmentIds: string[];
  responsibleUserIds: string[];
  useCanonicalFinancialValues: boolean;
  aggregationMode: KpiAggregationMode;
  keyStrategicActionId: string;
};

const perspectiveLabels: Record<BscPerspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

type Fy = { id: string; year: number };
type Action = { id: string; title: string };
export type ActionWithStrategicObjective = { id: string; title: string; strategicObjectiveId: string };
type So = { id: string; title: string };
export type UserOpt = { id: string; name: string; email?: string; departmentId?: string | null; department?: { id: string; name: string } | null };

type KeyActionMode = "hidden" | "optional" | "required";

const INLINE_DEPT_NAMES = 4;

export function nonNegativeOrZero(input: string): number {
  const n = parseFloat(input);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

/** Unique home-department ids for the given responsible users (set in user admin). Used on submit instead of manual scope. */
export function applicableDepartmentIdsFromResponsibleUserIds(
  userIds: string[],
  userList: { id: string; departmentId?: string | null }[]
): string[] {
  const set = new Set<string>();
  for (const id of userIds) {
    const u = userList.find((x) => x.id === id);
    if (u?.departmentId) set.add(u.departmentId);
  }
  return [...set];
}

export const defaultCorporateKpiForm = (): CorporateKpiFormState => ({
  perspective: "Financial",
  strategicObjectiveId: "",
  strategicObjective: "",
  specificObjective: "",
  measure: "Number",
  targetOutput: 0,
  weight: 0,
  fiscalYearId: "",
  owningDepartmentId: "",
  applicabilityScope: "SelectedDepartments",
  applicableDepartmentIds: [],
  responsibleUserIds: [],
  useCanonicalFinancialValues: false,
  aggregationMode: "IndependentWeighted",
  keyStrategicActionId: ""
});

export function CorporateKpiForm({
  value,
  onChange,
  fys,
  actions,
  keyActionMode,
  onSubmit,
  saving,
  submitLabel,
  onToggleResponsibleUser,
  onOpenResponsibilityModal,
  disabled,
  strategyHierarchyMode,
  strategicObjectives,
  actionsWithStrategicObjective,
  usersForResponsibility,
  responsibilityLayout = "inline",
  onRequestHierarchyView,
  blankInitialDropdowns = false
}: {
  value: CorporateKpiFormState;
  onChange: (patch: Partial<CorporateKpiFormState>) => void;
  fys: Fy[];
  actions: Action[];
  keyActionMode: KeyActionMode;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  submitLabel: string;
  onToggleResponsibleUser?: (id: string) => void;
  /** When responsibilityLayout is "modal", open full-screen picker; toggles are handled there. */
  onOpenResponsibilityModal?: () => void;
  disabled?: boolean;
  strategyHierarchyMode?: boolean;
  strategicObjectives?: So[];
  actionsWithStrategicObjective?: ActionWithStrategicObjective[];
  usersForResponsibility?: UserOpt[];
  responsibilityLayout?: "inline" | "modal";
  onRequestHierarchyView?: () => void;
  /**
   * When true (e.g. strategy tree create flow), fiscal year and key action need explicit selection — no first-option default.
   */
  blankInitialDropdowns?: boolean;
}) {
  const [deptListModalOpen, setDeptListModalOpen] = useState(false);

  /** In strategy-hierarchy create flows, `strategicObjectives` is always passed (may be `[]` before any exist). */
  const soList = strategyHierarchyMode && Array.isArray(strategicObjectives) ? strategicObjectives : null;
  const actWithSo = useMemo(
    () => actionsWithStrategicObjective ?? [],
    [actionsWithStrategicObjective]
  );

  const filteredKeyActions = useMemo(() => {
    if (soList && soList.length > 0) {
      if (!value.strategicObjectiveId) {
        return [];
      }
      return actWithSo.filter((a) => a.strategicObjectiveId === value.strategicObjectiveId);
    }
    return actWithSo;
  }, [soList, value.strategicObjectiveId, actWithSo]);

  const onStrategicObjectiveIdChange = (id: string) => {
    const soTitle = (soList ?? []).find((s) => s.id === id)?.title ?? "";
    onChange({
      strategicObjectiveId: id,
      strategicObjective: soTitle,
      keyStrategicActionId: ""
    });
  };

  const onKeyActionChange = (keyStrategicActionId: string) => {
    const row = actWithSo.find((a) => a.id === keyStrategicActionId);
    const soId = row?.strategicObjectiveId ?? value.strategicObjectiveId;
    const soTitle = (soList ?? []).find((s) => s.id === soId)?.title ?? value.strategicObjective;
    onChange({
      keyStrategicActionId,
      strategicObjectiveId: soId,
      strategicObjective: soTitle
    });
  };

  const departmentsFromResponsibleUsers = useMemo(() => {
    if (!usersForResponsibility || value.responsibleUserIds.length === 0) return [] as { id: string; name: string }[];
    const m = new Map<string, string>();
    for (const uid of value.responsibleUserIds) {
      const u = usersForResponsibility.find((x) => x.id === uid);
      if (!u?.departmentId) continue;
      if (m.has(u.departmentId)) continue;
      const name = u.department?.name?.trim() || "Unnamed department";
      m.set(u.departmentId, name);
    }
    return [...m.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [usersForResponsibility, value.responsibleUserIds]);

  const selectedUsersWithoutHomeDept = useMemo(() => {
    if (!usersForResponsibility || value.responsibleUserIds.length === 0) return 0;
    return value.responsibleUserIds.filter((id) => {
      const u = usersForResponsibility.find((x) => x.id === id);
      return u && !u.departmentId;
    }).length;
  }, [usersForResponsibility, value.responsibleUserIds]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {fys.length === 0 ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          No fiscal years available yet. Create a fiscal-year row before creating corporate KPIs.
        </p>
      ) : null}
      <label className="text-sm">
        <span className="mb-1 block text-slate-700">
          {soList ? <span className="text-slate-500">Step 1 — </span> : null}Fiscal year
        </span>
        <select
          className="w-full rounded-md border border-slate-300 px-3 py-2"
          value={value.fiscalYearId}
          onChange={(e) => onChange({ fiscalYearId: e.target.value })}
          required
          disabled={fys.length === 0}
        >
          {blankInitialDropdowns && fys.length > 0 && !value.fiscalYearId && (
            <option value="">Select a fiscal year</option>
          )}
          {fys.map((fy) => (
            <option key={fy.id} value={fy.id}>
              FY {fy.year}
            </option>
          ))}
        </select>
      </label>
      {soList ? (
        <div className="text-sm">
          <span className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span className="text-slate-700">
              <span className="text-slate-500">Step 2 — </span>Strategic objective (BSC description)
            </span>
            {onRequestHierarchyView ? (
              <button
                type="button"
                onClick={onRequestHierarchyView}
                className="shrink-0 text-sm font-medium text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-800"
              >
                View plan chain (1–4) ↗
              </button>
            ) : null}
          </span>
          <label className="mt-1 block">
            <span className="sr-only">Strategic objective (BSC description)</span>
            {soList.length === 0 ? (
              blankInitialDropdowns && !value.fiscalYearId ? (
                <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-sm text-slate-700">
                  Select fiscal year in Step 1 to load strategic objectives.
                </p>
              ) : (
                <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
                  No strategic objectives found for this fiscal year. Create one under a goal in the same fiscal year,
                  then return here.
                </p>
              )
            ) : (
              <>
                {!value.fiscalYearId ? (
                  <p className="text-xs text-slate-500">Choose fiscal year in Step 1 first.</p>
                ) : null}
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                  value={value.strategicObjectiveId}
                  onChange={(e) => onStrategicObjectiveIdChange(e.target.value)}
                  required
                  disabled={disabled || (blankInitialDropdowns && !value.fiscalYearId)}
                >
                  {!value.strategicObjectiveId && (
                    <option value="">Select a strategic objective</option>
                  )}
                  {value.strategicObjectiveId && !soList.some((s) => s.id === value.strategicObjectiveId) && (
                    <option value={value.strategicObjectiveId} disabled>
                      (objective was removed from the plan — choose another)
                    </option>
                  )}
                  {soList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </>
            )}
            {soList.length > 0 ? (
              <span className="mt-0.5 block text-xs text-slate-500">
                Same strategic objectives you create in the plan tree. This title is the BSC line sent with the corporate
                KPI and links the KPI in the hierarchy.
              </span>
            ) : null}
          </label>
        </div>
      ) : null}
      {keyActionMode !== "hidden" ? (
        soList && soList.length > 0 && value.strategicObjectiveId && filteredKeyActions.length === 0 ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
            No key strategic action exists for this strategic objective. Add a key action under the relevant outcome first.
          </p>
        ) : soList && soList.length === 0 ? null : actions.length > 0 || (soList && (filteredKeyActions.length > 0 || !value.strategicObjectiveId)) ? (
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">
              {soList ? <span className="text-slate-500">Step 3 — </span> : null}Key strategic action
              {keyActionMode === "optional" ? " (optional — link a hierarchy line)" : ""}
              {keyActionMode === "required" ? " (required for strategy hierarchy)" : ""}
            </span>
            {soList && !value.fiscalYearId ? (
              <p className="text-xs text-slate-500">Choose fiscal year in Step 1 first.</p>
            ) : soList && !value.strategicObjectiveId ? (
              <p className="text-xs text-slate-500">Choose a strategic objective in Step 2 first.</p>
            ) : null}
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={value.keyStrategicActionId}
              onChange={(e) => (soList ? onKeyActionChange(e.target.value) : onChange({ keyStrategicActionId: e.target.value }))}
              required={keyActionMode === "required"}
              disabled={!!soList && soList.length > 0 && (!value.fiscalYearId || !value.strategicObjectiveId)}
            >
              {keyActionMode === "optional" ? <option value="">None — corporate catalog only</option> : null}
              {soList && keyActionMode === "required" && !value.keyStrategicActionId && filteredKeyActions.length > 0 && (
                <option value="">Select a key strategic action</option>
              )}
              {soList && keyActionMode === "required" && !value.keyStrategicActionId && filteredKeyActions.length === 0 && value.strategicObjectiveId && (
                <option value="" disabled>
                  (no key actions for this objective)
                </option>
              )}
              {(soList ? filteredKeyActions : actions).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        ) : null
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-slate-700">Balanced Scorecard perspective</span>
          <select
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            value={value.perspective}
            onChange={(e) => onChange({ perspective: e.target.value as BscPerspective })}
            required
          >
            {Object.entries(perspectiveLabels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-700">Measure</span>
          <select
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            value={value.measure}
            onChange={(e) => onChange({ measure: e.target.value })}
            required
          >
            <option value="Number">Number</option>
            <option value="Percentage">Percentage</option>
            <option value="Currency">Currency</option>
          </select>
        </label>
      </div>
      {!soList ? (
        <label className="text-sm">
          <span className="mb-1 block text-slate-700">Strategic objective (BSC description)</span>
          <textarea
            className="min-h-16 w-full rounded-md border border-slate-300 px-3 py-2"
            value={value.strategicObjective}
            onChange={(e) => onChange({ strategicObjective: e.target.value })}
            required
            disabled={disabled}
          />
          <span className="mt-0.5 block text-xs text-slate-500">
            Narrative for the scorecard. When using the strategy-hierarchy form, this field is a dropdown in Step 2.
          </span>
        </label>
      ) : null}
      <label className="text-sm">
        <span className="mb-1 block text-slate-700">Specific objective / performance indicator</span>
        <textarea
          className="min-h-16 w-full rounded-md border border-slate-300 px-3 py-2"
          value={value.specificObjective}
          onChange={(e) => onChange({ specificObjective: e.target.value })}
          required
        />
        <span className="mt-0.5 block text-xs text-slate-500">
          Used as the KPI name in systems and on strategy maps (same as the former “KPI title”).
        </span>
      </label>
      {usersForResponsibility && usersForResponsibility.length > 0 ? (
        responsibilityLayout === "modal" && onOpenResponsibilityModal ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-slate-800">Responsibility</p>
                <p className="text-xs text-slate-600">
                  {value.responsibleUserIds.length} user{value.responsibleUserIds.length === 1 ? "" : "s"} selected.
                  In-scope departments follow their home org units.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenResponsibilityModal}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"
              >
                Choose users…
              </button>
            </div>
          </div>
        ) : (
          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-800">Responsibility</legend>
            <p className="mb-2 text-xs text-slate-600">
              Users accountable or responsible for this KPI (optional). Department scorecard scope is taken from the home
              org units of the users you select (configured in user admin).
            </p>
            <ul className="mt-1 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto text-sm sm:grid-cols-2">
              {usersForResponsibility.map((u) => (
                <li key={u.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={value.responsibleUserIds.includes(u.id)}
                      onChange={() => onToggleResponsibleUser?.(u.id)}
                    />
                    <span>
                      {u.name}
                      {u.department ? (
                        <span className="text-slate-500"> · {u.department.name}</span>
                      ) : null}
                      {u.email ? <span className="text-slate-500"> — {u.email}</span> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )
      ) : null}
      {usersForResponsibility && value.responsibleUserIds.length > 0 ? (
        <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/50 p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-900/90">Departments in scope (saved on create)</p>
          <p className="mt-0.5 text-xs text-slate-600">
            These are the home org units of the users you selected. Department scorecard links for this KPI use this set.
          </p>
          {departmentsFromResponsibleUsers.length > 0 ? (
            <div className="mt-2">
              <p className="text-slate-800">
                {departmentsFromResponsibleUsers.length > INLINE_DEPT_NAMES ? (
                  <>
                    {departmentsFromResponsibleUsers
                      .slice(0, INLINE_DEPT_NAMES)
                      .map((d) => d.name)
                      .join(", ")}
                    <span className="text-slate-500">
                      {" "}
                      and {departmentsFromResponsibleUsers.length - INLINE_DEPT_NAMES} more
                    </span>
                  </>
                ) : (
                  departmentsFromResponsibleUsers.map((d) => d.name).join(", ")
                )}
              </p>
              {departmentsFromResponsibleUsers.length > INLINE_DEPT_NAMES ? (
                <button
                  type="button"
                  onClick={() => setDeptListModalOpen(true)}
                  className="mt-2 text-sm font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
                >
                  View all {departmentsFromResponsibleUsers.length} departments
                </button>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-amber-900">
              None yet — the selected user{value.responsibleUserIds.length === 1 ? " has" : "s have"} no home department in
              user admin. Set a home org unit so this KPI can link to department cards.
            </p>
          )}
          {selectedUsersWithoutHomeDept > 0 && departmentsFromResponsibleUsers.length > 0 ? (
            <p className="mt-2 text-xs text-amber-900">
              {selectedUsersWithoutHomeDept} user{selectedUsersWithoutHomeDept === 1 ? " has" : "s have"} no home
              department; they do not add an org to this list.
            </p>
          ) : null}
        </div>
      ) : null}
      {deptListModalOpen ? (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setDeptListModalOpen(false)}
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="All departments in scope"
          >
            <h3 className="text-lg font-semibold text-slate-900">All departments in scope</h3>
            <p className="mt-1 text-sm text-slate-600">
              These will be stored with the corporate KPI (from the home org units of selected users).
            </p>
            <ol className="mt-3 max-h-64 list-decimal space-y-1.5 overflow-y-auto pl-5 text-sm text-slate-800">
              {departmentsFromResponsibleUsers.map((d) => (
                <li key={d.id}>{d.name}</li>
              ))}
            </ol>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setDeptListModalOpen(false)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-slate-700">Target output</span>
          <input
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            type="number"
            min={0}
            step="any"
            value={value.targetOutput}
            onChange={(e) => onChange({ targetOutput: nonNegativeOrZero(e.target.value) })}
            required
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-700">Weight (%)</span>
          <input
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            type="number"
            min={0}
            step="any"
            value={value.weight}
            onChange={(e) => onChange({ weight: nonNegativeOrZero(e.target.value) })}
            required
          />
        </label>
      </div>
      <label className="text-sm">
        <span className="mb-1 block text-slate-700">Aggregation mode</span>
        <select
          className="w-full rounded-md border border-slate-300 px-3 py-2"
          value={value.useCanonicalFinancialValues ? "SharedOutcome" : value.aggregationMode}
          onChange={(e) =>
            onChange({ aggregationMode: e.target.value as KpiAggregationMode })
          }
          disabled={value.useCanonicalFinancialValues}
        >
          {KPI_AGGREGATION_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {aggregationModeLabel[mode]}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          {aggregationModeHelp[value.useCanonicalFinancialValues ? "SharedOutcome" : value.aggregationMode]}
        </span>
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={value.useCanonicalFinancialValues}
          onChange={(e) =>
            onChange({
              useCanonicalFinancialValues: e.target.checked,
              ...(e.target.checked ? { aggregationMode: "SharedOutcome" as const } : {})
            })
          }
        />
        Use canonical (single source of truth) financial month values
      </label>
      <p className="text-xs text-slate-500">
        When enabled, self-service scorecard month entry uses values published in KPI Administration for this line item, so
        all staff on the same KPI see identical numbers.
      </p>
      <button
        type="submit"
        disabled={saving || fys.length === 0 || disabled}
        className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {saving ? "Saving..." : submitLabel}
      </button>
    </form>
  );
}
