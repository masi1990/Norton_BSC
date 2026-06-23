"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";
import {
  applicableDepartmentIdsFromResponsibleUserIds,
  CorporateKpiForm,
  defaultCorporateKpiForm,
  type ActionWithStrategicObjective,
  type CorporateKpiFormState
} from "@/components/CorporateKpiForm";
import styles from "./StrategyHierarchyManager.module.css";

type StrategicPeriod = { id: string; name: string; startYear: number; endYear: number };
type FiscalYear = { id: string; year: number; startDate: string; endDate: string; strategicPeriodId: string };
type Goal = {
  id: string;
  title: string;
  strategicPeriodId: string;
  fiscalYearId: string;
  strategicPeriod?: StrategicPeriod;
  fiscalYear?: FiscalYear;
};
type StrategicObjective = { id: string; title: string; goalId: string; goal?: Goal };
type StrategicOutcome = { id: string; title: string; strategicObjectiveId: string; strategicObjective?: StrategicObjective };
type KeyStrategicAction = { id: string; title: string; strategicOutcomeId: string; strategicOutcome?: StrategicOutcome };
type StrategicKpi = {
  id: string;
  title: string;
  timeframe?: string | null;
  keyStrategicActionId: string;
  fiscalYearId: string;
  corporateKpiId?: string | null;
  corporateKpi?: { id: string; title: string } | null;
  keyStrategicAction?: KeyStrategicAction;
  fiscalYear?: FiscalYear;
};

type DepartmentRow = { id: string; name: string };
type UserOption = {
  id: string;
  name: string;
  email: string;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
};

type KpiPathChain = { goal: Goal; objective: StrategicObjective; outcome: StrategicOutcome; action: KeyStrategicAction };
type AuxStackModal = "hierarchy-kpi-path" | "kpi-responsibility" | null;
type CorporateKpiCreateTab = "details" | "initiatives" | "risks";
type CorporateKpiInitiativeDraft = { id: string; childKpiTitle: string; details: string; sortOrder: number };
type CorporateKpiRiskDraft = { id: string; title: string; details: string; sortOrder: number };

type EntityKey = "goals" | "strategic-objectives" | "strategic-outcomes" | "key-strategic-actions" | "strategic-kpis";
type StrategyTab = "overview" | "goal" | "objective" | "outcome" | "action" | "kpi";
type ModalKey =
  | "create-goal"
  | "create-objective"
  | "create-outcome"
  | "create-action"
  | "create-corporate-kpi"
  | "edit-goal"
  | "edit-objective"
  | "edit-outcome"
  | "edit-action"
  | "edit-kpi"
  | "confirm-delete"
  | null;

function Modal({
  open,
  title,
  subtitle,
  onClose,
  size = "md",
  children
}: {
  open: boolean;
  title: string;
  subtitle: string;
  onClose: () => void;
  size?: "md" | "lg";
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal>
      <div
        className={`max-h-[90vh] w-full overflow-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl ${
          size === "lg" ? "max-w-3xl" : "max-w-2xl"
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const HIERARCHY_STYLES = {
  goal: "border-l-[3px] border-emerald-600 bg-white ring-1 ring-slate-200/90 shadow-sm",
  objective: "border-l-[3px] border-sky-600 bg-white ring-1 ring-slate-200/90 shadow-sm",
  outcome: "border-l-[3px] border-violet-600 bg-white ring-1 ring-slate-200/90 shadow-sm",
  action: "border-l-[3px] border-cyan-700 bg-white ring-1 ring-slate-200/90 shadow-sm",
  kpi: "border-l-[3px] border-amber-600 bg-white ring-1 ring-amber-200/80 shadow-sm"
} as const;

const DOT = {
  goal: "bg-emerald-500 ring-emerald-200/80",
  objective: "bg-sky-500 ring-sky-200/80",
  outcome: "bg-violet-500 ring-violet-200/80",
  action: "bg-cyan-600 ring-cyan-200/80",
  kpi: "bg-amber-500 ring-amber-200/80"
} as const;

function LevelDot({ kind }: { kind: keyof typeof DOT }) {
  return (
    <span
      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ring-2 ${DOT[kind]}`}
      aria-hidden
    />
  );
}

