"use client";

import { FormEvent, Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Loader2, Plus, X } from "lucide-react";
import { apiJson, apiUrl, authJsonHeaders } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import { CanonicalFinancialMonthsEditor } from "@/components/CanonicalFinancialMonthsEditor";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { CascadeLineIndicators } from "@/components/CascadeIndicators";
import { ScorecardWorkspaceNav } from "@/components/ScorecardWorkspaceNav";
import { EvidenceModal } from "@/components/EvidenceModal";
import { useIsReadOnlySession } from "@/lib/session";
import {
  aggregationModeHelp,
  aggregationModeLabel,
  KPI_AGGREGATION_MODES,
  type KpiAggregationMode
} from "@/lib/kpiAggregationMode";

async function apiDelete(path: string): Promise<void> {
  const res = await fetch(apiUrl(path), { method: "DELETE", headers: authJsonHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
}

type FiscalYear = { id: string; year: number; isActive?: boolean };
type Goal = { id: string; title?: string; fiscalYearId: string };
type StrategicObjective = { id: string; title: string; goalId: string };
type StrategicOutcomeRef = { id: string; title: string; strategicObjectiveId: string };
type KeyStrategicActionRef = { id: string; title: string; strategicOutcomeId: string };
type Department = { id: string; name: string };
type TechnicalCommittee = {
  id: string;
  code: string;
  name: string;
  tcManagerUserId?: string | null;
  tcManager?: { id: string; name: string; email?: string } | null;
};
type UserOption = { id: string; name: string; email?: string; department?: { id: string; name: string } | null };
type Me = { id: string; role: string };
type InitiativeResponsibleUserJoin = { user: { id: string; name: string; email?: string } };
type Initiative = {
  id: string;
  title: string;
  details?: string | null;
  targetOutput?: number;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  technicalCommitteeId?: string | null;
  technicalCommittee?: {
    id: string;
    code: string;
    name: string;
    tcManagerUserId?: string | null;
    tcManager?: { id: string; name: string; email?: string } | null;
  } | null;
  responsibleUsers?: InitiativeResponsibleUserJoin[];
  sortOrder?: number;
};
type ResponsibleUserJoin = { user: { id: string; name: string; email?: string } };
type CorporateKpiRow = {
  id: string;
  no: number;
  srNo?: string | null;
  title?: string;
  goal?: string | null;
  strategicObjective: string;
  strategicOutcome?: string | null;
  keyStrategicAction?: string | null;
  specificObjective: string;
  perspective: "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
  weight: number;
  measure: "Number" | "Percentage" | "Currency";
  targetOutput: number;
  applicabilityScope?: "SelectedDepartments" | "AllDepartments" | "OrganizationWide";
  owningDepartment?: { id: string; name: string } | null;
  applicableDepartments?: { departmentId: string; department: { id: string; name: string } }[];
  responsibleUsers?: ResponsibleUserJoin[];
  initiatives?: Initiative[];
  fiscalYearId: string;
  useCanonicalFinancialValues?: boolean;
  aggregationMode?: KpiAggregationMode;
  isStandardsKpi?: boolean;
  standardsKpiKind?: "SectorDeliverables" | "PipelineStatus" | null;
  technicalCommitteeId?: string | null;
  technicalCommittee?: { id: string; code: string; name: string } | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type Measure = "Number" | "Percentage" | "Currency";

type KpiFormShape = {
  srNo: string;
  fiscalYearId: string;
  perspective: Perspective | "";
  strategicObjectiveId: string;
  specificObjective: string;
  weight: string;
  measure: Measure | "";
  departmentId: string;
  targetOutput: string;
  responsibleUserIds: string[];
  aggregationMode: KpiAggregationMode;
  useCanonicalFinancialValues: boolean;
  isStandardsKpi: boolean;
  standardsKpiKind: "" | "SectorDeliverables" | "PipelineStatus";
  technicalCommitteeId: string;
};

type NewKpiForm = KpiFormShape;

const defaultForm = (): NewKpiForm => ({
  srNo: "",
  fiscalYearId: "",
  perspective: "",
  strategicObjectiveId: "",
  specificObjective: "",
  weight: "",
  measure: "",
  departmentId: "",
  targetOutput: "",
  responsibleUserIds: [],
  aggregationMode: "IndependentWeighted",
  useCanonicalFinancialValues: false,
  isStandardsKpi: false,
  standardsKpiKind: "",
  technicalCommitteeId: ""
});

type InitiativeDraft = {
  id: string;
  title: string;
  details: string;
  targetOutput: string;
  technicalCommitteeId: string;
  responsibleUserIds: string[];
};

const emptyInitiativeForm = () => ({
  title: "",
  details: "",
  targetOutput: "",
  technicalCommitteeId: "",
  responsibleUserIds: [] as string[]
});

const perspectiveLabels: Record<Perspective, string> = {
  Financial: "Financial Perspective",
  Customer: "Customer Perspective",
  InternalProcess: "Internal Business Processes",
  LearningAndGrowth: "Learning and Growth"
};

const perspectiveShortLabels: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const perspectiveTargetWeights: Record<Perspective, number> = {
  Financial: 15,
  Customer: 20,
  InternalProcess: 55,
  LearningAndGrowth: 10
};

const perspectiveAccent: Record<Perspective, string> = {
  Financial: "border-l-emerald-500",
  Customer: "border-l-sky-500",
  InternalProcess: "border-l-violet-500",
  LearningAndGrowth: "border-l-amber-500"
};

function isLineInitiativeTitle(row: CorporateKpiRow, initiativeTitle: string) {
  return initiativeTitle === row.specificObjective || initiativeTitle === row.title;
}

/**
 * Standalone KPI lines get one auto-created placeholder initiative (same title as the KPI)
 * on the backend so cascades and evidence work. It is hidden in the UI: such KPIs are
 * presented as standalone, without child initiatives.
 */
function lineInitiativeFor(row: CorporateKpiRow): Initiative | null {
  const list = row.initiatives ?? [];
  return list.find((initiative) => isLineInitiativeTitle(row, initiative.title)) ?? null;
}

function realInitiativesFor(row: CorporateKpiRow): Initiative[] {
  const list = row.initiatives ?? [];
  const real = list.filter((initiative) => !isLineInitiativeTitle(row, initiative.title));
  return real.length > 0 ? real : [];
}

type InitiativeEditDraft = {
  title: string;
  details: string;
  targetOutput: string;
  technicalCommitteeId: string;
  responsibleUserIds: string[];
};

function initiativeEditsFromRow(row: CorporateKpiRow): Record<string, InitiativeEditDraft> {
  return realInitiativesFor(row).reduce<Record<string, InitiativeEditDraft>>((acc, initiative) => {
    acc[initiative.id] = {
      title: initiative.title,
      details: initiative.details ?? "",
      targetOutput: String(initiative.targetOutput ?? 0),
      technicalCommitteeId: initiative.technicalCommitteeId ?? initiative.technicalCommittee?.id ?? "",
      responsibleUserIds: (initiative.responsibleUsers ?? []).map((join) => join.user.id)
    };
    return acc;
  }, {});
}

function mergeInitiativeEditDraft(
  item: Initiative,
  prev: InitiativeEditDraft | undefined,
  patch: Partial<InitiativeEditDraft>
): InitiativeEditDraft {
  return {
    title: patch.title ?? prev?.title ?? item.title,
    details: patch.details ?? prev?.details ?? item.details ?? "",
    targetOutput: patch.targetOutput ?? prev?.targetOutput ?? String(item.targetOutput ?? 0),
    technicalCommitteeId:
      patch.technicalCommitteeId ??
      prev?.technicalCommitteeId ??
      item.technicalCommitteeId ??
      item.technicalCommittee?.id ??
      "",
    responsibleUserIds:
      patch.responsibleUserIds ??
      prev?.responsibleUserIds ??
      (item.responsibleUsers ?? []).map((join) => join.user.id)
  };
}

function initiativeDraftFromForm(
  form: {
    title: string;
    details?: string;
    targetOutput: string;
    technicalCommitteeId?: string;
    responsibleUserIds?: string[];
  },
  id?: string
): InitiativeDraft | null {
  const title = form.title.trim();
  if (!title) return null;
  return {
    id: id ?? `initiative-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    details: form.details?.trim() ?? "",
    targetOutput: form.targetOutput.trim() || "0",
    technicalCommitteeId: form.technicalCommitteeId?.trim() ?? "",
    responsibleUserIds: form.responsibleUserIds ?? []
  };
}

function tcInitiativeTitle(tc: TechnicalCommittee) {
  return `${tc.code} — ${tc.name}`;
}

function tcManagerUserId(tc: TechnicalCommittee | null | undefined): string | null {
  return tc?.tcManagerUserId ?? tc?.tcManager?.id ?? null;
}

function mergeTcManagerOwners(tcId: string, committees: TechnicalCommittee[], currentIds: string[]): string[] {
  const tc = committees.find((row) => row.id === tcId);
  const managerId = tcManagerUserId(tc);
  if (!managerId) return currentIds;
  return [...new Set([managerId, ...currentIds])];
}

function tcManagerSetupLabel(tc: TechnicalCommittee | null | undefined): string | null {
  if (!tc) return null;
  if (tc.tcManager?.name) {
    return tc.tcManager.email ? `${tc.tcManager.name} (${tc.tcManager.email})` : tc.tcManager.name;
  }
  return tcManagerUserId(tc) ? "Assigned in Setup" : null;
}

function resolvedAggregationMode(input: {
  useCanonicalFinancialValues: boolean;
  isStandardsKpi: boolean;
  aggregationMode: KpiAggregationMode;
  hasInitiatives: boolean;
}): KpiAggregationMode {
  if (input.isStandardsKpi) return "SharedOutcome";
  if (input.useCanonicalFinancialValues) {
    return input.hasInitiatives ? "DecomposedSum" : "SharedOutcome";
  }
  return input.aggregationMode;
}

function preventImplicitSubmit(e: React.KeyboardEvent<HTMLFormElement>) {
  if (e.key !== "Enter") return;
  const target = e.target as HTMLElement;
  if (target.tagName === "TEXTAREA") return;
  if (target.tagName === "BUTTON" && (target as HTMLButtonElement).type === "submit") return;
  if (target.tagName === "INPUT" || target.tagName === "SELECT") {
    e.preventDefault();
  }
}

function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1 block text-slate-700">
      {children}
      {required ? <span className="text-rose-600" aria-hidden="true"> *</span> : null}
    </span>
  );
}

const formFieldClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

function FormSection({
  step,
  title,
  description,
  children
}: {
  step: number;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-start gap-3 border-b border-slate-100 pb-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
          {step}
        </span>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          {description ? <p className="mt-0.5 text-xs text-slate-600">{description}</p> : null}
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function ResponsibleUsersEditor({
  ids,
  users,
  onChange,
  onOpenPicker,
  emptyLabel = "No owners assigned yet.",
  addLabel = "Add owner"
}: {
  ids: string[];
  users: UserOption[];
  onChange: (ids: string[]) => void;
  onOpenPicker?: () => void;
  emptyLabel?: string;
  addLabel?: string;
}) {
  const availableToAdd = users.filter((user) => !ids.includes(user.id));

  const removeUser = (userId: string) => {
    onChange(ids.filter((id) => id !== userId));
  };

  const addUser = (userId: string) => {
    if (!userId || ids.includes(userId)) return;
    onChange([...ids, userId]);
  };

  if (users.length === 0) {
    return <p className="text-xs text-slate-500">No users available.</p>;
  }

  return (
    <div className="space-y-3">
      {ids.length === 0 ? (
        <p className="text-xs text-slate-500">{emptyLabel}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {ids.map((id) => {
            const user = users.find((row) => row.id === id);
            if (!user) return null;
            return (
              <li
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pl-2.5 pr-1 text-sm text-slate-800"
              >
                <span className="truncate">
                  {user.name}
                  {user.department ? (
                    <span className="text-slate-500"> · {user.department.name}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                  onClick={() => removeUser(id)}
                  aria-label={`Remove ${user.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {availableToAdd.length > 0 ? (
          <label className="text-sm">
            <span className="sr-only">{addLabel}</span>
            <select
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800"
              value=""
              onChange={(e) => addUser(e.target.value)}
            >
              <option value="">{addLabel}…</option>
              {availableToAdd.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.department ? ` · ${user.department.name}` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : ids.length > 0 ? (
          <span className="text-xs text-slate-500">All available users are assigned.</span>
        ) : null}
        {onOpenPicker ? (
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50"
            onClick={onOpenPicker}
          >
            Add or manage users
          </button>
        ) : null}
      </div>
    </div>
  );
}

type CrudStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

export function CorporateCardKpisClient() {
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [objectives, setObjectives] = useState<StrategicObjective[]>([]);
  const [strategicOutcomes, setStrategicOutcomes] = useState<StrategicOutcomeRef[]>([]);
  const [keyStrategicActions, setKeyStrategicActions] = useState<KeyStrategicActionRef[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [technicalCommittees, setTechnicalCommittees] = useState<TechnicalCommittee[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [rows, setRows] = useState<CorporateKpiRow[]>([]);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<NewKpiForm>(() => defaultForm());
  const [initiativeForm, setInitiativeForm] = useState(emptyInitiativeForm);
  const [initiativeDrafts, setInitiativeDrafts] = useState<InitiativeDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<KpiFormShape>(() => defaultForm());
  const [editInitiatives, setEditInitiatives] = useState<Initiative[]>([]);
  const [editNewInitiative, setEditNewInitiative] = useState(emptyInitiativeForm);
  const [initiativeEdits, setInitiativeEdits] = useState<Record<string, InitiativeEditDraft>>({});
  const [savingInitiativeId, setSavingInitiativeId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingRow, setDeletingRow] = useState<CorporateKpiRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [objectiveDetailsRow, setObjectiveDetailsRow] = useState<CorporateKpiRow | null>(null);
  const [responsibilityDetailsRow, setResponsibilityDetailsRow] = useState<CorporateKpiRow | null>(null);
  const readOnlySession = useIsReadOnlySession();
  const [canManageKpis, setCanManageKpis] = useState(false);
  const [viewFiscalYearId, setViewFiscalYearId] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [evidenceModal, setEvidenceModal] = useState<{
    corporateKpiId: string;
    initiativeId: string | null;
    fiscalYearId: string;
    kpiTitle: string;
  } | null>(null);
  const [userPicker, setUserPicker] = useState<{
    title: string;
    draftIds: string[];
    onSave: (ids: string[]) => void;
  } | null>(null);
  const [userPickerSearch, setUserPickerSearch] = useState("");
  const [crudStatus, setCrudStatus] = useState<CrudStatus>({ kind: "idle" });
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStatus = useCallback((next: CrudStatus, autoDismissMs = 4000) => {
    if (statusTimeoutRef.current) {
      clearTimeout(statusTimeoutRef.current);
      statusTimeoutRef.current = null;
    }
    setCrudStatus(next);
    if (next.kind === "success" || next.kind === "error") {
      statusTimeoutRef.current = setTimeout(() => {
        setCrudStatus({ kind: "idle" });
        statusTimeoutRef.current = null;
      }, autoDismissMs);
    }
  }, []);

  useEffect(
    () => () => {
      if (statusTimeoutRef.current) clearTimeout(statusTimeoutRef.current);
    },
    []
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(me.role, "Manager");
      const [fy, g, so, outcomes, actions, d, tcs, us, kpis] = await Promise.all([
        apiJson<FiscalYear[]>("/api/ref/fiscal-years"),
        apiJson<Goal[]>("/api/ref/goals"),
        apiJson<StrategicObjective[]>("/api/ref/strategic-objectives"),
        apiJson<StrategicOutcomeRef[]>("/api/ref/strategic-outcomes"),
        apiJson<KeyStrategicActionRef[]>("/api/ref/key-strategic-actions"),
        apiJson<Department[]>("/api/ref/departments"),
        apiJson<TechnicalCommittee[]>("/api/ref/technical-committees").catch(() => [] as TechnicalCommittee[]),
        elevated ? apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[]) : Promise.resolve([] as UserOption[]),
        apiJson<CorporateKpiRow[]>("/api/kpis/corporate")
      ]);
      setFiscalYears(fy);
      setGoals(g);
      setObjectives(so);
      setStrategicOutcomes(outcomes);
      setKeyStrategicActions(actions);
      setDepartments(d);
      setTechnicalCommittees(tcs);
      setUsers(us);
      setRows(kpis);
      setCanManageKpis(elevated && !readOnlySession);
      setCurrentUserId(me.id);
      const activeFy = fy.find((f) => f.isActive) ?? fy[0];
      const defaultFyId = activeFy?.id || "";
      setViewFiscalYearId((prev) => (prev && fy.some((f) => f.id === prev) ? prev : defaultFyId));
      setForm((prev) => ({
        ...prev,
        fiscalYearId: prev.fiscalYearId || defaultFyId
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [readOnlySession]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAll();
    });
  }, [loadAll]);

  const objectiveYearMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const objective of objectives) {
      const goal = goals.find((g) => g.id === objective.goalId);
      if (goal?.fiscalYearId) {
        m.set(objective.id, goal.fiscalYearId);
      }
    }
    return m;
  }, [goals, objectives]);

  const objectivesInSelectedYear = useMemo(() => {
    if (!form.fiscalYearId) return [] as StrategicObjective[];
    return objectives.filter((o) => objectiveYearMap.get(o.id) === form.fiscalYearId);
  }, [objectives, objectiveYearMap, form.fiscalYearId]);

  const filteredRows = useMemo(() => {
    if (!viewFiscalYearId) return rows;
    return rows.filter((r) => r.fiscalYearId === viewFiscalYearId);
  }, [rows, viewFiscalYearId]);
  const filteredRowsByPerspective = useMemo(() => {
    const grouped = new Map<Perspective, CorporateKpiRow[]>();
    for (const perspective of Object.keys(perspectiveLabels) as Perspective[]) {
      grouped.set(perspective, []);
    }
    for (const row of filteredRows) {
      grouped.set(row.perspective, [...(grouped.get(row.perspective) ?? []), row]);
    }
    return grouped;
  }, [filteredRows]);

  const workspaceTotals = useMemo(() => {
    const totalWeight = filteredRows.reduce((sum, row) => sum + row.weight, 0);
    const initiatives = filteredRows.reduce((sum, row) => sum + realInitiativesFor(row).length, 0);
    return { lines: filteredRows.length, totalWeight, initiatives };
  }, [filteredRows]);

  const perspectiveWeightSummary = useMemo(() => {
    return (Object.keys(perspectiveLabels) as Perspective[]).map((perspective) => {
      const rowsForPerspective = filteredRowsByPerspective.get(perspective) ?? [];
      const actual = rowsForPerspective.reduce((sum, row) => sum + row.weight, 0);
      return {
        perspective,
        target: perspectiveTargetWeights[perspective],
        actual,
        lines: rowsForPerspective.length
      };
    });
  }, [filteredRowsByPerspective]);

  const selectedObjective = useMemo(
    () => objectives.find((o) => o.id === form.strategicObjectiveId) ?? null,
    [objectives, form.strategicObjectiveId]
  );
  const objectiveDetails = useMemo(() => {
    if (!objectiveDetailsRow) return null;
    const objective = objectives.find(
      (o) => o.title.trim().toLowerCase() === objectiveDetailsRow.strategicObjective.trim().toLowerCase()
    );
    const relatedOutcomes = objective ? strategicOutcomes.filter((o) => o.strategicObjectiveId === objective.id) : [];
    const selectedOutcome =
      relatedOutcomes.find(
        (o) => o.title.trim().toLowerCase() === (objectiveDetailsRow.strategicOutcome ?? "").trim().toLowerCase()
      ) ?? relatedOutcomes[0];
    const relatedActions = selectedOutcome
      ? keyStrategicActions.filter((a) => a.strategicOutcomeId === selectedOutcome.id)
      : [];
    const selectedAction =
      relatedActions.find(
        (a) => a.title.trim().toLowerCase() === (objectiveDetailsRow.keyStrategicAction ?? "").trim().toLowerCase()
      ) ?? relatedActions[0];

    return {
      goal:
        objectiveDetailsRow.goal ||
        (objective ? goals.find((g) => g.id === objective.goalId)?.title : undefined) ||
        "Not specified",
      strategicObjective: objectiveDetailsRow.strategicObjective || objective?.title || "Not specified",
      strategicOutcome: objectiveDetailsRow.strategicOutcome || selectedOutcome?.title || "Not specified",
      keyStrategicAction: objectiveDetailsRow.keyStrategicAction || selectedAction?.title || "Not specified",
      kpi: objectiveDetailsRow.specificObjective || "Not specified"
    };
  }, [objectiveDetailsRow, goals, objectives, strategicOutcomes, keyStrategicActions]);
  const responsibilityDetails = useMemo(() => {
    if (!responsibilityDetailsRow) return [];
    const uniqueById = new Map<string, { id: string; name: string; email?: string }>();
    const joins = [
      ...(responsibilityDetailsRow.initiatives ?? []).flatMap((initiative) => initiative.responsibleUsers ?? []),
      ...(responsibilityDetailsRow.responsibleUsers ?? [])
    ];
    for (const join of joins) {
      uniqueById.set(join.user.id, join.user);
    }
    return [...uniqueById.values()];
  }, [responsibilityDetailsRow]);

  const createInitiativesToSave = initiativeDrafts;

  const initiativesTargetOutputSum = useMemo(
    () => createInitiativesToSave.reduce((sum, item) => sum + Number(item.targetOutput || 0), 0),
    [createInitiativesToSave]
  );

  const hasCreateInitiatives = createInitiativesToSave.length > 0;
  const displayedCreateTargetOutput = hasCreateInitiatives
    ? String(initiativesTargetOutputSum)
    : form.targetOutput;

  const addInitiativeDraft = () => {
    const draft = initiativeDraftFromForm(initiativeForm);
    if (!draft) return;
    if (form.isStandardsKpi && !draft.technicalCommitteeId) {
      const message = "Select a technical committee for each initiative.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setInitiativeDrafts((prev) => {
      const next = [...prev, draft];
      const sum = next.reduce((acc, item) => acc + Number(item.targetOutput || 0), 0);
      setForm((formPrev) => ({ ...formPrev, targetOutput: String(sum) }));
      return next;
    });
    setInitiativeForm(emptyInitiativeForm());
  };

  const addAllTechnicalCommitteeInitiatives = () => {
    const usedTcIds = new Set(initiativeDrafts.map((row) => row.technicalCommitteeId).filter(Boolean));
    const remaining = technicalCommittees.filter((tc) => !usedTcIds.has(tc.id));
    if (remaining.length === 0) {
      const message = "All technical committees are already added as initiatives.";
      setStatus({ kind: "error", message });
      return;
    }
    const next = [
      ...initiativeDrafts,
      ...remaining.map((tc) => {
        const managerId = tcManagerUserId(tc);
        return {
          id: `initiative-${tc.id}-${Date.now()}`,
          title: tcInitiativeTitle(tc),
          details: "",
          targetOutput: "0",
          technicalCommitteeId: tc.id,
          responsibleUserIds: managerId ? [managerId] : ([] as string[])
        };
      })
    ];
    const sum = next.reduce((acc, item) => acc + Number(item.targetOutput || 0), 0);
    setInitiativeDrafts(next);
    setForm((prev) => ({ ...prev, targetOutput: String(sum) }));
    setStatus({
      kind: "success",
      message: `Added ${remaining.length} technical committee initiative${remaining.length === 1 ? "" : "s"}.`
    });
  };

  const removeInitiativeDraft = (idx: number) => {
    setInitiativeDrafts((prev) => {
      const next = prev.filter((_row, i) => i !== idx);
      const sum = next.reduce((acc, item) => acc + Number(item.targetOutput || 0), 0);
      setForm((formPrev) => ({ ...formPrev, targetOutput: next.length > 0 ? String(sum) : "" }));
      return next;
    });
  };

  const openUserPicker = (title: string, selectedIds: string[], onSave: (ids: string[]) => void) => {
    setUserPickerSearch("");
    setUserPicker({ title, draftIds: [...selectedIds], onSave });
  };

  const closeUserPicker = () => {
    setUserPicker(null);
    setUserPickerSearch("");
  };

  const toggleUserPickerDraft = (id: string) => {
    setUserPicker((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.draftIds);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...prev, draftIds: [...set] };
    });
  };

  const filteredUserPickerOptions = useMemo(() => {
    const query = userPickerSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) => {
      const haystack = [user.name, user.email ?? "", user.department?.name ?? ""].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [users, userPickerSearch]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canManageKpis) return;
    if (!form.perspective) {
      const message = "Select a quadrant.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!form.measure) {
      const message = "Select a measure.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!selectedObjective) {
      const message = "Select a strategic objective.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!form.departmentId) {
      const message = "Select a department for this KPI line.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && !form.standardsKpiKind) {
      const message = "Select a standards kind for this KPI line.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && !hasCreateInitiatives) {
      const message =
        'Standards development KPIs use initiatives — add one initiative per technical committee (e.g. "Add all committees").';
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && createInitiativesToSave.some((row) => !row.technicalCommitteeId)) {
      const message = "Each initiative on a standards KPI must be linked to a technical committee.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (initiativeDraftFromForm(initiativeForm)) {
      const message = 'Click "Add initiative" to include the initiative draft, or clear the initiative fields before creating the KPI line.';
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setSaving(true);
    setError(null);
    setStatus({ kind: "loading", message: "Creating KPI line…" });
    try {
      const created = await apiJson<{ id: string }>("/api/kpis/corporate", {
        method: "POST",
        body: JSON.stringify({
          title: form.specificObjective.trim(),
          srNo: form.srNo.trim() || undefined,
          strategicObjective: selectedObjective.title,
          specificObjective: form.specificObjective.trim(),
          perspective: form.perspective,
          measure: form.measure,
          targetOutput: hasCreateInitiatives ? initiativesTargetOutputSum : Number(form.targetOutput || 0),
          weight: Number(form.weight || 0),
          fiscalYearId: form.fiscalYearId,
          owningDepartmentId: form.departmentId,
          applicabilityScope: "SelectedDepartments",
          applicableDepartmentIds: [form.departmentId],
          responsibleUserIds: form.responsibleUserIds,
          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
          aggregationMode: resolvedAggregationMode({
            useCanonicalFinancialValues: form.useCanonicalFinancialValues,
            isStandardsKpi: form.isStandardsKpi,
            aggregationMode: form.aggregationMode,
            hasInitiatives: hasCreateInitiatives
          }),
          isStandardsKpi: form.isStandardsKpi,
          standardsKpiKind: form.isStandardsKpi && form.standardsKpiKind ? form.standardsKpiKind : undefined,
          technicalCommitteeId: null,
          autoExpandDepartments: !hasCreateInitiatives
        })
      });

      if (hasCreateInitiatives) {
        for (const [idx, initiative] of createInitiativesToSave.entries()) {
          await apiJson(`/api/kpis/corporate/${created.id}/initiatives`, {
            method: "POST",
            body: JSON.stringify({
              title: initiative.title,
              details: initiative.details || undefined,
              targetOutput: Number(initiative.targetOutput || 0),
              departmentId: form.departmentId || null,
              technicalCommitteeId: initiative.technicalCommitteeId || null,
              sortOrder: idx + 1,
              responsibleUserIds: initiative.responsibleUserIds
            })
          });
        }
      }

      setForm((prev) => ({
        ...defaultForm(),
        fiscalYearId: prev.fiscalYearId,
        departmentId: prev.departmentId
      }));
      setInitiativeDrafts([]);
      setInitiativeForm(emptyInitiativeForm());
      await loadAll();
      const initiativeCount = createInitiativesToSave.length;
      setStatus({
        kind: "success",
        message:
          initiativeCount > 0
            ? `KPI line created with ${initiativeCount} initiative${initiativeCount === 1 ? "" : "s"}.`
            : "KPI line created."
      });
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      setStatus({ kind: "error", message });
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (row: CorporateKpiRow) => {
    if (!canManageKpis) return;
    const objective = objectives.find(
      (o) => o.title === row.strategicObjective && objectiveYearMap.get(o.id) === row.fiscalYearId
    );
    const realInitiatives = realInitiativesFor(row);
    const parentUserIds = (row.responsibleUsers ?? []).map((r) => r.user.id);
    setEditForm({
      srNo: row.srNo ?? "",
      fiscalYearId: row.fiscalYearId,
      perspective: row.perspective,
      strategicObjectiveId: objective?.id ?? "",
      specificObjective: row.specificObjective,
      weight: String(row.weight ?? ""),
      measure: row.measure,
      targetOutput: String(row.targetOutput ?? ""),
      departmentId: row.owningDepartment?.id ?? row.applicableDepartments?.[0]?.departmentId ?? "",
      responsibleUserIds: parentUserIds,
      aggregationMode: row.aggregationMode ?? "IndependentWeighted",
      useCanonicalFinancialValues: row.useCanonicalFinancialValues ?? false,
      isStandardsKpi: row.isStandardsKpi ?? false,
      standardsKpiKind: row.standardsKpiKind ?? "",
      technicalCommitteeId: row.technicalCommitteeId ?? row.technicalCommittee?.id ?? ""
    });
    setEditInitiatives(realInitiatives);
    setEditNewInitiative(emptyInitiativeForm());
    setInitiativeEdits(initiativeEditsFromRow(row));
    setEditError(null);
    setEditingRowId(row.id);
  };

  const syncEditInitiativesFromRow = (row: CorporateKpiRow) => {
    setEditInitiatives(realInitiativesFor(row));
    setInitiativeEdits(initiativeEditsFromRow(row));
  };

  const patchInitiativeEdit = async (
    corporateKpiId: string,
    initiativeId: string,
    draft: InitiativeEditDraft,
    departmentId: string | null
  ) => {
    await apiJson(`/api/kpis/corporate/${corporateKpiId}/initiatives/${initiativeId}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: draft.title.trim(),
        details: draft.details.trim() || null,
        targetOutput: Number(draft.targetOutput || 0),
        departmentId,
        technicalCommitteeId: draft.technicalCommitteeId || null,
        responsibleUserIds: draft.responsibleUserIds
      })
    });
  };

  const saveAllInitiativeEdits = async (corporateKpiId: string, departmentId: string | null) => {
    for (const item of editInitiatives) {
      const draft = initiativeEdits[item.id];
      if (!draft) continue;
      await patchInitiativeEdit(corporateKpiId, item.id, draft, departmentId);
    }
  };

  const closeEditModal = () => {
    setEditingRowId(null);
    setEditError(null);
  };

  const editObjectivesInSelectedYear = useMemo(() => {
    if (!editForm.fiscalYearId) return [] as StrategicObjective[];
    return objectives.filter((o) => objectiveYearMap.get(o.id) === editForm.fiscalYearId);
  }, [objectives, objectiveYearMap, editForm.fiscalYearId]);

  const hasEditInitiatives = editInitiatives.length > 0;

  const editInitiativesTargetSum = useMemo(() => {
    return editInitiatives.reduce((sum, item) => {
      const draft = initiativeEdits[item.id];
      return sum + Number(draft?.targetOutput ?? item.targetOutput ?? 0);
    }, 0);
  }, [editInitiatives, initiativeEdits]);

  const addInitiativeToExistingKpi = async () => {
    if (!editingRowId) return;
    const draft = initiativeDraftFromForm(editNewInitiative);
    if (!draft) return;
    if (editForm.isStandardsKpi && !draft.technicalCommitteeId) {
      const message = "Select a technical committee for this initiative.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    const title = draft.title;
    if (!editForm.departmentId) {
      const message = "Select a parent department first.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setEditError(null);
    setStatus({ kind: "loading", message: "Adding initiative…" });
    try {
      await apiJson(`/api/kpis/corporate/${editingRowId}/initiatives`, {
        method: "POST",
        body: JSON.stringify({
          title: draft.title,
          details: draft.details || undefined,
          targetOutput: Number(draft.targetOutput || 0),
          departmentId: editForm.departmentId || null,
          technicalCommitteeId: draft.technicalCommitteeId || null,
          sortOrder: editInitiatives.length + 1,
          responsibleUserIds: draft.responsibleUserIds
        })
      });
      const refreshed = await apiJson<CorporateKpiRow[]>("/api/kpis/corporate");
      setRows(refreshed);
      const fresh = refreshed.find((r) => r.id === editingRowId);
      if (fresh) syncEditInitiativesFromRow(fresh);
      setEditNewInitiative(emptyInitiativeForm());
      setStatus({ kind: "success", message: `Initiative "${title}" added.` });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    }
  };

  const saveExistingInitiative = async (initiativeId: string) => {
    if (!editingRowId) return;
    const draft = initiativeEdits[initiativeId];
    if (!draft) return;
    setSavingInitiativeId(initiativeId);
    setEditError(null);
    setStatus({ kind: "loading", message: "Saving initiative…" });
    try {
      await patchInitiativeEdit(editingRowId, initiativeId, draft, editForm.departmentId || null);
      const refreshed = await apiJson<CorporateKpiRow[]>("/api/kpis/corporate");
      setRows(refreshed);
      const fresh = refreshed.find((row) => row.id === editingRowId);
      if (fresh) syncEditInitiativesFromRow(fresh);
      setStatus({ kind: "success", message: "Initiative updated." });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    } finally {
      setSavingInitiativeId(null);
    }
  };

  const removeInitiativeFromExistingKpi = async (initiativeId: string) => {
    if (!editingRowId) return;
    const removedTitle = editInitiatives.find((i) => i.id === initiativeId)?.title ?? "Initiative";
    setEditError(null);
    setStatus({ kind: "loading", message: "Removing initiative…" });
    try {
      await apiDelete(`/api/kpis/corporate/${editingRowId}/initiatives/${initiativeId}`);
      setEditInitiatives((prev) => prev.filter((i) => i.id !== initiativeId));
      setInitiativeEdits((prev) => {
        const next = { ...prev };
        delete next[initiativeId];
        return next;
      });
      const refreshed = await apiJson<CorporateKpiRow[]>("/api/kpis/corporate");
      setRows(refreshed);
      setStatus({ kind: "success", message: `"${removedTitle}" removed.` });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    }
  };

  const submitEditKpi = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingRowId) return;
    const objective = objectives.find((o) => o.id === editForm.strategicObjectiveId);
    if (!objective) {
      const message = "Select a strategic objective.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (initiativeDraftFromForm(editNewInitiative)) {
      const message = 'Click "Add initiative" to save the new initiative draft, or clear those fields before saving the KPI line.';
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setEditSaving(true);
    setEditError(null);
    setStatus({ kind: "loading", message: "Saving KPI line…" });
    try {
      if (hasEditInitiatives) {
        await saveAllInitiativeEdits(editingRowId, editForm.departmentId || null);
      }
      await apiJson(`/api/kpis/corporate/${editingRowId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editForm.specificObjective.trim(),
          srNo: editForm.srNo.trim() || undefined,
          strategicObjective: objective.title,
          specificObjective: editForm.specificObjective.trim(),
          perspective: editForm.perspective,
          measure: editForm.measure,
          targetOutput: hasEditInitiatives ? editInitiativesTargetSum : Number(editForm.targetOutput || 0),
          weight: Number(editForm.weight || 0),
          fiscalYearId: editForm.fiscalYearId,
          owningDepartmentId: editForm.departmentId || null,
          responsibleUserIds: editForm.responsibleUserIds,
          useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
          aggregationMode: resolvedAggregationMode({
            useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
            isStandardsKpi: editForm.isStandardsKpi,
            aggregationMode: editForm.aggregationMode,
            hasInitiatives: hasEditInitiatives
          }),
          isStandardsKpi: editForm.isStandardsKpi,
          standardsKpiKind:
            editForm.isStandardsKpi && editForm.standardsKpiKind ? editForm.standardsKpiKind : null,
          technicalCommitteeId: null
        })
      });
      closeEditModal();
      await loadAll();
      setStatus({
        kind: "success",
        message: "KPI line updated."
      });
    } catch (err) {
      const message = (err as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    } finally {
      setEditSaving(false);
    }
  };

  const openDeleteModal = (row: CorporateKpiRow) => {
    if (!canManageKpis) return;
    setDeletingRow(row);
  };

  const closeDeleteModal = () => {
    setDeletingRow(null);
  };

  const confirmDeleteKpi = async () => {
    if (!deletingRow) return;
    if (!canManageKpis) return;
    setDeleting(true);
    setError(null);
    setStatus({ kind: "loading", message: "Deleting KPI line…" });
    try {
      await apiDelete(`/api/kpis/corporate/${deletingRow.id}`);
      const deletedTitle = deletingRow.specificObjective;
      setDeletingRow(null);
      await loadAll();
      setStatus({ kind: "success", message: `KPI line "${deletedTitle}" deleted.` });
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      setStatus({ kind: "error", message });
    } finally {
      setDeleting(false);
    }
  };

  const statusVisible = crudStatus.kind !== "idle";

  if (loading) {
    return <p className="text-sm text-slate-600">Loading corporate KPI workspace...</p>;
  }

  return (
    <div className="space-y-5">
      {statusVisible ? (
        <div className="fixed right-4 top-4 z-50 max-w-sm" role="status" aria-live="polite">
          <div
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg transition ${
              crudStatus.kind === "loading"
                ? "border-blue-200 bg-blue-50"
                : crudStatus.kind === "success"
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-rose-200 bg-rose-50"
            }`}
          >
            <div className="mt-0.5">
              {crudStatus.kind === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : crudStatus.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p
                className={`font-medium ${
                  crudStatus.kind === "loading"
                    ? "text-blue-900"
                    : crudStatus.kind === "success"
                      ? "text-emerald-900"
                      : "text-rose-900"
                }`}
              >
                {crudStatus.kind === "loading" ? "Working…" : crudStatus.kind === "success" ? "Success" : "Error"}
              </p>
              <p
                className={`mt-0.5 break-words ${
                  crudStatus.kind === "loading"
                    ? "text-blue-700"
                    : crudStatus.kind === "success"
                      ? "text-emerald-700"
                      : "text-rose-700"
                }`}
              >
                {crudStatus.message}
              </p>
            </div>
            {crudStatus.kind !== "loading" ? (
              <button
                type="button"
                onClick={() => setStatus({ kind: "idle" })}
                aria-label="Dismiss notification"
                className="rounded text-slate-500 transition hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Balanced scorecard</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Corporate Card — Plan</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Set corporate KPI lines, weights, and initiatives. Targets cascade to department and individual cards.
            </p>
          </div>
          <label className="shrink-0 text-sm lg:pt-6">
            <span className="mb-1 block font-medium text-slate-700">Fiscal year</span>
            <select
              className="w-full min-w-[10rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
              value={viewFiscalYearId}
              onChange={(e) => setViewFiscalYearId(e.target.value)}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ScorecardWorkspaceNav level="corporate" mode="plan" className="mt-5" />
        <CascadeHelpCallout variant="plan" />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Workspace summary</h2>
        <p className="mt-1 text-sm text-slate-600">Totals for the selected fiscal year.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">KPI lines</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.lines}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total weight</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.totalWeight}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Initiatives</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.initiatives}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {perspectiveWeightSummary.map((item) => (
            <div
              key={item.perspective}
              className={`rounded-lg border border-slate-200 border-l-4 bg-white px-3 py-2.5 ${perspectiveAccent[item.perspective]}`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {perspectiveShortLabels[item.perspective]}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                {item.lines} line{item.lines === 1 ? "" : "s"} · weight {item.actual}
              </p>
              <p className="text-xs text-slate-500">Target distribution: {item.target}%</p>
            </div>
          ))}
        </div>
      </section>

      {canManageKpis ? (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 text-left hover:bg-slate-100/80"
            onClick={() => setCreateFormOpen((open) => !open)}
            aria-expanded={createFormOpen}
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Create KPI line</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Work through each step — placement, strategy, targets, cascade, then people and initiatives.
              </p>
            </div>
            {createFormOpen ? (
              <ChevronDown className="h-5 w-5 shrink-0 text-slate-500" />
            ) : (
              <Plus className="h-5 w-5 shrink-0 text-slate-500" />
            )}
          </button>

          {createFormOpen ? (
            <div className="px-5 py-5">
              {error ? <p className="mb-4 text-sm text-rose-700">{error}</p> : null}
              <form onSubmit={onSubmit} onKeyDown={preventImplicitSubmit} className="space-y-4">
                <FormSection
                  step={1}
                  title="Placement"
                  description="Where this KPI sits on the corporate scorecard."
                >
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-sm">
                      <FieldLabel required>Fiscal year</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.fiscalYearId}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, fiscalYearId: e.target.value, strategicObjectiveId: "" }))
                        }
                        required
                      >
                        <option value="">Select fiscal year</option>
                        {fiscalYears.map((fy) => (
                          <option key={fy.id} value={fy.id}>
                            FY {fy.year}
                            {fy.isActive ? " (active)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Quadrant</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.perspective}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, perspective: e.target.value as NewKpiForm["perspective"] }))
                        }
                        required
                      >
                        <option value="">Select quadrant</option>
                        {Object.entries(perspectiveLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel>SR No.</FieldLabel>
                      <input
                        className={formFieldClass}
                        value={form.srNo}
                        onChange={(e) => setForm((prev) => ({ ...prev, srNo: e.target.value }))}
                        placeholder="e.g. 1.1"
                      />
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Owning department</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.departmentId}
                        onChange={(e) => setForm((prev) => ({ ...prev, departmentId: e.target.value }))}
                        required
                      >
                        <option value="">Select department</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </FormSection>

                <FormSection
                  step={2}
                  title="Strategy linkage"
                  description="Connect the KPI to the strategic plan hierarchy."
                >
                  <label className="block text-sm">
                    <FieldLabel required>Strategic objective</FieldLabel>
                    <select
                      className={formFieldClass}
                      value={form.strategicObjectiveId}
                      onChange={(e) => setForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))}
                      required
                    >
                      <option value="">Select strategic objective</option>
                      {objectivesInSelectedYear.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    <FieldLabel required>Performance indicator</FieldLabel>
                    <textarea
                      className={`${formFieldClass} min-h-20`}
                      value={form.specificObjective}
                      onChange={(e) => setForm((prev) => ({ ...prev, specificObjective: e.target.value }))}
                      placeholder="Specific objective / performance indicator text"
                      required
                    />
                  </label>
                </FormSection>

                <FormSection
                  step={3}
                  title="Targets & measurement"
                  description="How the KPI is measured and weighted. Target output auto-sums when initiatives are added."
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-sm">
                      <FieldLabel required>Measure</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.measure}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, measure: e.target.value as NewKpiForm["measure"] }))
                        }
                        required
                      >
                        <option value="">Select measure</option>
                        <option value="Number">Number</option>
                        <option value="Percentage">Percentage</option>
                        <option value="Currency">Currency</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Weight</FieldLabel>
                      <input
                        className={formFieldClass}
                        type="number"
                        min={0}
                        step="any"
                        value={form.weight}
                        onChange={(e) => setForm((prev) => ({ ...prev, weight: e.target.value }))}
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <FieldLabel required={!hasCreateInitiatives}>Target output</FieldLabel>
                      <input
                        className={`${formFieldClass} disabled:bg-slate-100`}
                        type="number"
                        min={0}
                        step="any"
                        value={displayedCreateTargetOutput}
                        onChange={(e) => setForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                        disabled={hasCreateInitiatives}
                        required={!hasCreateInitiatives}
                      />
                      {hasCreateInitiatives ? (
                        <span className="mt-1 block text-[11px] text-slate-500">Summed from initiatives below.</span>
                      ) : null}
                    </label>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    Parent target:{" "}
                    <strong className="tabular-nums">
                      {hasCreateInitiatives ? initiativesTargetOutputSum : Number(form.targetOutput || 0)}
                    </strong>{" "}
                    {form.measure || "units"}
                    {hasCreateInitiatives ? (
                      <span className="mt-1 block text-xs text-slate-500">
                        Auto-calculated from initiative targets.
                      </span>
                    ) : (
                      <span className="mt-1 block text-xs text-slate-500">
                        Enter manually when there are no child initiatives.
                      </span>
                    )}
                  </div>
                </FormSection>

                <FormSection
                  step={4}
                  title="Cascade rules"
                  description="How performance rolls up from department and individual cards."
                >
                  <label className="block text-sm">
                    <FieldLabel>Aggregation mode</FieldLabel>
                    <select
                      className={formFieldClass}
                      value={resolvedAggregationMode({
                        useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                        isStandardsKpi: form.isStandardsKpi,
                        aggregationMode: form.aggregationMode,
                        hasInitiatives: hasCreateInitiatives
                      })}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          aggregationMode: e.target.value as KpiAggregationMode
                        }))
                      }
                      disabled={form.useCanonicalFinancialValues || form.isStandardsKpi}
                    >
                      {KPI_AGGREGATION_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {aggregationModeLabel[mode]}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      {aggregationModeHelp[
                        resolvedAggregationMode({
                          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                          isStandardsKpi: form.isStandardsKpi,
                          aggregationMode: form.aggregationMode,
                          hasInitiatives: hasCreateInitiatives
                        })
                      ]}
                    </p>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={form.useCanonicalFinancialValues}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          useCanonicalFinancialValues: e.target.checked
                        }))
                      }
                    />
                    Use canonical financial month values (finance SSOT)
                  </label>
                  {form.useCanonicalFinancialValues && !form.isStandardsKpi ? (
                    <p className="text-xs text-slate-600">
                      Add budget-line initiatives below (e.g. Salaries, Other expenditure, donor project lines).
                      Initiative targets sum to the parent; finance loads monthly actuals per line and the parent
                      total is the sum.
                    </p>
                  ) : null}
                  <div className="rounded-md border border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        checked={form.isStandardsKpi}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            isStandardsKpi: e.target.checked,
                            ...(e.target.checked ? { aggregationMode: "SharedOutcome" as const } : {})
                          }))
                        }
                      />
                      Standards development KPI (one parent, TCs as initiatives)
                    </label>
                    {form.isStandardsKpi ? (
                      <div className="space-y-2 border-t border-indigo-100 pt-3">
                        <label className="block text-sm">
                          <FieldLabel required>Standards kind</FieldLabel>
                          <select
                            className={formFieldClass}
                            value={form.standardsKpiKind}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                standardsKpiKind: e.target.value as NewKpiForm["standardsKpiKind"]
                              }))
                            }
                            required
                          >
                            <option value="">Select kind</option>
                            <option value="PipelineStatus">Pipeline status (stages 0–6)</option>
                            <option value="SectorDeliverables">Sector deliverables (published)</option>
                          </select>
                        </label>
                        <p className="text-xs text-slate-600">
                          Add one initiative per technical committee in step 6. The parent KPI rolls up all TC lines.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </FormSection>

                <FormSection
                  step={5}
                  title="Line responsibility"
                  description="Assign KPI line owners for standalone or parent KPIs. With initiatives, line owners stay on the parent; assign initiative owners in step 6."
                >
                  <ResponsibleUsersEditor
                    ids={form.responsibleUserIds}
                    users={users}
                    onChange={(ids) => setForm((prev) => ({ ...prev, responsibleUserIds: ids }))}
                    onOpenPicker={() =>
                      openUserPicker("KPI line owners", form.responsibleUserIds, (ids) =>
                        setForm((prev) => ({ ...prev, responsibleUserIds: ids }))
                      )
                    }
                    emptyLabel="No line owners yet — add one or more users."
                    addLabel="Add line owner"
                  />
                </FormSection>

                <FormSection
                  step={6}
                  title="Initiatives"
                  description={
                    form.isStandardsKpi
                      ? "One initiative per technical committee. The TC manager from Setup is pre-filled as owner and becomes the process owner on the Individual Card after cascade."
                      : form.useCanonicalFinancialValues
                        ? "Budget line items that partition the parent target (e.g. Salaries USD 357,280 + Other expenditure USD 426,358 = parent total). Finance loads canonical actuals per line."
                        : "Optional child lines that cascade to individuals. Each can have its own target and owners."
                  }
                >
                  <div className="grid gap-3 lg:grid-cols-2">
                    {form.isStandardsKpi ? (
                      <label className="text-sm">
                        <FieldLabel required>Technical committee</FieldLabel>
                        <select
                          className={formFieldClass}
                          value={initiativeForm.technicalCommitteeId}
                          onChange={(e) => {
                            const tcId = e.target.value;
                            const tc = technicalCommittees.find((row) => row.id === tcId);
                            setInitiativeForm((prev) => ({
                              ...prev,
                              technicalCommitteeId: tcId,
                              title: prev.title.trim() || (tc ? tcInitiativeTitle(tc) : prev.title),
                              responsibleUserIds: tcId
                                ? mergeTcManagerOwners(tcId, technicalCommittees, prev.responsibleUserIds)
                                : prev.responsibleUserIds
                            }));
                          }}
                        >
                          <option value="">Select TC</option>
                          {technicalCommittees.map((tc) => (
                            <option key={tc.id} value={tc.id}>
                              {tc.code} — {tc.name}
                              {tc.tcManager?.name ? ` (${tc.tcManager.name})` : ""}
                            </option>
                          ))}
                        </select>
                        {initiativeForm.technicalCommitteeId ? (
                          <p className="mt-1 text-xs text-slate-600">
                            TC manager from Setup:{" "}
                            {tcManagerSetupLabel(
                              technicalCommittees.find((row) => row.id === initiativeForm.technicalCommitteeId)
                            ) ?? "Not assigned yet — set the manager in Setup first."}
                          </p>
                        ) : null}
                      </label>
                    ) : null}
                    <label className="text-sm">
                      <FieldLabel>Initiative title</FieldLabel>
                      <input
                        className={formFieldClass}
                        value={initiativeForm.title}
                        onChange={(e) => setInitiativeForm((prev) => ({ ...prev, title: e.target.value }))}
                        placeholder={
                          form.useCanonicalFinancialValues && !form.isStandardsKpi
                            ? "e.g. Salaries and allowances"
                            : "Initiative title"
                        }
                      />
                    </label>
                    {!form.isStandardsKpi ? (
                      <label className="text-sm lg:col-span-2">
                        <FieldLabel>Breakdown notes (optional)</FieldLabel>
                        <textarea
                          className={formFieldClass}
                          rows={2}
                          value={initiativeForm.details}
                          onChange={(e) => setInitiativeForm((prev) => ({ ...prev, details: e.target.value }))}
                          placeholder="e.g. Salaries USD 357,280; Other expenditure USD 426,358"
                        />
                      </label>
                    ) : null}
                    <label className="text-sm">
                      <FieldLabel>Initiative target</FieldLabel>
                      <input
                        className={formFieldClass}
                        type="number"
                        min={0}
                        step="any"
                        value={initiativeForm.targetOutput}
                        onChange={(e) => setInitiativeForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                      />
                    </label>
                    <div className="text-sm lg:col-span-2">
                      <span className="mb-2 block text-slate-700">
                        Initiative owners
                        {form.isStandardsKpi ? (
                          <span className="mt-0.5 block text-xs font-normal text-slate-500">
                            Pre-filled from the TC manager in Setup. You can add more owners if needed.
                          </span>
                        ) : null}
                      </span>
                      <ResponsibleUsersEditor
                        ids={initiativeForm.responsibleUserIds}
                        users={users}
                        onChange={(ids) => setInitiativeForm((prev) => ({ ...prev, responsibleUserIds: ids }))}
                        onOpenPicker={() =>
                          openUserPicker("Initiative owners", initiativeForm.responsibleUserIds, (ids) =>
                            setInitiativeForm((prev) => ({ ...prev, responsibleUserIds: ids }))
                          )
                        }
                        emptyLabel="No initiative owners yet."
                        addLabel="Add initiative owner"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                      onClick={addInitiativeDraft}
                    >
                      Add initiative
                    </button>
                    {form.isStandardsKpi && technicalCommittees.length > 0 ? (
                      <button
                        type="button"
                        className="rounded-md border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-50"
                        onClick={addAllTechnicalCommitteeInitiatives}
                      >
                        Add all committees
                      </button>
                    ) : null}
                  </div>
                  {createInitiativesToSave.length > 0 ? (
                    <div className="overflow-hidden rounded-md border border-slate-200">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                          <tr>
                            {form.isStandardsKpi ? <th className="px-3 py-2 font-semibold">TC</th> : null}
                            <th className="px-3 py-2 font-semibold">Initiative</th>
                            <th className="px-3 py-2 font-semibold">Target</th>
                            <th className="px-3 py-2 font-semibold">Owners</th>
                            <th className="px-3 py-2 font-semibold" />
                          </tr>
                        </thead>
                        <tbody>
                          {createInitiativesToSave.map((item, idx) => (
                            <tr key={item.id} className="border-t border-slate-100">
                              {form.isStandardsKpi ? (
                                <td className="px-3 py-2 tabular-nums text-slate-700">
                                  {technicalCommittees.find((tc) => tc.id === item.technicalCommitteeId)?.code ?? "—"}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 align-top text-slate-900">{item.title}</td>
                              <td className="px-3 py-2 align-top tabular-nums text-slate-700">{item.targetOutput || "0"}</td>
                              <td className="min-w-[14rem] px-3 py-2 align-top">
                                <ResponsibleUsersEditor
                                  ids={item.responsibleUserIds}
                                  users={users}
                                  onChange={(ids) =>
                                    setInitiativeDrafts((prev) =>
                                      prev.map((row, rowIdx) =>
                                        rowIdx === idx ? { ...row, responsibleUserIds: ids } : row
                                      )
                                    )
                                  }
                                  onOpenPicker={() =>
                                    openUserPicker(`Owners for "${item.title}"`, item.responsibleUserIds, (ids) =>
                                      setInitiativeDrafts((prev) =>
                                        prev.map((row, rowIdx) =>
                                          rowIdx === idx ? { ...row, responsibleUserIds: ids } : row
                                        )
                                      )
                                    )
                                  }
                                  emptyLabel="No owners."
                                  addLabel="Add owner"
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  className="text-xs font-medium text-rose-700 hover:text-rose-900"
                                  onClick={() => removeInitiativeDraft(idx)}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No initiatives added yet — optional for standalone KPIs.</p>
                  )}
                </FormSection>

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    onClick={() => setCreateFormOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    disabled={saving}
                  >
                    {saving ? "Saving..." : "Create KPI line"}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
          View-only mode. Only System Admin, CEO, and Manager roles can create, edit, or delete corporate KPI lines.
        </p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">KPI lines by perspective</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Existing lines grouped by BSC quadrant. Expand initiatives inline or use Edit for changes.
          </p>
        </div>

        <div className="space-y-4 p-5">
          {(Object.keys(perspectiveLabels) as Perspective[]).map((perspective) => {
            const rowsForPerspective = filteredRowsByPerspective.get(perspective) ?? [];
            return (
              <article
                key={perspective}
                className={`overflow-hidden rounded-lg border border-slate-200 border-l-4 bg-white ${perspectiveAccent[perspective]}`}
              >
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">{perspectiveLabels[perspective]}</h3>
                    <p className="text-xs text-slate-500">
                      Target weight share {perspectiveTargetWeights[perspective]}%
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                    {rowsForPerspective.length} line{rowsForPerspective.length === 1 ? "" : "s"}
                  </span>
                </header>
                {rowsForPerspective.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-slate-500">
                    No KPI lines in this perspective for the selected fiscal year.
                  </p>
                ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1320px] table-fixed text-left text-sm">
                    <colgroup>
                      <col className="w-10" />
                      <col className="w-14" />
                      <col className="w-[18rem]" />
                      <col className="w-[24rem]" />
                      <col className="w-[11rem]" />
                      <col className="w-14" />
                      <col className="w-20" />
                      <col className="w-16" />
                      <col className="w-24" />
                      <col className="w-24" />
                      <col className="w-24" />
                      {canManageKpis ? <col className="w-24" /> : null}
                    </colgroup>
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-semibold">No.</th>
                        <th className="px-3 py-2.5 text-left font-semibold">SR</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Strategic objective</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Specific objective / indicator</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Department</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Wt.</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Measure</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Target</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Cascade</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Owners</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Initiatives</th>
                        {canManageKpis ? <th className="px-3 py-2.5 text-left font-semibold">Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {rowsForPerspective.map((row) => {
                        const expanded = !!expandedRows[row.id];
                        const realInitiatives = realInitiativesFor(row);
                        const responsibilityCount = new Set([
                          ...(row.initiatives ?? []).flatMap((initiative) =>
                            (initiative.responsibleUsers ?? []).map((join) => join.user.id)
                          ),
                          ...(row.responsibleUsers ?? []).map((join) => join.user.id)
                        ]).size;
                        return (
                          <Fragment key={row.id}>
                            <tr className="border-b border-slate-100 align-top hover:bg-slate-50/60">
                              <td className="px-3 py-3 font-semibold tabular-nums text-slate-900">{row.no}</td>
                              <td className="px-3 py-3 tabular-nums text-slate-700">{row.srNo || "—"}</td>
                              <td className="break-words px-3 py-3">
                                <button
                                  type="button"
                                  className="text-left text-indigo-700 underline hover:text-indigo-900"
                                  onClick={() => setObjectiveDetailsRow(row)}
                                >
                                  {row.strategicObjective}
                                </button>
                              </td>
                              <td className="break-words px-3 py-3 text-slate-800">{row.specificObjective}</td>
                              <td className="break-words px-3 py-3 text-slate-700">
                                {row.owningDepartment?.name ??
                                  row.applicableDepartments?.[0]?.department.name ??
                                  "—"}
                              </td>
                              <td className="px-3 py-3 tabular-nums text-slate-800">{row.weight}</td>
                              <td className="px-3 py-3 text-slate-700">{row.measure}</td>
                              <td className="px-3 py-3 tabular-nums text-slate-800">{row.targetOutput}</td>
                              <td className="px-3 py-3">
                                <CascadeLineIndicators
                                  aggregationMode={row.aggregationMode}
                                  isStandardsKpi={row.isStandardsKpi}
                                  technicalCommittee={row.technicalCommittee}
                                />
                              </td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  className="text-indigo-700 underline hover:text-indigo-900 disabled:cursor-not-allowed disabled:text-slate-400"
                                  onClick={() => setResponsibilityDetailsRow(row)}
                                  disabled={responsibilityCount === 0}
                                >
                                  {responsibilityCount > 0 ? `${responsibilityCount} user${responsibilityCount === 1 ? "" : "s"}` : "—"}
                                </button>
                              </td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [row.id]: !prev[row.id]
                                    }))
                                  }
                                >
                                  {expanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span className="underline">
                                    {realInitiatives.length} {expanded ? "hide" : "show"}
                                  </span>
                                </button>
                              </td>
                              {canManageKpis ? (
                                <td className="px-3 py-3">
                                  <div className="inline-flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                                      onClick={() => openEditModal(row)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                                      onClick={() => openDeleteModal(row)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              ) : null}
                            </tr>
                            {expanded ? (
                              <tr className="border-b border-slate-100 bg-slate-50/50">
                                <td className="px-3 py-3" colSpan={canManageKpis ? 12 : 11}>
                                  {realInitiatives.length > 0 ? (
                                    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                                      <table className="w-full min-w-[960px] table-fixed text-left text-xs">
                                        <colgroup>
                                          <col className="w-[22rem]" />
                                          <col className="w-16" />
                                          <col className="w-[11rem]" />
                                          <col className="w-[14rem]" />
                                          <col className="w-24" />
                                        </colgroup>
                                        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                                          <tr>
                                            <th className="px-3 py-2 font-semibold">Initiative</th>
                                            <th className="px-3 py-2 font-semibold">Target</th>
                                            <th className="px-3 py-2 font-semibold">Department</th>
                                            <th className="px-3 py-2 font-semibold">Owners</th>
                                            <th className="px-3 py-2 font-semibold">Evidence</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {realInitiatives.map((initiative) => (
                                            <tr key={initiative.id} className="border-t border-slate-100 align-top">
                                              <td className="break-words px-3 py-2 font-medium text-slate-900">
                                                {initiative.title}
                                              </td>
                                              <td className="px-3 py-2 tabular-nums text-slate-700">
                                                {initiative.targetOutput ?? 0}
                                              </td>
                                              <td className="break-words px-3 py-2 text-slate-700">
                                                {initiative.department?.name ??
                                                  row.owningDepartment?.name ??
                                                  "Unassigned"}
                                              </td>
                                              <td className="break-words px-3 py-2 text-slate-700">
                                                {initiative.responsibleUsers?.length
                                                  ? initiative.responsibleUsers
                                                      .map((item) => item.user.name)
                                                      .join(", ")
                                                  : "Unassigned"}
                                              </td>
                                              <td className="px-3 py-2">
                                                <button
                                                  type="button"
                                                  className="text-xs font-medium text-indigo-700 hover:underline"
                                                  onClick={() =>
                                                    setEvidenceModal({
                                                      corporateKpiId: row.id,
                                                      initiativeId: initiative.id,
                                                      fiscalYearId: row.fiscalYearId,
                                                      kpiTitle: `${row.specificObjective || row.strategicObjective} — ${initiative.title}`
                                                    })
                                                  }
                                                >
                                                  Open
                                                </button>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <div className="rounded-md border border-slate-200 bg-white px-2 py-1.5">
                                      <p className="text-xs text-slate-500">
                                        Standalone KPI line — no child initiatives. Evidence is tracked directly on the
                                        KPI line.
                                      </p>
                                      <button
                                        type="button"
                                        className="mt-1 text-xs font-medium text-indigo-700 hover:underline"
                                        onClick={() =>
                                          setEvidenceModal({
                                            corporateKpiId: row.id,
                                            initiativeId: lineInitiativeFor(row)?.id ?? null,
                                            fiscalYearId: row.fiscalYearId,
                                            kpiTitle: row.specificObjective || row.strategicObjective
                                          })
                                        }
                                      >
                                        Open evidence
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </article>
            );
          })}
          {filteredRows.length === 0 ? (
            <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
              No KPI lines for the selected fiscal year.
            </p>
          ) : null}
        </div>
      </section>

      {objectiveDetailsRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="objective-details-title"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="objective-details-title" className="text-lg font-semibold text-slate-900">
                  Strategy details
                </h3>
                <p className="mt-1 text-sm text-slate-600">KPI hierarchy context for this strategic objective.</p>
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
              <div className="ml-4 rounded-md border border-blue-300 bg-blue-50/40 px-3 py-2">
                <dt className="font-medium text-blue-800">Strategic Objective</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicObjective ?? "Not specified"}</dd>
              </div>
              <div className="ml-8 rounded-md border border-purple-300 bg-purple-50/40 px-3 py-2">
                <dt className="font-medium text-purple-800">Strategic Outcome</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicOutcome ?? "Not specified"}</dd>
              </div>
              <div className="ml-12 rounded-md border border-amber-300 bg-amber-50/40 px-3 py-2">
                <dt className="font-medium text-amber-800">Key Strategic Action</dt>
                <dd className="text-slate-900">{objectiveDetails?.keyStrategicAction ?? "Not specified"}</dd>
              </div>
              <div className="ml-16 rounded-md border border-rose-300 bg-rose-50/40 px-3 py-2">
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
                <p className="mt-1 text-sm text-slate-600">Unique users assigned to this KPI line and its initiatives.</p>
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

      {canManageKpis && editingRowId ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-kpi-title"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="edit-kpi-title" className="text-lg font-semibold text-slate-900">
                  Edit KPI line
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Update the KPI fields below. Initiatives can be added or removed independently.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            {editError ? (
              <p className="mb-3 rounded-md border border-rose-200 bg-rose-50 p-2 text-sm text-rose-800">{editError}</p>
            ) : null}
            <form onSubmit={submitEditKpi} onKeyDown={preventImplicitSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">SR No.</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.srNo}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, srNo: e.target.value }))}
                    placeholder="Example: 1.1"
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Fiscal year</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.fiscalYearId}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        fiscalYearId: e.target.value,
                        strategicObjectiveId: ""
                      }))
                    }
                    required
                  >
                    {fiscalYears.map((fy) => (
                      <option key={fy.id} value={fy.id}>
                        FY {fy.year}
                        {fy.isActive ? " (active)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Quadrant</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.perspective}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        perspective: e.target.value as KpiFormShape["perspective"]
                      }))
                    }
                    required
                  >
                    {Object.entries(perspectiveLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Measure</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.measure}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        measure: e.target.value as KpiFormShape["measure"]
                      }))
                    }
                    required
                  >
                    <option value="Number">Number</option>
                    <option value="Percentage">Percentage</option>
                    <option value="Currency">Currency</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Owning department</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.departmentId}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, departmentId: e.target.value }))}
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="mb-1 block text-slate-700">Aggregation mode</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                  value={resolvedAggregationMode({
                    useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                    isStandardsKpi: editForm.isStandardsKpi,
                    aggregationMode: editForm.aggregationMode,
                    hasInitiatives: hasEditInitiatives
                  })}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      aggregationMode: e.target.value as KpiAggregationMode
                    }))
                  }
                  disabled={editForm.useCanonicalFinancialValues || editForm.isStandardsKpi}
                >
                  {KPI_AGGREGATION_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {aggregationModeLabel[mode]}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {aggregationModeHelp[
                    resolvedAggregationMode({
                      useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                      isStandardsKpi: editForm.isStandardsKpi,
                      aggregationMode: editForm.aggregationMode,
                      hasInitiatives: hasEditInitiatives
                    })
                  ]}
                </p>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={editForm.useCanonicalFinancialValues}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      useCanonicalFinancialValues: e.target.checked
                    }))
                  }
                />
                Use canonical financial month values (finance SSOT)
              </label>
              {editForm.useCanonicalFinancialValues && !editForm.isStandardsKpi ? (
                <p className="text-xs text-slate-600">
                  Budget-line initiatives partition the parent target; finance loads monthly actuals per line and
                  the parent total is their sum.
                </p>
              ) : null}
              {editForm.useCanonicalFinancialValues &&
              !editForm.isStandardsKpi &&
              !hasEditInitiatives &&
              editingRowId &&
              canManageKpis ? (
                <CanonicalFinancialMonthsEditor
                  corporateKpiId={editingRowId}
                  measure={editForm.measure || "Currency"}
                  canEdit
                />
              ) : null}

              <div className="rounded-md border border-indigo-100 bg-indigo-50/50 p-3 space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={editForm.isStandardsKpi}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        isStandardsKpi: e.target.checked,
                        ...(e.target.checked ? { aggregationMode: "SharedOutcome" as const } : {})
                      }))
                    }
                  />
                  Standards development KPI (TC SSOT)
                </label>
                {editForm.isStandardsKpi ? (
                  <div className="space-y-3">
                    <label className="text-sm">
                      <span className="mb-1 block text-slate-700">Standards kind</span>
                      <select
                        className="w-full rounded-md border border-slate-300 px-3 py-2"
                        value={editForm.standardsKpiKind}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            standardsKpiKind: e.target.value as KpiFormShape["standardsKpiKind"]
                          }))
                        }
                        required
                      >
                        <option value="">Select kind</option>
                        <option value="PipelineStatus">Pipeline status (stages 0–6)</option>
                        <option value="SectorDeliverables">Sector deliverables (published)</option>
                      </select>
                    </label>
                    <p className="text-xs text-slate-600">
                      Assign each technical committee as an initiative below. The parent KPI rolls up all TC lines.
                    </p>
                  </div>
                ) : null}
              </div>

              <label className="text-sm">
                <span className="mb-1 block text-slate-700">Strategic Objective</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                  value={editForm.strategicObjectiveId}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))}
                  required
                >
                  <option value="">Select strategic objective</option>
                  {editObjectivesInSelectedYear.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm">
                <span className="mb-1 block text-slate-700">Specific objective / Performance Indicator</span>
                <textarea
                  className="min-h-20 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={editForm.specificObjective}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, specificObjective: e.target.value }))}
                  required
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Weight</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    type="number"
                    min={0}
                    step="any"
                    value={editForm.weight}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, weight: e.target.value }))}
                    required
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Target Output</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100"
                    type="number"
                    min={0}
                    step="any"
                    value={
                      hasEditInitiatives ? String(editInitiativesTargetSum) : editForm.targetOutput
                    }
                    onChange={(e) => setEditForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                    disabled={hasEditInitiatives}
                    required={!hasEditInitiatives}
                  />
                  {hasEditInitiatives ? (
                    <span className="mt-1 block text-[11px] text-slate-500">
                      Auto-summed from initiatives.
                    </span>
                  ) : null}
                </label>
              </div>

              <fieldset className="rounded-md border border-slate-200 p-3">
                <legend className="px-1 text-sm font-medium text-slate-800">KPI line owners</legend>
                <p className="text-xs text-slate-500">
                  Assign parent KPI owners for standalone or initiative-based KPIs. Initiative owners are managed below.
                </p>
                <div className="mt-2">
                  <ResponsibleUsersEditor
                    ids={editForm.responsibleUserIds}
                    users={users}
                    onChange={(ids) => setEditForm((prev) => ({ ...prev, responsibleUserIds: ids }))}
                    onOpenPicker={() =>
                      openUserPicker("KPI line owners", editForm.responsibleUserIds, (ids) =>
                        setEditForm((prev) => ({ ...prev, responsibleUserIds: ids }))
                      )
                    }
                    emptyLabel="No line owners yet."
                    addLabel="Add line owner"
                  />
                </div>
              </fieldset>

              <fieldset className="rounded-md border border-slate-200 p-3">
                <legend className="px-1 text-sm font-medium text-slate-800">Initiatives</legend>
                {editInitiatives.length === 0 ? (
                  <p className="text-xs text-slate-500">No initiatives.</p>
                ) : (
                  <ul className="mb-3 space-y-2 text-sm">
                    {editInitiatives.map((item) => (
                      <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                        <div className={`grid gap-2 ${editForm.isStandardsKpi ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                          {editForm.isStandardsKpi ? (
                            <label className="text-xs">
                              <span className="mb-1 block text-slate-700">Technical committee</span>
                              <select
                                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                                value={
                                  initiativeEdits[item.id]?.technicalCommitteeId ??
                                  item.technicalCommitteeId ??
                                  item.technicalCommittee?.id ??
                                  ""
                                }
                                onChange={(e) => {
                                  const tcId = e.target.value;
                                  const tc = technicalCommittees.find((row) => row.id === tcId);
                                  setInitiativeEdits((prev) => {
                                    const currentOwners =
                                      prev[item.id]?.responsibleUserIds ??
                                      (item.responsibleUsers ?? []).map((join) => join.user.id);
                                    return {
                                      ...prev,
                                      [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                        title:
                                          prev[item.id]?.title ??
                                          (tc && !item.title ? tcInitiativeTitle(tc) : item.title),
                                        technicalCommitteeId: tcId,
                                        responsibleUserIds: tcId
                                          ? mergeTcManagerOwners(tcId, technicalCommittees, currentOwners)
                                          : currentOwners
                                      })
                                    };
                                  });
                                }}
                              >
                                <option value="">Select TC</option>
                                {technicalCommittees.map((tc) => (
                                  <option key={tc.id} value={tc.id}>
                                    {tc.code} — {tc.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          <label className="text-xs">
                            <span className="mb-1 block text-slate-700">Title</span>
                            <input
                              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                              value={initiativeEdits[item.id]?.title ?? item.title}
                              onChange={(e) =>
                                setInitiativeEdits((prev) => ({
                                  ...prev,
                                  [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                    title: e.target.value
                                  })
                                }))
                              }
                            />
                          </label>
                          <label className="text-xs">
                            <span className="mb-1 block text-slate-700">Target output</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                              value={initiativeEdits[item.id]?.targetOutput ?? String(item.targetOutput ?? 0)}
                              onChange={(e) =>
                                setInitiativeEdits((prev) => ({
                                  ...prev,
                                  [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                    targetOutput: e.target.value
                                  })
                                }))
                              }
                            />
                          </label>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Department: {departments.find((d) => d.id === editForm.departmentId)?.name ?? "Unassigned"}
                        </p>
                        <div className="mt-2">
                          <ResponsibleUsersEditor
                            ids={
                              initiativeEdits[item.id]?.responsibleUserIds ??
                              (item.responsibleUsers ?? []).map((join) => join.user.id)
                            }
                            users={users}
                            onChange={(ids) =>
                              setInitiativeEdits((prev) => ({
                                ...prev,
                                [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                  responsibleUserIds: ids
                                })
                              }))
                            }
                            onOpenPicker={() =>
                              openUserPicker(
                                `Owners for "${initiativeEdits[item.id]?.title ?? item.title}"`,
                                initiativeEdits[item.id]?.responsibleUserIds ??
                                  (item.responsibleUsers ?? []).map((join) => join.user.id),
                                (ids) =>
                                  setInitiativeEdits((prev) => ({
                                    ...prev,
                                    [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                      responsibleUserIds: ids
                                    })
                                  }))
                              )
                            }
                            emptyLabel="No initiative owners yet."
                            addLabel="Add owner"
                          />
                        </div>
                        {editForm.useCanonicalFinancialValues &&
                        !editForm.isStandardsKpi &&
                        editingRowId &&
                        canManageKpis ? (
                          <CanonicalFinancialMonthsEditor
                            corporateKpiId={editingRowId}
                            initiativeId={item.id}
                            initiativeTitle={initiativeEdits[item.id]?.title ?? item.title}
                            measure={editForm.measure || "Currency"}
                            canEdit
                            compact
                          />
                        ) : null}
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                            onClick={() => void saveExistingInitiative(item.id)}
                            disabled={savingInitiativeId === item.id}
                          >
                            {savingInitiativeId === item.id ? "Saving..." : "Save initiative"}
                          </button>
                          <button
                            type="button"
                            className="text-xs text-rose-700 hover:text-rose-900"
                            onClick={() => void removeInitiativeFromExistingKpi(item.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className={`grid gap-3 ${editForm.isStandardsKpi ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                  {editForm.isStandardsKpi ? (
                    <label className="text-sm">
                      <span className="mb-1 block text-slate-700">Technical committee</span>
                      <select
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                        value={editNewInitiative.technicalCommitteeId}
                        onChange={(e) => {
                          const tcId = e.target.value;
                          const tc = technicalCommittees.find((row) => row.id === tcId);
                          setEditNewInitiative((prev) => ({
                            ...prev,
                            technicalCommitteeId: tcId,
                            title: prev.title.trim() || (tc ? tcInitiativeTitle(tc) : prev.title),
                            responsibleUserIds: tcId
                              ? mergeTcManagerOwners(tcId, technicalCommittees, prev.responsibleUserIds)
                              : prev.responsibleUserIds
                          }));
                        }}
                      >
                        <option value="">Select TC</option>
                        {technicalCommittees.map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            {tc.code} — {tc.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">New initiative title</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      value={editNewInitiative.title}
                      onChange={(e) =>
                        setEditNewInitiative((prev) => ({ ...prev, title: e.target.value }))
                      }
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Target output</span>
                    <input
                      type="number"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      min={0}
                      step="any"
                      value={editNewInitiative.targetOutput}
                      onChange={(e) =>
                        setEditNewInitiative((prev) => ({ ...prev, targetOutput: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Assign users for this initiative. They receive it on their individual scorecard with the parent KPI.
                </p>
                <div className="mt-2">
                  <ResponsibleUsersEditor
                    ids={editNewInitiative.responsibleUserIds}
                    users={users}
                    onChange={(ids) => setEditNewInitiative((prev) => ({ ...prev, responsibleUserIds: ids }))}
                    onOpenPicker={() =>
                      openUserPicker("New initiative owners", editNewInitiative.responsibleUserIds, (ids) =>
                        setEditNewInitiative((prev) => ({ ...prev, responsibleUserIds: ids }))
                      )
                    }
                    emptyLabel="No initiative owners yet."
                    addLabel="Add owner"
                  />
                </div>
                <div className="mt-2">
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800"
                    onClick={() => void addInitiativeToExistingKpi()}
                  >
                    Add initiative
                  </button>
                </div>
              </fieldset>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  disabled={editSaving}
                >
                  {editSaving ? "Saving..." : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {canManageKpis && deletingRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-kpi-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 id="delete-kpi-title" className="text-lg font-semibold text-slate-900">
              Delete KPI line?
            </h3>
            <p className="mt-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              Delete <span className="font-semibold">{deletingRow.specificObjective || deletingRow.strategicObjective}</span>?
              This permanently removes the corporate KPI and all linked initiatives, risks, and cascaded assignments. This
              cannot be undone.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void confirmDeleteKpi()}
                disabled={deleting}
                className="rounded-md bg-rose-700 px-3 py-2 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
              <button
                type="button"
                onClick={closeDeleteModal}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {userPicker ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-picker-title"
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
              <div>
                <h3 id="user-picker-title" className="text-lg font-semibold text-slate-900">
                  {userPicker.title}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Check users to assign. Existing selections stay selected — check more to add, uncheck to remove.
                </p>
              </div>
              <button
                type="button"
                onClick={closeUserPicker}
                className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-slate-200 px-4 py-3">
              <input
                type="search"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Search users…"
                value={userPickerSearch}
                onChange={(e) => setUserPickerSearch(e.target.value)}
                autoFocus
              />
            </div>
            <ul className="flex-1 space-y-1 overflow-y-auto p-4">
              {filteredUserPickerOptions.length === 0 ? (
                <li className="text-sm text-slate-500">No users match your search.</li>
              ) : (
                filteredUserPickerOptions.map((user) => (
                  <li key={user.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={userPicker.draftIds.includes(user.id)}
                        onChange={() => toggleUserPickerDraft(user.id)}
                      />
                      <span className="text-sm text-slate-700">
                        {user.name}
                        {user.department ? <span className="text-slate-500"> · {user.department.name}</span> : null}
                        {user.email ? <span className="text-slate-500"> — {user.email}</span> : null}
                      </span>
                    </label>
                  </li>
                ))
              )}
            </ul>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 p-4">
              <p className="text-sm text-slate-600">
                {userPicker.draftIds.length} user{userPicker.draftIds.length === 1 ? "" : "s"} selected
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeUserPicker}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userPicker.onSave(userPicker.draftIds);
                    closeUserPicker();
                  }}
                  className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Apply selection
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {evidenceModal ? (
        <EvidenceModal
          open
          onClose={() => setEvidenceModal(null)}
          corporateKpiId={evidenceModal.corporateKpiId}
          initiativeId={evidenceModal.initiativeId}
          fiscalYearId={evidenceModal.fiscalYearId}
          kpiTitle={evidenceModal.kpiTitle}
          canEdit
        />
      ) : null}
    </div>
  );
}