export function StrategyHierarchyManager({ variant = "embedded" }: { variant?: "embedded" | "page" }) {
  const [periods, setPeriods] = useState<StrategicPeriod[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [objectives, setObjectives] = useState<StrategicObjective[]>([]);
  const [outcomes, setOutcomes] = useState<StrategicOutcome[]>([]);
  const [actions, setActions] = useState<KeyStrategicAction[]>([]);
  const [kpis, setKpis] = useState<StrategicKpi[]>([]);
  const [userOptions, setUserOptions] = useState<UserOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingCorporateKpi, setSavingCorporateKpi] = useState(false);

  const [goalForm, setGoalForm] = useState({ title: "", strategicPeriodId: "", fiscalYearId: "" });
  const [objectiveForm, setObjectiveForm] = useState({ title: "", goalId: "" });
  const [outcomeForm, setOutcomeForm] = useState({ title: "", strategicObjectiveId: "" });
  const [actionForm, setActionForm] = useState({ title: "", strategicOutcomeId: "" });
  const [corporateKpiForm, setCorporateKpiForm] = useState<CorporateKpiFormState>(() => defaultCorporateKpiForm());
  const [activeModal, setActiveModal] = useState<ModalKey>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    entity: EntityKey;
    id: string;
    label: string;
  } | null>(null);
  const [editGoalForm, setEditGoalForm] = useState({ id: "", title: "", strategicPeriodId: "", fiscalYearId: "" });
  const [editObjectiveForm, setEditObjectiveForm] = useState({ id: "", title: "", goalId: "" });
  const [editOutcomeForm, setEditOutcomeForm] = useState({ id: "", title: "", strategicObjectiveId: "" });
  const [editActionForm, setEditActionForm] = useState({ id: "", title: "", strategicOutcomeId: "" });
  const [editKpiForm, setEditKpiForm] = useState({
    id: "",
    title: "",
    timeframe: "",
    keyStrategicActionId: "",
    fiscalYearId: ""
  });
  const [activeTab, setActiveTab] = useState<StrategyTab>("overview");
  const [treeOpen, setTreeOpen] = useState<{
    goals: Set<string>;
    objectives: Set<string>;
    outcomes: Set<string>;
    actions: Set<string>;
  }>(() => ({
    goals: new Set(),
    objectives: new Set(),
    outcomes: new Set(),
    actions: new Set()
  }));
  const [kpiLineExpanded, setKpiLineExpanded] = useState<Set<string>>(() => new Set());
  const [auxStackModal, setAuxStackModal] = useState<AuxStackModal>(null);
  const [hierarchyDataLoaded, setHierarchyDataLoaded] = useState(false);
  const [createCorporateTab, setCreateCorporateTab] = useState<CorporateKpiCreateTab>("details");
  const [corporateInitiativesDraft, setCorporateInitiativesDraft] = useState<CorporateKpiInitiativeDraft[]>([]);
  const [initiativeDraftForm, setInitiativeDraftForm] = useState({
    id: "",
    childKpiTitle: "",
    details: "",
    sortOrder: 0
  });
  const [corporateRisksDraft, setCorporateRisksDraft] = useState<CorporateKpiRiskDraft[]>([]);
  const [riskDraftForm, setRiskDraftForm] = useState({ id: "", title: "", details: "", sortOrder: 0 });

  const loadData = useCallback(async () => {
    const [p, fy, g, o, so, ka, sk, , uo] = await Promise.all([
      apiJson<StrategicPeriod[]>("/api/ref/strategic-periods"),
      apiJson<FiscalYear[]>("/api/ref/fiscal-years"),
      apiJson<Goal[]>("/api/ref/goals"),
      apiJson<StrategicObjective[]>("/api/ref/strategic-objectives"),
      apiJson<StrategicOutcome[]>("/api/ref/strategic-outcomes"),
      apiJson<KeyStrategicAction[]>("/api/ref/key-strategic-actions"),
      apiJson<StrategicKpi[]>("/api/ref/strategic-kpis"),
      apiJson<DepartmentRow[]>("/api/ref/departments"),
      apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[])
    ]);
    setPeriods(p);
    setFiscalYears(fy);
    setGoals(g);
    setObjectives(o);
    setOutcomes(so);
    setActions(ka);
    setKpis(sk);
    setUserOptions(uo);
    if (p.length > 0) {
      setGoalForm((prev) => {
        const sp = prev.strategicPeriodId || p[0].id;
        const inPeriod = fy.filter((f) => f.strategicPeriodId === sp);
        const fyi =
          prev.fiscalYearId && inPeriod.some((f) => f.id === prev.fiscalYearId)
            ? prev.fiscalYearId
            : inPeriod[0]?.id ?? "";
        return { ...prev, strategicPeriodId: sp, fiscalYearId: fyi };
      });
    }
    if (g.length > 0) setObjectiveForm((prev) => ({ ...prev, goalId: prev.goalId || g[0].id }));
    if (o.length > 0) setOutcomeForm((prev) => ({ ...prev, strategicObjectiveId: prev.strategicObjectiveId || o[0].id }));
    if (so.length > 0) setActionForm((prev) => ({ ...prev, strategicOutcomeId: prev.strategicOutcomeId || so[0].id }));
  }, []);

  useEffect(() => {
    void (async () => {
      setHierarchyDataLoaded(false);
      try {
        await loadData();
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setHierarchyDataLoaded(true);
      }
    })();
  }, [loadData]);

  const runMutation = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await loadData();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fiscalYearIdByKeyAction = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of actions) {
      const out = outcomes.find((o) => o.id === a.strategicOutcomeId);
      if (!out) continue;
      const obj = objectives.find((o) => o.id === out.strategicObjectiveId);
      if (!obj) continue;
      const goal = goals.find((g) => g.id === obj.goalId);
      if (goal?.fiscalYearId) m.set(a.id, goal.fiscalYearId);
    }
    return m;
  }, [actions, outcomes, objectives, goals]);

  const actionsWithStrategicObjective: ActionWithStrategicObjective[] = useMemo(
    () =>
      actions.map((a) => {
        const out = outcomes.find((x) => x.id === a.strategicOutcomeId);
        return {
          id: a.id,
          title: a.title,
          strategicObjectiveId: out?.strategicObjectiveId ?? ""
        };
      }),
    [actions, outcomes]
  );

  const strategicObjectivesList = useMemo(
    () =>
      [...objectives]
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
        .map((x) => ({ id: x.id, title: x.title })),
    [objectives]
  );

  const fiscalYearIdByStrategicObjective = useMemo(() => {
    const m = new Map<string, string>();
    for (const obj of objectives) {
      const g = goals.find((goal) => goal.id === obj.goalId);
      if (g?.fiscalYearId) m.set(obj.id, g.fiscalYearId);
    }
    return m;
  }, [objectives, goals]);

  const strategicObjectivesForSelectedFiscalYear = useMemo(() => {
    if (!corporateKpiForm.fiscalYearId) return [] as { id: string; title: string }[];
    return strategicObjectivesList.filter(
      (s) => fiscalYearIdByStrategicObjective.get(s.id) === corporateKpiForm.fiscalYearId
    );
  }, [corporateKpiForm.fiscalYearId, strategicObjectivesList, fiscalYearIdByStrategicObjective]);

  const actionsWithStrategicObjectiveForSelectedFiscalYear = useMemo(() => {
    if (!corporateKpiForm.fiscalYearId) return [] as ActionWithStrategicObjective[];
    return actionsWithStrategicObjective.filter(
      (a) => fiscalYearIdByKeyAction.get(a.id) === corporateKpiForm.fiscalYearId
    );
  }, [corporateKpiForm.fiscalYearId, actionsWithStrategicObjective, fiscalYearIdByKeyAction]);

  const actionsForSelectedFiscalYear = useMemo(() => {
    if (!corporateKpiForm.fiscalYearId) return [] as KeyStrategicAction[];
    const valid = new Set(actionsWithStrategicObjectiveForSelectedFiscalYear.map((a) => a.id));
    return actions.filter((a) => valid.has(a.id));
  }, [corporateKpiForm.fiscalYearId, actionsWithStrategicObjectiveForSelectedFiscalYear, actions]);

  const kpiPathChain: KpiPathChain | null = useMemo(() => {
    const act = actions.find((x) => x.id === corporateKpiForm.keyStrategicActionId);
    if (!act) return null;
    const out = outcomes.find((o) => o.id === act.strategicOutcomeId);
    if (!out) return null;
    const obj = objectives.find((o) => o.id === out.strategicObjectiveId);
    if (!obj) return null;
    const g = goals.find((gg) => gg.id === obj.goalId);
    if (!g) return null;
    return { goal: g, objective: obj, outcome: out, action: act };
  }, [actions, outcomes, objectives, goals, corporateKpiForm.keyStrategicActionId]);

  const userOptionsByHomeDept = useMemo(() => {
    const m = new Map<string, { name: string; users: UserOption[] }>();
    for (const u of userOptions) {
      const key = u.department?.id ?? "";
      const name = u.department?.name ?? "No home department (set in user admin)";
      if (!m.has(key)) m.set(key, { name, users: [] });
      m.get(key)!.users.push(u);
    }
    return Array.from(m.entries())
      .map(([deptId, v]) => ({ deptId, ...v }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [userOptions]);

  const openCreateCorporateKpi = () => {
    setCorporateKpiForm(() => defaultCorporateKpiForm());
    setCreateCorporateTab("details");
    setCorporateInitiativesDraft([]);
    setInitiativeDraftForm({ id: "", childKpiTitle: "", details: "", sortOrder: 0 });
    setCorporateRisksDraft([]);
    setRiskDraftForm({ id: "", title: "", details: "", sortOrder: 0 });
    setActiveModal("create-corporate-kpi");
  };

  const resetInitiativeDraftForm = () => {
    setInitiativeDraftForm({ id: "", childKpiTitle: "", details: "", sortOrder: 0 });
  };

  const saveInitiativeDraft = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!initiativeDraftForm.childKpiTitle.trim()) return;
    const payload: CorporateKpiInitiativeDraft = {
      id: initiativeDraftForm.id || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      childKpiTitle: initiativeDraftForm.childKpiTitle.trim(),
      details: initiativeDraftForm.details.trim(),
      sortOrder: Number(initiativeDraftForm.sortOrder) || 0
    };
    setCorporateInitiativesDraft((prev) => {
      const exists = prev.some((row) => row.id === payload.id);
      if (exists) {
        return prev.map((row) => (row.id === payload.id ? payload : row));
      }
      return [...prev, payload];
    });
    resetInitiativeDraftForm();
  };

  const editInitiativeDraft = (id: string) => {
    const row = corporateInitiativesDraft.find((x) => x.id === id);
    if (!row) return;
    setInitiativeDraftForm({
      id: row.id,
      childKpiTitle: row.childKpiTitle,
      details: row.details,
      sortOrder: row.sortOrder
    });
  };

  const deleteInitiativeDraft = (id: string) => {
    setCorporateInitiativesDraft((prev) => prev.filter((x) => x.id !== id));
    if (initiativeDraftForm.id === id) {
      resetInitiativeDraftForm();
    }
  };

  const resetRiskDraftForm = () => {
    setRiskDraftForm({ id: "", title: "", details: "", sortOrder: 0 });
  };

  const saveRiskDraft = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!riskDraftForm.title.trim()) return;
    const payload: CorporateKpiRiskDraft = {
      id: riskDraftForm.id || `risk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: riskDraftForm.title.trim(),
      details: riskDraftForm.details.trim(),
      sortOrder: Number(riskDraftForm.sortOrder) || 0
    };
    setCorporateRisksDraft((prev) => {
      const exists = prev.some((row) => row.id === payload.id);
      if (exists) return prev.map((row) => (row.id === payload.id ? payload : row));
      return [...prev, payload];
    });
    resetRiskDraftForm();
  };

  const editRiskDraft = (id: string) => {
    const row = corporateRisksDraft.find((x) => x.id === id);
    if (!row) return;
    setRiskDraftForm({
      id: row.id,
      title: row.title,
      details: row.details,
      sortOrder: row.sortOrder
    });
  };

  const deleteRiskDraft = (id: string) => {
    setCorporateRisksDraft((prev) => prev.filter((x) => x.id !== id));
    if (riskDraftForm.id === id) {
      resetRiskDraftForm();
    }
  };

  const submitCorporateKpi = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSavingCorporateKpi(true);
    try {
      const pi = corporateKpiForm.specificObjective.trim();
      const applicableDepartmentIds = applicableDepartmentIdsFromResponsibleUserIds(
        corporateKpiForm.responsibleUserIds,
        userOptions
      );
      const createdCorporate = await apiJson<{ id: string }>("/api/kpis/corporate", {
        method: "POST",
        body: JSON.stringify({
          title: pi,
          perspective: corporateKpiForm.perspective,
          strategicObjective: corporateKpiForm.strategicObjective,
          specificObjective: corporateKpiForm.specificObjective,
          measure: corporateKpiForm.measure,
          targetOutput: Number(corporateKpiForm.targetOutput),
          weight: Number(corporateKpiForm.weight),
          fiscalYearId: corporateKpiForm.fiscalYearId,
          owningDepartmentId: null,
          applicabilityScope: "SelectedDepartments",
          applicableDepartmentIds,
          responsibleUserIds: corporateKpiForm.responsibleUserIds,
          useCanonicalFinancialValues: corporateKpiForm.useCanonicalFinancialValues,
          aggregationMode: corporateKpiForm.useCanonicalFinancialValues
            ? "SharedOutcome"
            : corporateKpiForm.aggregationMode,
          keyStrategicActionId: corporateKpiForm.keyStrategicActionId,
          autoExpandDepartments: corporateInitiativesDraft.length === 0
        })
      });
      if (createdCorporate?.id) {
        for (const initiative of corporateInitiativesDraft) {
          await apiJson(`/api/kpis/corporate/${createdCorporate.id}/initiatives`, {
            method: "POST",
            body: JSON.stringify({
              title: initiative.childKpiTitle,
              details: initiative.details || undefined,
              sortOrder: initiative.sortOrder
            })
          });
        }
        for (const risk of corporateRisksDraft) {
          await apiJson(`/api/kpis/corporate/${createdCorporate.id}/risks`, {
            method: "POST",
            body: JSON.stringify({
              title: risk.title,
              details: risk.details || undefined,
              sortOrder: risk.sortOrder
            })
          });
        }
      }
      setActiveModal(null);
      setCorporateKpiForm(() => defaultCorporateKpiForm());
      setCreateCorporateTab("details");
      setCorporateInitiativesDraft([]);
      resetInitiativeDraftForm();
      setCorporateRisksDraft([]);
      resetRiskDraftForm();
      await loadData();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingCorporateKpi(false);
    }
  };

  const toggleCorpKpiResponsibleUser = (id: string) => {
    setCorporateKpiForm((prev) => {
      const s = new Set(prev.responsibleUserIds);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return { ...prev, responsibleUserIds: [...s] };
    });
  };

  const selectAllResponsibilityUsers = () => {
    setCorporateKpiForm((prev) => ({
      ...prev,
      responsibleUserIds: userOptions.map((u) => u.id)
    }));
  };

  const addResponsibilityUsersInDepartment = (deptId: string) => {
    const g = userOptionsByHomeDept.find((x) => x.deptId === deptId);
    if (!g) return;
    setCorporateKpiForm((prev) => {
      const s = new Set(prev.responsibleUserIds);
      for (const u of g.users) s.add(u.id);
      return { ...prev, responsibleUserIds: [...s] };
    });
  };

  const clearResponsibilityUsers = () => {
    setCorporateKpiForm((prev) => ({ ...prev, responsibleUserIds: [] }));
  };

  const removeEntity = (entity: EntityKey, id: string, label: string) => {
    setDeleteTarget({ entity, id, label });
    setActiveModal("confirm-delete");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await runMutation(async () => {
      await apiJson(`/api/ref/${deleteTarget.entity}/${deleteTarget.id}`, { method: "DELETE" });
      setActiveModal(null);
      setDeleteTarget(null);
    });
  };

  const openEditGoalModal = (goal: Goal) => {
    setEditGoalForm({
      id: goal.id,
      title: goal.title,
      strategicPeriodId: goal.strategicPeriodId,
      fiscalYearId: goal.fiscalYearId
    });
    setActiveModal("edit-goal");
  };

  const openEditObjectiveModal = (objective: StrategicObjective) => {
    setEditObjectiveForm({ id: objective.id, title: objective.title, goalId: objective.goalId });
    setActiveModal("edit-objective");
  };

  const openEditOutcomeModal = (outcome: StrategicOutcome) => {
    setEditOutcomeForm({
      id: outcome.id,
      title: outcome.title,
      strategicObjectiveId: outcome.strategicObjectiveId
    });
    setActiveModal("edit-outcome");
  };

  const openEditActionModal = (action: KeyStrategicAction) => {
    setEditActionForm({ id: action.id, title: action.title, strategicOutcomeId: action.strategicOutcomeId });
    setActiveModal("edit-action");
  };

  const openEditKpiModal = (kpi: StrategicKpi) => {
    setEditKpiForm({
      id: kpi.id,
      title: kpi.title,
      timeframe: kpi.timeframe ?? "",
      keyStrategicActionId: kpi.keyStrategicActionId,
      fiscalYearId: kpi.fiscalYearId
    });
    setActiveModal("edit-kpi");
  };

  const hierarchyRows = useMemo(
    () =>
      goals.map((goal) => {
        const linkedObjectives = objectives.filter((objective) => objective.goalId === goal.id);
        return {
          goal,
          objectiveRows: linkedObjectives.map((objective) => {
            const linkedOutcomes = outcomes.filter((outcome) => outcome.strategicObjectiveId === objective.id);
            return {
              objective,
              outcomeRows: linkedOutcomes.map((outcome) => {
                const linkedActions = actions.filter((action) => action.strategicOutcomeId === outcome.id);
                return {
                  outcome,
                  actionRows: linkedActions.map((action) => ({
                    action,
                    kpis: kpis.filter((k) => k.keyStrategicActionId === action.id)
                  }))
                };
              })
            };
          })
        };
      }),
    [goals, objectives, outcomes, actions, kpis]
  );

  const expandOverviewAll = useCallback(() => {
    setTreeOpen({
      goals: new Set(goals.map((g) => g.id)),
      objectives: new Set(objectives.map((o) => o.id)),
      outcomes: new Set(outcomes.map((o) => o.id)),
      actions: new Set(actions.map((a) => a.id))
    });
  }, [goals, objectives, outcomes, actions]);

  const collapseOverviewAll = useCallback(() => {
    setTreeOpen({
      goals: new Set(),
      objectives: new Set(),
      outcomes: new Set(),
      actions: new Set()
    });
  }, []);

  const toggleTree = useCallback(
    (kind: "goals" | "objectives" | "outcomes" | "actions", id: string) => {
      setTreeOpen((prev) => {
        const next = new Set(prev[kind]);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { ...prev, [kind]: next };
      });
    },
    []
  );

  const toggleKpiLine = useCallback((id: string) => {
    setKpiLineExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const expandAllKpiLines = useCallback(() => {
    setKpiLineExpanded(new Set(kpis.map((k) => k.id)));
  }, [kpis]);

  const collapseAllKpiLines = useCallback(() => {
    setKpiLineExpanded(new Set());
  }, []);

  return (
    <section
      className={
        variant === "page"
          ? `${styles.root} space-y-5`
          : `${styles.root} ${styles.rootEmbedded} rounded-xl border border-slate-200 bg-white p-4 shadow-sm`
      }
      style={{ color: "#0f172a" }}
    >
      {variant === "page" ? (
        <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">Corporate Strategy Hierarchy</h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                Goal → Strategic Objective → Strategic Outcome → Key Strategic Action → Specific Activities → KPI lines
                (+ Timeframe). Parent-child mapping is enforced at every level.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-900">
              Plan stage
            </span>
          </div>
        </header>
      ) : (
        <div className="mb-1">
          <h2 className="text-sm font-semibold text-indigo-950">Strategy hierarchy</h2>
          <p className="text-xs text-slate-700">Goal through KPI lines and timeframe, in order.</p>
        </div>
      )}

      {error ? (
        <div
          className="pointer-events-auto fixed right-3 top-3 z-[200] max-w-sm rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 shadow-lg sm:right-4 sm:top-4"
          role="status"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="pr-1 leading-snug">{error}</p>
            <button
              type="button"
              onClick={() => setError(null)}
              className="shrink-0 rounded border border-rose-300 px-1.5 text-xs text-rose-800 hover:bg-rose-100"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={
          variant === "page"
            ? `${styles.panel} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`
            : `${styles.panel} overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm`
        }
      >
        <div
          className={`${styles.tabList} flex flex-wrap gap-1 border-b border-slate-200 bg-slate-100/50 px-1.5 pt-1.5`}
          role="tablist"
          aria-label="Strategy hierarchy sections"
        >
          {(
            [
              { id: "overview" as const, label: "Overview" },
              { id: "goal" as const, label: "1. Goals" },
              { id: "outcome" as const, label: "2. Strategic Outcomes" },
              { id: "objective" as const, label: "3. Strategic Objectives" },
              { id: "action" as const, label: "4. Key Strategic actions" },
              { id: "kpi" as const, label: "5. Specific activities · KPIs · Timeframe" }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={
                activeTab === t.id
                  ? "mb-0 rounded-t-lg border border-b-0 border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-950 shadow-sm"
                  : "mb-0 rounded-t-lg border border-transparent px-3 py-2 text-xs font-medium text-slate-800 hover:bg-white hover:text-slate-950"
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-3 pt-2" role="tabpanel">
          {activeTab === "overview" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={expandOverviewAll}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-slate-50"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={collapseOverviewAll}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-slate-50"
                >
                  Collapse all
                </button>
                <p className="text-xs text-slate-700">Read-only map. Use other tabs to add or change records.</p>
              </div>
              <div className="max-h-[min(65vh,520px)] overflow-auto rounded-xl border border-slate-200 bg-white p-2.5 text-sm">
                {hierarchyRows.length === 0 ? (
                  <p className="p-2 text-xs text-slate-600">No goals yet. Open the Goal tab to create a goal.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {hierarchyRows.map((goalRow) => {
                      const gOpen = treeOpen.goals.has(goalRow.goal.id);
                      return (
                        <li
                          key={goalRow.goal.id}
                          className={`rounded-lg p-2.5 ${HIERARCHY_STYLES.goal}`}
                        >
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-800 shadow-sm hover:bg-white hover:text-slate-900"
                              onClick={() => toggleTree("goals", goalRow.goal.id)}
                              aria-label={gOpen ? "Collapse goal" : "Expand goal"}
                            >
                              {gOpen ? "▼" : "▶"}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-2">
                                <LevelDot kind="goal" />
                                <p className="font-medium leading-snug text-slate-900">
                                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-900">Goal</span>
                                  <span className="text-slate-600"> (FY {goalRow.goal.fiscalYear?.year ?? "N/A"})</span>
                                  <br />
                                  {goalRow.goal.title}
                                </p>
                              </div>
                              {gOpen && (
                                <ul className="mt-2 space-y-2 border-l-2 border-emerald-200/70 pl-3">
                                  {goalRow.objectiveRows.length === 0 ? (
                                    <li className="text-xs text-slate-600">No strategic objectives.</li>
                                  ) : (
                                    goalRow.objectiveRows.map((objectiveRow) => {
                                      const oOpen = treeOpen.objectives.has(objectiveRow.objective.id);
                                      return (
                                        <li
                                          key={objectiveRow.objective.id}
                                          className={`rounded-lg p-2 ${HIERARCHY_STYLES.objective}`}
                                        >
                                          <div className="flex items-start gap-2">
                                            <button
                                              type="button"
                                              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-sky-200 bg-white text-slate-800 hover:text-slate-900"
                                              onClick={() => toggleTree("objectives", objectiveRow.objective.id)}
                                              aria-label={oOpen ? "Collapse strategic objective" : "Expand strategic objective"}
                                            >
                                              {oOpen ? "▼" : "▶"}
                                            </button>
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-start gap-2">
                                                <LevelDot kind="objective" />
                                                <p className="text-sm font-medium leading-snug text-sky-950">
                                                  <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-900">
                                                    Strategic objective
                                                  </span>
                                                  <br />
                                                  {objectiveRow.objective.title}
                                                </p>
                                              </div>
                                              {oOpen && (
                                                <ul className="mt-2 space-y-2 border-l-2 border-sky-200/70 pl-3">
                                                  {objectiveRow.outcomeRows.length === 0 ? (
                                                    <li className="text-xs text-sky-900">No strategic outcomes.</li>
                                                  ) : (
                                                    objectiveRow.outcomeRows.map((outcomeRow) => {
                                                      const uOpen = treeOpen.outcomes.has(outcomeRow.outcome.id);
                                                      return (
                                                        <li
                                                          key={outcomeRow.outcome.id}
                                                          className={`rounded-lg p-2 ${HIERARCHY_STYLES.outcome}`}
                                                        >
                                                          <div className="flex items-start gap-2">
                                                            <button
                                                              type="button"
                                                              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-violet-200 bg-white text-slate-800 hover:text-slate-900"
                                                              onClick={() => toggleTree("outcomes", outcomeRow.outcome.id)}
                                                              aria-label={uOpen ? "Collapse strategic outcome" : "Expand strategic outcome"}
                                                            >
                                                              {uOpen ? "▼" : "▶"}
                                                            </button>
                                                            <div className="min-w-0 flex-1">
                                                              <div className="flex items-start gap-2">
                                                                <LevelDot kind="outcome" />
                                                                <p className="text-sm font-medium leading-snug text-violet-950">
                                                                  <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-900">
                                                                    Strategic outcome
                                                                  </span>
                                                                  <br />
                                                                  {outcomeRow.outcome.title}
                                                                </p>
                                                              </div>
                                                              {uOpen && (
                                                                <ul className="mt-2 space-y-2 border-l-2 border-violet-200/70 pl-3">
                                                                  {outcomeRow.actionRows.length === 0 ? (
                                                                    <li className="text-xs text-violet-900">No key strategic actions.</li>
                                                                  ) : (
                                                                    outcomeRow.actionRows.map((actionRow) => {
                                                                      const aOpen = treeOpen.actions.has(actionRow.action.id);
                                                                      return (
                                                                        <li
                                                                          key={actionRow.action.id}
                                                                          className={`rounded-lg p-2 ${HIERARCHY_STYLES.action}`}
                                                                        >
                                                                          <div className="flex items-start gap-2">
                                                                            <button
                                                                              type="button"
                                                                              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-cyan-200 bg-white text-slate-800 hover:text-slate-900"
                                                                              onClick={() => toggleTree("actions", actionRow.action.id)}
                                                                              aria-label={
                                                                                aOpen
                                                                                  ? "Collapse key strategic action"
                                                                                  : "Expand key strategic action"
                                                                              }
                                                                            >
                                                                              {aOpen ? "▼" : "▶"}
                                                                            </button>
                                                                            <div className="min-w-0 flex-1">
                                                                              <div className="flex items-start gap-2">
                                                                                <LevelDot kind="action" />
                                                                                <p className="text-sm font-medium leading-snug text-cyan-950">
                                                                                  <span className="text-[11px] font-semibold uppercase tracking-wide text-cyan-950">
                                                                                    Key strategic action
                                                                                  </span>
                                                                                  <br />
                                                                                  {actionRow.action.title}
                                                                                </p>
                                                                              </div>
                                                                              {aOpen && (
                                                                                <ul className="mt-2 space-y-1.5 pl-1">
                                                                                  {actionRow.kpis.length === 0 ? (
                                                                                    <li
                                                                                      className={`rounded-md px-2 py-1.5 text-xs text-slate-600 ${HIERARCHY_STYLES.kpi}`}
                                                                                    >
                                                                                      <span className="font-medium text-amber-950">Corporate KPI:</span>{" "}
                                                                                      (none for this action)
                                                                                    </li>
                                                                                  ) : (
                                                                                    actionRow.kpis.map((k) => (
                                                                                      <li
                                                                                        key={k.id}
                                                                                        className={`flex gap-2 rounded-md px-2.5 py-2 text-xs leading-relaxed text-amber-950 ${HIERARCHY_STYLES.kpi}`}
                                                                                      >
                                                                                        <span
                                                                                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ring-1 ${DOT.kpi}`}
                                                                                          aria-hidden
                                                                                        />
                                                                                        <span>
                                                                                          <span className="font-semibold text-amber-950">Corporate KPI</span>
                                                                                          <span className="text-slate-600"> (FY {k.fiscalYear?.year ?? "N/A"})</span>
                                                                                          <br />
                                                                                          {k.title}
                                                                                        </span>
                                                                                      </li>
                                                                                    ))
                                                                                  )}
                                                                                </ul>
                                                                              )}
                                                                            </div>
                                                                          </div>
                                                                        </li>
                                                                      );
                                                                    })
                                                                  )}
                                                                </ul>
                                                              )}
                                                            </div>
                                                          </div>
                                                        </li>
                                                      );
                                                    })
                                                  )}
                                                </ul>
                                              )}
                                            </div>
                                          </div>
                                        </li>
                                      );
                                    })
                                  )}
                                </ul>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}

          {activeTab === "goal" && (
            <div className="p-0.5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal("create-goal")}
                  className="rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-emerald-500 hover:to-emerald-600"
                >
                  Create goal
                </button>
                <span className="text-xs text-slate-600">1 — Highest</span>
              </div>
              <ul className="max-h-[min(50vh,360px)] space-y-2.5 overflow-auto pr-0.5 text-sm">
                {goals.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">No goals.</li>
                ) : (
                  goals.map((x, i) => (
                    <li
                      key={x.id}
                      className={`flex items-start justify-between gap-3 rounded-lg p-2.5 ${HIERARCHY_STYLES.goal}`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600/10 text-[11px] font-bold text-emerald-800">
                          {i + 1}
                        </span>
                        <span className="min-w-0 break-words leading-snug text-slate-900">
                          <span className="text-xs font-semibold text-emerald-900">Goal</span>
                          <span className="text-slate-600"> (FY {x.fiscalYear?.year ?? "N/A"})</span>
                          <br />
                          {x.title}
                        </span>
                      </div>
                      <span className="flex shrink-0 gap-2 text-xs">
                        <button
                          type="button"
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                          onClick={() => openEditGoalModal(x)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-100"
                          onClick={() => void removeEntity("goals", x.id, x.title)}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {activeTab === "objective" && (
            <div className="p-0.5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal("create-objective")}
                  className="rounded-lg bg-gradient-to-r from-sky-600 to-sky-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-sky-500 hover:to-sky-600"
                >
                  Create strategic objective
                </button>
              </div>
              <ul className="max-h-[min(50vh,360px)] space-y-2.5 overflow-auto pr-0.5 text-sm">
                {objectives.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">No strategic objectives.</li>
                ) : (
                  objectives.map((x, i) => (
                    <li
                      key={x.id}
                      className={`flex items-start justify-between gap-3 rounded-lg p-2.5 ${HIERARCHY_STYLES.objective}`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600/10 text-[11px] font-bold text-sky-900">
                          {i + 1}
                        </span>
                        <span className="min-w-0 break-words leading-snug text-sky-950">
                          <span className="text-xs font-semibold text-sky-900">Strategic objective</span>
                          <br />
                          {x.title}
                        </span>
                      </div>
                      <span className="flex shrink-0 gap-2 text-xs">
                        <button
                          type="button"
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                          onClick={() => openEditObjectiveModal(x)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-100"
                          onClick={() => void removeEntity("strategic-objectives", x.id, x.title)}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {activeTab === "outcome" && (
            <div className="p-0.5">
              <div className="mb-3">
                <button
                  type="button"
                  onClick={() => setActiveModal("create-outcome")}
                  className="rounded-lg bg-gradient-to-r from-violet-600 to-violet-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-violet-500 hover:to-violet-600"
                >
                  Create strategic outcome
                </button>
              </div>
              <ul className="max-h-[min(50vh,360px)] space-y-2.5 overflow-auto pr-0.5 text-sm">
                {outcomes.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">No strategic outcomes.</li>
                ) : (
                  outcomes.map((x, i) => (
                    <li
                      key={x.id}
                      className={`flex items-start justify-between gap-3 rounded-lg p-2.5 ${HIERARCHY_STYLES.outcome}`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600/10 text-[11px] font-bold text-violet-900">
                          {i + 1}
                        </span>
                        <span className="min-w-0 break-words leading-snug text-violet-950">
                          <span className="text-xs font-semibold text-violet-900">Strategic outcome</span>
                          <br />
                          {x.title}
                        </span>
                      </div>
                      <span className="flex shrink-0 gap-2 text-xs">
                        <button
                          type="button"
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                          onClick={() => openEditOutcomeModal(x)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-100"
                          onClick={() => void removeEntity("strategic-outcomes", x.id, x.title)}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {activeTab === "action" && (
            <div className="p-0.5">
              <div className="mb-3">
                <button
                  type="button"
                  onClick={() => setActiveModal("create-action")}
                  className="rounded-lg bg-gradient-to-r from-cyan-700 to-cyan-800 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-cyan-600 hover:to-cyan-700"
                >
                  Create key strategic action
                </button>
              </div>
              <ul className="max-h-[min(50vh,360px)] space-y-2.5 overflow-auto pr-0.5 text-sm">
                {actions.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">No key strategic actions.</li>
                ) : (
                  actions.map((x, i) => (
                    <li
                      key={x.id}
                      className={`flex items-start justify-between gap-3 rounded-lg p-2.5 ${HIERARCHY_STYLES.action}`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-700/10 text-[11px] font-bold text-cyan-950">
                          {i + 1}
                        </span>
                        <span className="min-w-0 break-words leading-snug text-cyan-950">
                          <span className="text-xs font-semibold text-cyan-950">Key strategic action</span>
                          <br />
                          {x.title}
                        </span>
                      </div>
                      <span className="flex shrink-0 gap-2 text-xs">
                        <button
                          type="button"
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                          onClick={() => openEditActionModal(x)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-100"
                          onClick={() => void removeEntity("key-strategic-actions", x.id, x.title)}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {activeTab === "kpi" && (
            <div className="p-0.5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateCorporateKpi()}
                  className="rounded-lg bg-gradient-to-r from-amber-600 to-amber-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-amber-500 hover:to-amber-600"
                >
                  Create corporate KPI
                </button>
                <span className="text-xs text-slate-600">
                  Same form as Setup Hub — creates the BSC catalog row and a hierarchy line under the selected action.
                </span>
                {kpis.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={expandAllKpiLines}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
                    >
                      Expand all rows
                    </button>
                    <button
                      type="button"
                      onClick={collapseAllKpiLines}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Collapse all rows
                    </button>
                  </>
                )}
              </div>
              <p className="mb-2 text-xs text-slate-600">Use the row control to show or hide the full KPI text and linked action. Long lists stay easier to scan when collapsed.</p>
              <ul className="max-h-[min(60vh,560px)] space-y-3.5 overflow-auto pr-0.5 text-sm">
                {kpis.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">No corporate KPIs linked in the hierarchy yet.</li>
                ) : (
                  kpis.map((x) => {
                    const lineOpen = kpiLineExpanded.has(x.id);
                    const linkedBsc = Boolean(x.corporateKpiId);
                    return (
                      <li
                        key={x.id}
                        className={`rounded-xl p-3 shadow-sm ${HIERARCHY_STYLES.kpi}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleKpiLine(x.id)}
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-950 shadow-sm hover:bg-amber-50"
                            aria-expanded={lineOpen}
                            aria-label={lineOpen ? "Collapse row" : "Expand row"}
                          >
                            {lineOpen ? "▼" : "▶"}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={
                                lineOpen
                                  ? "text-sm font-medium leading-relaxed text-amber-950"
                                  : "line-clamp-2 text-sm font-medium leading-snug text-amber-950"
                              }
                            >
                              {x.title}
                              {linkedBsc ? (
                                <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  BSC catalog
                                </span>
                              ) : null}
                            </p>
                            {lineOpen && (
                              <div className="mt-2 space-y-1.5 border-t border-amber-200 pt-2 text-xs text-slate-800">
                                <p>
                                  <span className="font-semibold text-amber-950">Key strategic action</span>
                                  <br />
                                  <span className="text-slate-800">{x.keyStrategicAction?.title ?? "—"}</span>
                                </p>
                                <p>
                                  <span className="font-semibold text-amber-950">Fiscal year</span>{" "}
                                  <span className="tabular-nums text-slate-800">FY {x.fiscalYear?.year ?? "N/A"}</span>
                                </p>
                                {linkedBsc && x.corporateKpi && x.corporateKpiId ? (
                                  <p>
                                    <span className="font-semibold text-amber-950">Corporate BSC</span>{" "}
                                    <Link className="text-sky-800 underline" href="/corporate-scorecard">
                                      {x.corporateKpi.title}
                                    </Link>{" "}
                                    — manage in{" "}
                                    <Link
                                      className="text-sky-800 underline"
                                      href={`/setup?editKpi=${encodeURIComponent(x.corporateKpiId)}`}
                                    >
                                      Setup Hub
                                    </Link>
                                  </p>
                                ) : null}
                              </div>
                            )}
                            {!lineOpen && (
                              <p className="mt-1 text-[11px] text-slate-700">
                                FY {x.fiscalYear?.year ?? "N/A"}
                                {x.timeframe ? ` · ${x.timeframe}` : ""}
                                {" · tap ▶ for action and full text"}
                              </p>
                            )}
                          </div>
                          <span className="flex shrink-0 flex-col gap-1.5 sm:flex-row sm:items-start">
                            {linkedBsc && x.corporateKpiId ? (
                              <Link
                                href={`/setup?editKpi=${encodeURIComponent(x.corporateKpiId)}`}
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-center text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                              >
                                Edit in Setup Hub
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                                onClick={() => openEditKpiModal(x)}
                              >
                                Edit
                              </button>
                            )}
                            {linkedBsc ? (
                              <span className="px-0.5 text-[10px] text-slate-500" title="Delete the corporate KPI in Setup Hub to remove this line.">
                                Use Setup Hub to delete
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
                                onClick={() => void removeEntity("strategic-kpis", x.id, x.title)}
                              >
                                Delete
                              </button>
                            )}
                          </span>
                        </div>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={activeModal === "create-goal"}
        title="Create Goal"
        subtitle="Create a goal for a strategic period and a specific fiscal year. Lower levels inherit this scope."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson("/api/ref/goals", { method: "POST", body: JSON.stringify(goalForm) });
              setGoalForm((prev) => ({ ...prev, title: "" }));
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Goal title"
            value={goalForm.title}
            onChange={(e) => setGoalForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={goalForm.strategicPeriodId}
            onChange={(e) => {
              const sp = e.target.value;
              const inPeriod = fiscalYears.filter((f) => f.strategicPeriodId === sp);
              setGoalForm((prev) => ({
                ...prev,
                strategicPeriodId: sp,
                fiscalYearId: inPeriod[0]?.id ?? ""
              }));
            }}
            required
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.startYear}-{p.endYear})
              </option>
            ))}
          </select>
          <label className="text-sm text-slate-700">
            <span className="mb-1 block">Fiscal year (must belong to the selected period)</span>
            <select
              className="w-full rounded border border-slate-300 px-3 py-2"
              value={goalForm.fiscalYearId}
              onChange={(e) => setGoalForm((prev) => ({ ...prev, fiscalYearId: e.target.value }))}
              required
            >
              {fiscalYears
                .filter((f) => f.strategicPeriodId === goalForm.strategicPeriodId)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    FY {f.year}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="rounded bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            disabled={busy || periods.length === 0 || !goalForm.fiscalYearId}
          >
            {busy ? "Saving..." : "Create goal"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "create-objective"}
        title="Create Strategic Objective"
        subtitle="Create an objective and link it to a goal."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson("/api/ref/strategic-objectives", { method: "POST", body: JSON.stringify(objectiveForm) });
              setObjectiveForm((prev) => ({ ...prev, title: "" }));
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Strategic objective title"
            value={objectiveForm.title}
            onChange={(e) => setObjectiveForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select className="rounded border border-slate-300 px-3 py-2" value={objectiveForm.goalId} onChange={(e) => setObjectiveForm((prev) => ({ ...prev, goalId: e.target.value }))} required>
            {goals.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy || goals.length === 0}>
            {busy ? "Saving..." : "Create objective"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "create-outcome"}
        title="Create Strategic Outcome"
        subtitle="Create an outcome and link it to a strategic objective."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson("/api/ref/strategic-outcomes", { method: "POST", body: JSON.stringify(outcomeForm) });
              setOutcomeForm((prev) => ({ ...prev, title: "" }));
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Strategic outcome title"
            value={outcomeForm.title}
            onChange={(e) => setOutcomeForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select className="rounded border border-slate-300 px-3 py-2" value={outcomeForm.strategicObjectiveId} onChange={(e) => setOutcomeForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))} required>
            {objectives.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-violet-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy || objectives.length === 0}>
            {busy ? "Saving..." : "Create outcome"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "create-action"}
        title="Create Key Strategic Action"
        subtitle="Create an action and link it to a strategic outcome."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson("/api/ref/key-strategic-actions", { method: "POST", body: JSON.stringify(actionForm) });
              setActionForm((prev) => ({ ...prev, title: "" }));
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Key strategic action title"
            value={actionForm.title}
            onChange={(e) => setActionForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select className="rounded border border-slate-300 px-3 py-2" value={actionForm.strategicOutcomeId} onChange={(e) => setActionForm((prev) => ({ ...prev, strategicOutcomeId: e.target.value }))} required>
            {outcomes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-cyan-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy || outcomes.length === 0}>
            {busy ? "Saving..." : "Create action"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "create-corporate-kpi"}
        title="Create corporate KPI"
        subtitle="Fiscal year, strategic objective, and key action align the BSC line with the strategy tree. The performance indicator field is the KPI name."
        onClose={() => setActiveModal(null)}
        size="lg"
      >
        {!hierarchyDataLoaded ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700" role="status">
            Loading form options (fiscal years, objectives, key actions)…
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
              {(
                [
                  { id: "details" as const, label: "KPI details" },
                  { id: "initiatives" as const, label: `Initiatives (${corporateInitiativesDraft.length})` },
                  { id: "risks" as const, label: `Risks (${corporateRisksDraft.length})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCreateCorporateTab(tab.id)}
                  className={
                    createCorporateTab === tab.id
                      ? "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 shadow-sm"
                      : "rounded-md border border-transparent px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-white"
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {createCorporateTab === "details" ? (
              <CorporateKpiForm
                value={corporateKpiForm}
                onChange={(patch) => {
                  setCorporateKpiForm((prev) => {
                    const next = { ...prev, ...patch };
                    if (patch.fiscalYearId !== undefined && patch.fiscalYearId !== prev.fiscalYearId) {
                      next.strategicObjectiveId = "";
                      next.strategicObjective = "";
                      next.keyStrategicActionId = "";
                    }
                    if (patch.strategicObjectiveId !== undefined) {
                      const so = strategicObjectivesForSelectedFiscalYear.find((s) => s.id === patch.strategicObjectiveId);
                      if (so) {
                        next.strategicObjective = so.title;
                      } else if (!patch.strategicObjectiveId) {
                        next.strategicObjective = "";
                      }
                      if (patch.strategicObjectiveId !== prev.strategicObjectiveId) {
                        next.keyStrategicActionId = "";
                      }
                    }
                    return next;
                  });
                }}
                fys={fiscalYears}
                actions={actionsForSelectedFiscalYear}
                keyActionMode="required"
                onSubmit={submitCorporateKpi}
                saving={savingCorporateKpi}
                submitLabel="Create corporate KPI"
                onOpenResponsibilityModal={() => setAuxStackModal("kpi-responsibility")}
                responsibilityLayout="modal"
                onRequestHierarchyView={() => setAuxStackModal("hierarchy-kpi-path")}
                usersForResponsibility={userOptions}
                strategyHierarchyMode
                strategicObjectives={strategicObjectivesForSelectedFiscalYear}
                actionsWithStrategicObjective={actionsWithStrategicObjectiveForSelectedFiscalYear}
                disabled={actions.length === 0}
                blankInitialDropdowns
              />
            ) : null}
            {createCorporateTab === "initiatives" ? (
              <div className="space-y-3">
                <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
                  The main KPI is treated as the parent KPI. Add initiatives below as child KPI entries.
                </p>
                <form onSubmit={saveInitiativeDraft} className="grid gap-3 rounded-lg border border-slate-200 p-3">
                  <h4 className="text-sm font-semibold text-slate-900">{initiativeDraftForm.id ? "Edit initiative draft" : "Add initiative draft"}</h4>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Child KPI initiative</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      value={initiativeDraftForm.childKpiTitle}
                      onChange={(e) => setInitiativeDraftForm((prev) => ({ ...prev, childKpiTitle: e.target.value }))}
                      required
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Details</span>
                    <textarea
                      className="min-h-20 w-full rounded-md border border-slate-300 px-3 py-2"
                      value={initiativeDraftForm.details}
                      onChange={(e) => setInitiativeDraftForm((prev) => ({ ...prev, details: e.target.value }))}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Initiative weight (%)</span>
                    <input
                      type="number"
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      value={initiativeDraftForm.sortOrder}
                      onChange={(e) => setInitiativeDraftForm((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))}
                    />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white">
                      {initiativeDraftForm.id ? "Save initiative" : "Add initiative"}
                    </button>
                    {initiativeDraftForm.id ? (
                      <button
                        type="button"
                        onClick={resetInitiativeDraftForm}
                        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                      >
                        Cancel edit
                      </button>
                    ) : null}
                  </div>
                </form>
                <div className="space-y-3">
                  {corporateInitiativesDraft.length === 0 ? (
                    <p className="text-sm text-slate-500">No initiatives added yet.</p>
                  ) : (
                    corporateInitiativesDraft
                      .slice()
                      .sort((a, b) => a.sortOrder - b.sortOrder || a.childKpiTitle.localeCompare(b.childKpiTitle))
                      .map((row) => (
                        <div key={row.id} className="rounded-md border border-slate-100 bg-slate-50 p-2">
                          <p className="font-medium text-slate-900">{row.childKpiTitle}</p>
                          {row.details ? <p className="mt-1 text-sm text-slate-600">{row.details}</p> : null}
                          <p className="mt-1 text-xs text-slate-500">Initiative weight: {row.sortOrder}%</p>
                          <div className="mt-1 flex gap-2">
                            <button
                              type="button"
                              onClick={() => editInitiativeDraft(row.id)}
                              className="text-xs font-medium text-slate-700 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteInitiativeDraft(row.id)}
                              className="text-xs font-medium text-rose-700 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            ) : null}
            {createCorporateTab === "risks" ? (
              <div className="space-y-3">
                <form onSubmit={saveRiskDraft} className="grid gap-3 rounded-lg border border-slate-200 p-3">
                  <h4 className="text-sm font-semibold text-slate-900">{riskDraftForm.id ? "Edit risk draft" : "Add risk draft"}</h4>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Title</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      value={riskDraftForm.title}
                      onChange={(e) => setRiskDraftForm((prev) => ({ ...prev, title: e.target.value }))}
                      required
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Details</span>
                    <textarea
                      className="min-h-20 w-full rounded-md border border-slate-300 px-3 py-2"
                      value={riskDraftForm.details}
                      onChange={(e) => setRiskDraftForm((prev) => ({ ...prev, details: e.target.value }))}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Sort order</span>
                    <input
                      type="number"
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      value={riskDraftForm.sortOrder}
                      onChange={(e) => setRiskDraftForm((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))}
                    />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white">
                      {riskDraftForm.id ? "Save risk" : "Add risk"}
                    </button>
                    {riskDraftForm.id ? (
                      <button
                        type="button"
                        onClick={resetRiskDraftForm}
                        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                      >
                        Cancel edit
                      </button>
                    ) : null}
                  </div>
                </form>
                <div className="space-y-2">
                  {corporateRisksDraft.length === 0 ? (
                    <p className="text-sm text-slate-500">No risks added yet.</p>
                  ) : (
                    corporateRisksDraft
                      .slice()
                      .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
                      .map((row) => (
                        <div key={row.id} className="rounded-lg border border-slate-200 p-3">
                          <p className="font-medium text-slate-900">{row.title}</p>
                          {row.details ? <p className="mt-1 text-sm text-slate-600">{row.details}</p> : null}
                          <p className="mt-1 text-xs text-slate-500">Sort order: {row.sortOrder}</p>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => editRiskDraft(row.id)}
                              className="text-xs font-medium text-slate-700 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteRiskDraft(row.id)}
                              className="text-xs font-medium text-rose-700 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      {auxStackModal === "hierarchy-kpi-path" ? (
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setAuxStackModal(null)}
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Plan chain"
          >
            <h3 className="text-lg font-semibold text-slate-900">Plan chain (steps 1–4)</h3>
            <p className="mt-1 text-sm text-slate-600">Aligned line from the strategy tree to this KPI.</p>
            {kpiPathChain ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-800">
                <li className="rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-2">
                  <span className="text-xs font-semibold uppercase text-emerald-900">1. Goal</span>
                  <p className="mt-0.5 font-medium">{kpiPathChain.goal.title}</p>
                </li>
                <li className="rounded-md border border-sky-200 bg-sky-50/80 px-3 py-2">
                  <span className="text-xs font-semibold uppercase text-sky-900">2. Strategic objective</span>
                  <p className="mt-0.5 font-medium">{kpiPathChain.objective.title}</p>
                </li>
                <li className="rounded-md border border-violet-200 bg-violet-50/80 px-3 py-2">
                  <span className="text-xs font-semibold uppercase text-violet-900">3. Strategic outcome</span>
                  <p className="mt-0.5 font-medium">{kpiPathChain.outcome.title}</p>
                </li>
                <li className="rounded-md border border-cyan-200 bg-cyan-50/80 px-3 py-2">
                  <span className="text-xs font-semibold uppercase text-cyan-900">4. Key strategic action</span>
                  <p className="mt-0.5 font-medium">{kpiPathChain.action.title}</p>
                </li>
              </ol>
            ) : (
              <p className="mt-3 text-sm text-amber-800">No chain available yet. Select a key strategic action in the form.</p>
            )}
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setAuxStackModal(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {auxStackModal === "kpi-responsibility" ? (
        <div
          className="fixed inset-0 z-[170] flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setAuxStackModal(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Responsibility"
          >
            <div className="border-b border-slate-200 px-5 py-3">
              <h3 className="text-lg font-semibold text-slate-900">Responsible users</h3>
              <p className="text-sm text-slate-600">Grouped by home department (from user admin). Optional.</p>
            </div>
            <div className="max-h-[calc(85vh-10rem)] overflow-y-auto px-5 py-3">
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={selectAllResponsibilityUsers}
                  className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  Select all users
                </button>
                <button
                  type="button"
                  onClick={clearResponsibilityUsers}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Clear selection
                </button>
              </div>
              {userOptionsByHomeDept.map((g) => (
                <div key={g.deptId || "none"} className="mb-4 border-b border-slate-100 pb-3 last:mb-0 last:border-0 last:pb-0">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-800">{g.name}</span>
                    <button
                      type="button"
                      onClick={() => addResponsibilityUsersInDepartment(g.deptId)}
                      className="shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                    >
                      Select all in this org unit
                    </button>
                  </div>
                  <ul className="grid gap-1 sm:grid-cols-2">
                    {g.users.map((u) => {
                      const checked = corporateKpiForm.responsibleUserIds.includes(u.id);
                      return (
                        <li key={u.id}>
                          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCorpKpiResponsibleUser(u.id)}
                            />
                            <span>
                              {u.name} <span className="text-slate-500">· {u.email}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-3 text-sm text-slate-600">
              <span>{corporateKpiForm.responsibleUserIds.length} selected</span>
              <button
                type="button"
                onClick={() => setAuxStackModal(null)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={activeModal === "edit-goal"}
        title="Edit goal"
        subtitle="Update the goal title, strategic period, and fiscal year (they must match)."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson(`/api/ref/goals/${editGoalForm.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: editGoalForm.title.trim(),
                  strategicPeriodId: editGoalForm.strategicPeriodId,
                  fiscalYearId: editGoalForm.fiscalYearId
                })
              });
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editGoalForm.title}
            onChange={(e) => setEditGoalForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editGoalForm.strategicPeriodId}
            onChange={(e) => {
              const sp = e.target.value;
              const inPeriod = fiscalYears.filter((f) => f.strategicPeriodId === sp);
              setEditGoalForm((prev) => ({
                ...prev,
                strategicPeriodId: sp,
                fiscalYearId: inPeriod.some((f) => f.id === prev.fiscalYearId)
                  ? prev.fiscalYearId
                  : inPeriod[0]?.id ?? ""
              }));
            }}
            required
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.startYear}-{p.endYear})
              </option>
            ))}
          </select>
          <label className="text-sm text-slate-700">
            <span className="mb-1 block">Fiscal year</span>
            <select
              className="w-full rounded border border-slate-300 px-3 py-2"
              value={editGoalForm.fiscalYearId}
              onChange={(e) => setEditGoalForm((prev) => ({ ...prev, fiscalYearId: e.target.value }))}
              required
            >
              {fiscalYears
                .filter((f) => f.strategicPeriodId === editGoalForm.strategicPeriodId)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    FY {f.year}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            disabled={busy || !editGoalForm.fiscalYearId}
          >
            {busy ? "Saving..." : "Save changes"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "edit-objective"}
        title="Edit strategic objective"
        subtitle="Update objective title and parent goal."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson(`/api/ref/strategic-objectives/${editObjectiveForm.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: editObjectiveForm.title.trim(),
                  goalId: editObjectiveForm.goalId
                })
              });
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editObjectiveForm.title}
            onChange={(e) => setEditObjectiveForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editObjectiveForm.goalId}
            onChange={(e) => setEditObjectiveForm((prev) => ({ ...prev, goalId: e.target.value }))}
            required
          >
            {goals.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "edit-outcome"}
        title="Edit strategic outcome"
        subtitle="Update outcome title and parent strategic objective."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson(`/api/ref/strategic-outcomes/${editOutcomeForm.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: editOutcomeForm.title.trim(),
                  strategicObjectiveId: editOutcomeForm.strategicObjectiveId
                })
              });
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editOutcomeForm.title}
            onChange={(e) => setEditOutcomeForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editOutcomeForm.strategicObjectiveId}
            onChange={(e) => setEditOutcomeForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))}
            required
          >
            {objectives.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "edit-action"}
        title="Edit key strategic action"
        subtitle="Update action title and parent strategic outcome."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson(`/api/ref/key-strategic-actions/${editActionForm.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: editActionForm.title.trim(),
                  strategicOutcomeId: editActionForm.strategicOutcomeId
                })
              });
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editActionForm.title}
            onChange={(e) => setEditActionForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editActionForm.strategicOutcomeId}
            onChange={(e) => setEditActionForm((prev) => ({ ...prev, strategicOutcomeId: e.target.value }))}
            required
          >
            {outcomes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <button className="rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "edit-kpi"}
        title="Edit strategic KPI"
        subtitle="Update KPI title, timeframe, parent action, and fiscal year."
        onClose={() => setActiveModal(null)}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void runMutation(async () => {
              await apiJson(`/api/ref/strategic-kpis/${editKpiForm.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: editKpiForm.title.trim(),
                  timeframe: editKpiForm.timeframe.trim() || undefined,
                  keyStrategicActionId: editKpiForm.keyStrategicActionId,
                  fiscalYearId: editKpiForm.fiscalYearId
                })
              });
              setActiveModal(null);
            });
          }}
        >
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editKpiForm.title}
            onChange={(e) => setEditKpiForm((prev) => ({ ...prev, title: e.target.value }))}
            required
          />
          <input
            className="rounded border border-slate-300 px-3 py-2"
            value={editKpiForm.timeframe}
            onChange={(e) => setEditKpiForm((prev) => ({ ...prev, timeframe: e.target.value }))}
            placeholder="Timeframe (e.g., Q1 2027, Jul 2026 - Jun 2027)"
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editKpiForm.keyStrategicActionId}
            onChange={(e) => setEditKpiForm((prev) => ({ ...prev, keyStrategicActionId: e.target.value }))}
            required
          >
            {actions.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={editKpiForm.fiscalYearId}
            onChange={(e) => setEditKpiForm((prev) => ({ ...prev, fiscalYearId: e.target.value }))}
            required
          >
            {fiscalYears.map((x) => (
              <option key={x.id} value={x.id}>
                FY {x.year} ({x.startDate} to {x.endDate})
              </option>
            ))}
          </select>
          <button className="rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </form>
      </Modal>

      <Modal
        open={activeModal === "confirm-delete"}
        title="Confirm delete"
        subtitle="This action permanently removes the selected record."
        onClose={() => {
          setActiveModal(null);
          setDeleteTarget(null);
        }}
      >
        <div className="flex flex-col gap-4">
          <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            Delete <span className="font-semibold">{deleteTarget?.label ?? "this record"}</span>? This cannot be
            undone.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={busy}
              className="rounded-md bg-rose-700 px-3 py-2 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-50"
            >
              {busy ? "Deleting..." : "Delete"}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveModal(null);
                setDeleteTarget(null);
              }}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
