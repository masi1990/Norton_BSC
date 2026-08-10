"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import { BalancedCardTabs } from "@/components/BalancedCardTabs";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { CascadeLineIndicators } from "@/components/CascadeIndicators";
import { processOwnerEligible } from "@/lib/cascadePresentation";
import { PlanPerformanceTabs } from "@/components/PlanPerformanceTabs";
import { EvidenceModal } from "@/components/EvidenceModal";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadIndividualCardPdf } from "@/lib/scorecardPdfBuilder";
import { ScorecardPrintHeader } from "@/lib/scorecardPrintHeader";
import { SIGNATURE_SCOPE_LABEL } from "@/lib/signatureScope";
import { IndividualCardSignatureSection } from "@/components/IndividualCardSignatureSection";
import { ScorecardObjectivePinControl } from "@/components/ScorecardObjectivePinControl";
import type { IndividualCardSignatureRecord } from "@/components/DigitalSignaturePad";
import { displayAssignmentRows, isStandaloneKpiGroup } from "@/lib/kpiInitiatives";
import { expectedTotalWeightForTier, formatTierWeightGuide, tierLabel, validateWeightDistributionHardLimits, weightDistributionSignWarning, WEIGHT_TOLERANCE } from "@/lib/staffTierPolicy";
import { MAX_PERCENTAGE_MEASURE_VALUE, rollupInitiativeTargets } from "@/lib/percentageMeasure";
import { compareSrNoThenNo } from "@/lib/srNoSort";
import { performancePlanValueInputClass } from "@/lib/performanceInputStyles";
import {
  ResponsibilitySummary,
  responsibilityForAssignment,
  type ResolvedResponsibility
} from "@/lib/kpiResponsibility";
import { scorecardIdentityCellProps } from "@/lib/scorecardIdentityCell";
import { formatScorecardWeightLabel, type ScorecardFreezeTier } from "@/lib/scorecardTableLayout";
import { useScorecardObjectivePin } from "@/lib/useScorecardObjectivePin";
import { useTableContainerWidth } from "@/lib/useTableContainerWidth";

const objectiveTextClamp = (tier: ScorecardFreezeTier) =>
  tier === "compact" || tier === "minimal" ? "line-clamp-3" : "";

type Me = {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive?: boolean;
  staffScorecardTier?: "TopManagement" | "Middle" | "Normal";
};

type StrategicPeriod = { id: string; name: string; startYear: number; endYear: number };
type Fy = { id: string; year: number; isActive?: boolean; strategicPeriod?: StrategicPeriod };

type UserOption = {
  id: string;
  name: string;
  email?: string;
  department?: { id: string; name: string } | null;
  role?: string | null;
  staffScorecardTier?: string | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

type InitiativeRow = {
  id: string;
  title: string;
  targetOutput?: number;
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: { id: string; name: string; email?: string } | null;
  supervisor?: { id: string; name: string; email?: string } | null;
  department?: { id: string; name: string } | null;
  responsibleUsers?: { user: { id: string; name: string; email?: string } }[];
};

type IndividualAssignment = {
  id: string;
  departmentKpiId?: string;
  weight: number;
  targetOutput: number;
  isProcessOwner: boolean;
  isKpiSupervisor?: boolean;
  displayMode?: "owner" | "assignee" | "supervisorRollup" | "executiveRollup";
  rollupMonths?: number[] | null;
  reviewingManagerUserId?: string | null;
  reviewingManager?: { id: string; name: string } | null;
  aggregationMode?: string;
  isStandardsKpi?: boolean;
  standardsKpiKind?: string | null;
  technicalCommittee?: { id: string; code: string; name: string } | null;
  perspective: Perspective;
  measure: "Number" | "Percentage" | "Currency";
  department: string;
  no: number;
  srNo?: string | null;
  corporateKpiId: string;
  corporateTitle: string;
  corporateTargetOutput: number;
  strategicObjective?: string | null;
  specificObjective?: string | null;
  kpiTitle: string;
  initiativeId?: string | null;
  initiativeTitle?: string | null;
  initiativeTargetOutput?: number | null;
  owningDepartment?: { id: string; name: string } | null;
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: { id: string; name: string; email?: string } | null;
  supervisor?: { id: string; name: string; email?: string } | null;
  responsibleUsers?: { user: { id: string; name: string; email?: string } }[];
  initiative?: InitiativeRow | null;
  initiatives?: InitiativeRow[];
  risks?: { id: string; title: string }[];
};

type WeightBudget = {
  staffScorecardTier: "TopManagement" | "Middle" | "Normal";
  targetUser?: {
    id: string;
    name: string;
    email: string;
    role: string | null;
    staffScorecardTier: "TopManagement" | "Middle" | "Normal";
    reportingManagerUserId?: string | null;
    reportingManager?: { id: string; name: string } | null;
  };
  currentPerspectiveSums: Record<string, number>;
  targetPerspectiveWeights: Record<string, number>;
  byPerspective: Record<string, { sum: number; target: number; delta: number; active?: boolean }>;
  totalLineWeight: number;
  expectedTotalWeight?: number;
  activePerspectives?: Perspective[];
  validation: { ok: boolean; errors: string[]; expectedTotalWeight?: number };
  assignments: IndividualAssignment[];
};

type Goal = { id: string; title?: string; fiscalYearId: string };
type StrategicObjectiveRef = { id: string; title: string; goalId: string };
type StrategicOutcomeRef = { id: string; title: string; strategicObjectiveId: string };
type KeyStrategicActionRef = { id: string; title: string; strategicOutcomeId: string };

const PERSPECTIVE_ORDER: readonly Perspective[] = ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"];

const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_STYLES: Record<
  Perspective,
  {
    /** Card surface (light tint) for summary rows */
    surface: string;
    /** Header row inside the perspective table */
    header: string;
    /** Border tint for the perspective card */
    border: string;
    /** Pill text colour for the perspective label */
    pillText: string;
    /** Solid swatch for legend / icons */
    swatch: string;
  }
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

/** Matches API `staffTierPolicy` — perspective sums vs tier targets. */
const MIN_LINE_WEIGHT_PCT = 0.1;
const PLAN_BLUR_SAVE_MS = 800;

const draftNumericFieldIsComplete = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "-" || trimmed.endsWith(".")) return false;
  return Number.isFinite(Number(trimmed));
};

export default function IndividualScorecardPage() {
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reference data
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [objectives, setObjectives] = useState<StrategicObjectiveRef[]>([]);
  const [strategicOutcomes, setStrategicOutcomes] = useState<StrategicOutcomeRef[]>([]);
  const [keyStrategicActions, setKeyStrategicActions] = useState<KeyStrategicActionRef[]>([]);

  // Budget and edits
  const [budget, setBudget] = useState<WeightBudget | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [draftByAssignmentId, setDraftByAssignmentId] = useState<Record<string, { weight: string; targetOutput: string }>>({});
  /** Last persisted values — used to detect edits and drive partial saves. */
  const [savedBaseline, setSavedBaseline] = useState<Record<string, { weight: string; targetOutput: string }>>({});
  const [savingRedistribution, setSavingRedistribution] = useState(false);
  const [balancingWeights, setBalancingWeights] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [processOwnerSavingId, setProcessOwnerSavingId] = useState<string | null>(null);
  const [processOwnerError, setProcessOwnerError] = useState<string | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const planEditorFocusedRef = useRef(0);
  const saveInFlightRef = useRef(false);
  const planInputsLocked = savingRedistribution || balancingWeights;
  const { containerWidth, attachTableContainerRef } = useTableContainerWidth();
  const { pinObjectives, setPinObjectives, freezeTier, freezeTierMessage } = useScorecardObjectivePin({
    containerWidth
  });

  // Modals & expansion
  const [objectiveDetailsRow, setObjectiveDetailsRow] = useState<IndividualAssignment | null>(null);
  const [responsibilityDetailsRow, setResponsibilityDetailsRow] = useState<IndividualAssignment | null>(null);
  const [evidenceModal, setEvidenceModal] = useState<{
    departmentKpiId: string;
    kpiTitle: string;
  } | null>(null);
  const [cardSignature, setCardSignature] = useState<IndividualCardSignatureRecord | null>(null);
  const isElevated = roleHasAtLeast(me?.role, "Manager");
  const normalizedRole = normalizeAppRole(me?.role);
  const viewingSelf = !!me && (me.id === selectedUserId || !selectedUserId);
  // Anyone (Employee, Manager, CEO, SystemAdmin) can edit weights on their OWN card.
  // Elevated roles viewing someone else's card stay read-only.
  const canEdit = viewingSelf && me?.isActive !== false;
  // After signing, weight edits are locked until the employee resubmits or the card is returned for amendments.
  const cardSignatureLocksEdits =
    !!cardSignature &&
    cardSignature.status !== "PendingEmployee" &&
    cardSignature.status !== "ReturnedForAmendments";
  const canEditAssignments = canEdit && !cardSignatureLocksEdits;
  const canEditProcessOwner = isElevated;

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(user.role, "Manager");
      const [fyRows, goalRows, objectiveRows, outcomeRows, actionRows, userRows] = await Promise.all([
        apiJson<Fy[]>(`/api/ref/fiscal-years${elevated ? "?all=1" : ""}`),
        apiJson<Goal[]>("/api/ref/goals").catch(() => [] as Goal[]),
        apiJson<StrategicObjectiveRef[]>("/api/ref/strategic-objectives").catch(() => [] as StrategicObjectiveRef[]),
        apiJson<StrategicOutcomeRef[]>("/api/ref/strategic-outcomes").catch(() => [] as StrategicOutcomeRef[]),
        apiJson<KeyStrategicActionRef[]>("/api/ref/key-strategic-actions").catch(() => [] as KeyStrategicActionRef[]),
        apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[])
      ]);
      setMe(user);
      setFys(fyRows);
      setGoals(goalRows);
      setObjectives(objectiveRows);
      setStrategicOutcomes(outcomeRows);
      setKeyStrategicActions(actionRows);
      setUsers(userRows);
      const urlUserId = searchParams.get("userId");
      const urlFyId = searchParams.get("fyId");
      setFyId((prev) => {
        if (urlFyId && fyRows.some((row) => row.id === urlFyId)) return urlFyId;
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
      if (urlUserId && userRows.some((row) => row.id === urlUserId)) {
        setSelectedUserId(urlUserId);
      } else {
        setSelectedUserId(user.id);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  const loadBudget = useCallback(async (userId: string, yearId: string) => {
    if (!userId || !yearId) {
      setBudget(null);
      setCardSignature(null);
      return;
    }
    setBudgetError(null);
    try {
      const [b, sig] = await Promise.all([
        apiJson<WeightBudget>(
          `/api/users/${userId}/scorecard-weight-budget?fiscalYearId=${encodeURIComponent(yearId)}`
        ),
        apiJson<IndividualCardSignatureRecord | null>(
          `/api/individual-card-signatures?userId=${encodeURIComponent(userId)}&fiscalYearId=${encodeURIComponent(yearId)}`
        ).catch(() => null)
      ]);
      setBudget(b);
      setCardSignature(sig);
    } catch (e) {
      setBudget(null);
      setCardSignature(null);
      setBudgetError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadInitial();
    });
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedUserId || !fyId) return;
    queueMicrotask(() => {
      void loadBudget(selectedUserId, fyId);
    });
  }, [selectedUserId, fyId, loadBudget]);

  const reportingManager = budget?.targetUser?.reportingManager ?? null;

  const saveProcessOwner = useCallback(
    async (assignmentId: string, isProcessOwner: boolean) => {
      setProcessOwnerSavingId(assignmentId);
      setProcessOwnerError(null);
      try {
        await apiJson(`/api/kpis/assignments/individuals/${assignmentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isProcessOwner })
        });
        if (selectedUserId && fyId) {
          await loadBudget(selectedUserId, fyId);
        }
      } catch (e) {
        setProcessOwnerError(e instanceof Error ? e.message : "Failed to update process owner");
      } finally {
        setProcessOwnerSavingId(null);
      }
    },
    [fyId, loadBudget, selectedUserId]
  );

  const renderCascadeRoleCell = (row: IndividualAssignment, isChildRow = false) => {
    if (!isChildRow && !isStandaloneKpiGroup([row])) {
      return <span className="text-xs text-slate-400">—</span>;
    }
    const eligible = processOwnerEligible(row.aggregationMode, row.isStandardsKpi);
    if (row.isKpiSupervisor || row.displayMode === "supervisorRollup") {
      return (
        <span className="text-[11px] font-medium leading-snug text-indigo-900">
          Supervisor view — updates from team
        </span>
      );
    }
    if (row.displayMode === "executiveRollup") {
      return (
        <span className="text-[11px] font-medium leading-snug text-cyan-900">
          Executive view — org roll-up
        </span>
      );
    }
    return (
      <div className="space-y-1.5">
        <CascadeLineIndicators
          aggregationMode={row.aggregationMode}
          isProcessOwner={row.isStandardsKpi ? row.isProcessOwner : false}
          isStandardsKpi={row.isStandardsKpi}
          technicalCommittee={row.technicalCommittee}
        />
        {row.isStandardsKpi && eligible && canEditProcessOwner ? (
          <label className="flex cursor-pointer items-start gap-1.5 text-[11px] leading-snug text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 shrink-0"
              checked={row.isProcessOwner}
              disabled={processOwnerSavingId === row.id}
              onChange={(e) => void saveProcessOwner(row.id, e.target.checked)}
            />
            <span>TC manager (process owner)</span>
          </label>
        ) : row.isStandardsKpi && eligible && row.isProcessOwner ? (
          <span className="text-[11px] font-medium leading-snug text-amber-900">Official SSOT writer</span>
        ) : null}
      </div>
    );
  };

  const assignmentsByPerspective = useMemo(() => {
    const grouped = new Map<Perspective, IndividualAssignment[]>();
    for (const p of PERSPECTIVE_ORDER) grouped.set(p, []);
    for (const row of budget?.assignments ?? []) {
      grouped.set(row.perspective, [...(grouped.get(row.perspective) ?? []), row]);
    }
    return grouped;
  }, [budget]);

  /**
   * Groups the per-user initiative assignments by their parent corporate KPI, per
   * perspective. The order of groups is determined by the lowest `no` of any child
   * row, so the table stays stable across renders.
   */
  const groupedByPerspectiveAndKpi = useMemo(() => {
    const result = new Map<Perspective, Array<{ corporateKpiId: string; children: IndividualAssignment[] }>>();
    for (const p of PERSPECTIVE_ORDER) result.set(p, []);
    for (const p of PERSPECTIVE_ORDER) {
      const items = assignmentsByPerspective.get(p) ?? [];
      const byKpi = new Map<string, IndividualAssignment[]>();
      for (const row of items) {
        const list = byKpi.get(row.corporateKpiId) ?? [];
        list.push(row);
        byKpi.set(row.corporateKpiId, list);
      }
      const groups = Array.from(byKpi.entries()).map(([corporateKpiId, children]) => ({
        corporateKpiId,
        children: [...children].sort((a, b) => (a.initiativeTitle ?? "").localeCompare(b.initiativeTitle ?? ""))
      }));
      groups.sort((a, b) => {
        const aRep = a.children[0];
        const bRep = b.children[0];
        return compareSrNoThenNo(
          { srNo: aRep?.srNo, no: Math.min(...a.children.map((row) => row.no)) },
          { srNo: bRep?.srNo, no: Math.min(...b.children.map((row) => row.no)) }
        );
      });
      result.set(p, groups);
    }
    return result;
  }, [assignmentsByPerspective]);

  /** Sum of a number-string drafts (used to roll up children into a parent total). */
  const sumNumberDrafts = (values: Array<string | number | null | undefined>) =>
    values.reduce<number>((acc, raw) => acc + (Number.isFinite(Number(raw)) ? Number(raw) : 0), 0);

  useEffect(() => {
    if (!budget) {
      setDraftByAssignmentId({});
      setSavedBaseline({});
      return;
    }
    const baseline = budget.assignments.reduce<Record<string, { weight: string; targetOutput: string }>>((acc, row) => {
      acc[row.id] = { weight: String(row.weight), targetOutput: String(row.targetOutput) };
      return acc;
    }, {});
    setDraftByAssignmentId(baseline);
    setSavedBaseline(baseline);
  }, [budget, selectedUserId, fyId]);

  const normalizeDraftWeight = useCallback(
    (row: IndividualAssignment): number | null => {
      const raw = draftByAssignmentId[row.id]?.weight ?? String(row.weight);
      if (!draftNumericFieldIsComplete(raw)) return null;
      return Math.round(Number(raw) * 10) / 10;
    },
    [draftByAssignmentId]
  );

  const normalizeDraftTarget = useCallback(
    (row: IndividualAssignment): number => {
      const raw = draftByAssignmentId[row.id]?.targetOutput ?? String(row.targetOutput);
      return Number(Number(raw).toFixed(4));
    },
    [draftByAssignmentId]
  );

  const isSavableDraftWeight = useCallback(
    (row: IndividualAssignment, weight: number): boolean => {
      if (weight >= MIN_LINE_WEIGHT_PCT) return true;
      const baseline = savedBaseline[row.id];
      const baselineWeight = Math.round(Number(baseline?.weight ?? 0) * 10) / 10;
      return baselineWeight === 0 && weight === 0;
    },
    [savedBaseline]
  );

  const assignmentDraftDiffersFromBaseline = useCallback(
    (row: IndividualAssignment) => {
      const d = draftByAssignmentId[row.id];
      const b = savedBaseline[row.id];
      if (!d || !b) return false;

      if (draftNumericFieldIsComplete(d.weight)) {
        const dw = Math.round(Number(d.weight) * 10) / 10;
        const bw = Math.round(Number(b.weight) * 10) / 10;
        if (Number.isFinite(dw) && dw !== bw) return true;
      }

      if (draftNumericFieldIsComplete(d.targetOutput)) {
        const dt = Number(d.targetOutput);
        const bt = Number(b.targetOutput);
        if (Number.isFinite(dt) && Number.isFinite(bt) && Math.abs(dt - bt) > 0.0001) return true;
      }

      return false;
    },
    [draftByAssignmentId, savedBaseline]
  );

  const draftTotalWeight = useMemo(() => {
    if (!budget) return 0;
    return budget.assignments.reduce(
      (sum, row) => sum + Number(draftByAssignmentId[row.id]?.weight ?? row.weight),
      0
    );
  }, [budget, draftByAssignmentId]);

  /** Draft sum of line weights per perspective (for tier “exceeded” notices). */
  const draftWeightSumByPerspective = useMemo(() => {
    const sums: Record<Perspective, number> = {
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    };
    for (const row of budget?.assignments ?? []) {
      const w = Number(draftByAssignmentId[row.id]?.weight ?? row.weight);
      sums[row.perspective] += Number.isFinite(w) ? w : 0;
    }
    return sums;
  }, [budget, draftByAssignmentId]);

  const expectedTotalWeight = useMemo(() => {
    if (budget?.expectedTotalWeight != null) return budget.expectedTotalWeight;
    if (!budget) return 100;
    const active =
      budget.activePerspectives ??
      PERSPECTIVE_ORDER.filter((p) =>
        budget.assignments.some((row) => row.perspective === p)
      );
    return expectedTotalWeightForTier(budget.staffScorecardTier, active);
  }, [budget]);

  const perspectiveHasAssignments = useCallback(
    (p: Perspective) => {
      if (budget?.byPerspective[p]?.active != null) return budget.byPerspective[p].active!;
      return (budget?.assignments ?? []).some((row) => row.perspective === p);
    },
    [budget]
  );

  const perspectiveWeightExceeded = useCallback(
    (p: Perspective) => {
      if (!perspectiveHasAssignments(p)) return false;
      const target = budget?.targetPerspectiveWeights[p] ?? 0;
      const sum = draftWeightSumByPerspective[p];
      return sum > target + WEIGHT_TOLERANCE;
    },
    [budget, draftWeightSumByPerspective, perspectiveHasAssignments]
  );

  const draftActivePerspectives = useMemo(() => {
    const active = new Set<Perspective>();
    for (const p of PERSPECTIVE_ORDER) {
      if (perspectiveHasAssignments(p)) active.add(p);
    }
    return active;
  }, [perspectiveHasAssignments]);

  const draftWeightHardLimitErrors = useMemo(() => {
    if (!budget) return [];
    return validateWeightDistributionHardLimits(
      draftWeightSumByPerspective,
      draftTotalWeight,
      budget.staffScorecardTier,
      draftActivePerspectives
    ).errors;
  }, [budget, draftActivePerspectives, draftTotalWeight, draftWeightSumByPerspective]);

  const draftPercentageTargetErrors = useMemo(() => {
    if (!budget) return [];
    const errors: string[] = [];
    for (const row of budget.assignments) {
      if (row.measure !== "Percentage") continue;
      const raw = draftByAssignmentId[row.id]?.targetOutput ?? String(row.targetOutput);
      if (!draftNumericFieldIsComplete(raw)) continue;
      const value = Number(raw);
      if (Number.isFinite(value) && value > MAX_PERCENTAGE_MEASURE_VALUE) {
        errors.push(
          `${row.kpiTitle}: percentage target output cannot exceed ${MAX_PERCENTAGE_MEASURE_VALUE}% (entered ${value}%).`
        );
      }
    }
    return errors;
  }, [budget, draftByAssignmentId]);

  const weightSaveBlockedReason = useMemo(() => {
    const messages = [...draftWeightHardLimitErrors, ...draftPercentageTargetErrors];
    return messages.length > 0 ? messages.join(" ") : null;
  }, [draftPercentageTargetErrors, draftWeightHardLimitErrors]);

  const weightSignBlockedReason = weightSaveBlockedReason;

  const weightSignWarning = useMemo(() => {
    if (weightSignBlockedReason) return null;
    return weightDistributionSignWarning(draftTotalWeight, expectedTotalWeight);
  }, [draftTotalWeight, expectedTotalWeight, weightSignBlockedReason]);

  const isLineTargetInvalid = useCallback(
    (row: IndividualAssignment) => {
      if (row.measure !== "Percentage") return false;
      const raw = draftByAssignmentId[row.id]?.targetOutput ?? String(row.targetOutput);
      if (!draftNumericFieldIsComplete(raw)) return false;
      const value = Number(raw);
      return Number.isFinite(value) && value > MAX_PERCENTAGE_MEASURE_VALUE;
    },
    [draftByAssignmentId]
  );

  const isLineWeightInvalid = useCallback(
    (row: IndividualAssignment) => {
      if (!assignmentDraftDiffersFromBaseline(row)) return false;
      const w = Number(draftByAssignmentId[row.id]?.weight ?? row.weight);
      return !Number.isFinite(w) || w < MIN_LINE_WEIGHT_PCT;
    },
    [assignmentDraftDiffersFromBaseline, draftByAssignmentId]
  );

  const hasInvalidEditedWeights = useMemo(() => {
    if (!budget) return false;
    return budget.assignments.some((row) => isLineWeightInvalid(row));
  }, [budget, isLineWeightInvalid]);

  /** True when any draft weight or target output differs from the last saved baseline. */
  const hasUnsavedEdits = useMemo(() => {
    if (!budget) return false;
    return budget.assignments.some((row) => assignmentDraftDiffersFromBaseline(row));
  }, [budget, assignmentDraftDiffersFromBaseline]);

  const buildFullDraftAssignments = useCallback(() => {
    if (!budget) return [];
    return budget.assignments
      .map((row) => {
        const weight = normalizeDraftWeight(row);
        if (weight === null || !isSavableDraftWeight(row, weight)) return null;
        return {
          id: row.id,
          weight,
          targetOutput: normalizeDraftTarget(row)
        };
      })
      .filter((row): row is { id: string; weight: number; targetOutput: number } => row != null);
  }, [budget, isSavableDraftWeight, normalizeDraftTarget, normalizeDraftWeight]);

  const saveRedistribution = useCallback(async () => {
    if (!budget || !fyId || !selectedUserId) return;
    if (saveInFlightRef.current) return;
    if (!hasUnsavedEdits) {
      if (hasInvalidEditedWeights) {
        setBudgetError("Each edited line weight must be at least 0.1%.");
      } else {
        setSaveMessage("No changes to save.");
      }
      return;
    }

    const incompleteEdited = budget.assignments.filter((row) => {
      if (!assignmentDraftDiffersFromBaseline(row)) return false;
      const weight = normalizeDraftWeight(row);
      return weight === null || !isSavableDraftWeight(row, weight);
    });
    if (incompleteEdited.length > 0) {
      setBudgetError("No valid changes to save yet — set each edited line weight to at least 0.1%.");
      return;
    }

    const assignments = buildFullDraftAssignments();
    if (assignments.length !== budget.assignments.length) {
      setBudgetError("Complete each line weight (0.1% minimum when set) before saving.");
      return;
    }
    if (weightSaveBlockedReason) {
      setBudgetError(weightSaveBlockedReason);
      return;
    }
    saveInFlightRef.current = true;
    setSavingRedistribution(true);
    setSaveMessage(null);
    setBudgetError(null);
    try {
      await apiJson(`/api/users/${selectedUserId}/scorecard-assignments/redistribute`, {
        method: "PUT",
        body: JSON.stringify({
          fiscalYearId: fyId,
          assignments
        })
      });
      await loadBudget(selectedUserId, fyId);
      setSaveMessage("Weights saved.");
    } catch (e) {
      setBudgetError((e as Error).message);
    } finally {
      saveInFlightRef.current = false;
      setSavingRedistribution(false);
    }
  }, [
    assignmentDraftDiffersFromBaseline,
    budget,
    buildFullDraftAssignments,
    fyId,
    hasInvalidEditedWeights,
    hasUnsavedEdits,
    isSavableDraftWeight,
    loadBudget,
    normalizeDraftWeight,
    selectedUserId,
    weightSaveBlockedReason
  ]);

  const autoBalanceToTier = useCallback(async () => {
    if (!budget || !fyId || !selectedUserId) return;
    setBalancingWeights(true);
    setSaveMessage(null);
    setBudgetError(null);
    try {
      await apiJson(`/api/users/${selectedUserId}/scorecard-assignments/auto-balance`, {
        method: "POST",
        body: JSON.stringify({ fiscalYearId: fyId })
      });
      await loadBudget(selectedUserId, fyId);
      setSaveMessage("Weights auto-balanced to your scorecard tier targets.");
    } catch (e) {
      setBudgetError((e as Error).message);
    } finally {
      setBalancingWeights(false);
    }
  }, [budget, fyId, loadBudget, selectedUserId]);

  const onPlanFieldFocus = useCallback(() => {
    planEditorFocusedRef.current += 1;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const scheduleSaveAfterBlur = useCallback(() => {
    planEditorFocusedRef.current = Math.max(0, planEditorFocusedRef.current - 1);
    if (planEditorFocusedRef.current > 0 || !canEditAssignments) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveRedistribution();
    }, PLAN_BLUR_SAVE_MS);
  }, [canEditAssignments, saveRedistribution]);

  const objectiveDetails = useMemo(() => {
    if (!objectiveDetailsRow) return null;
    const objective =
      objectives.find(
        (item) => item.title.trim().toLowerCase() === (objectiveDetailsRow.strategicObjective ?? "").trim().toLowerCase()
      ) ?? null;
    const goal = objective ? goals.find((item) => item.id === objective.goalId) : null;
    const relatedOutcomes = objective ? strategicOutcomes.filter((item) => item.strategicObjectiveId === objective.id) : [];
    const selectedOutcome = relatedOutcomes[0];
    const relatedActions = selectedOutcome
      ? keyStrategicActions.filter((item) => item.strategicOutcomeId === selectedOutcome.id)
      : [];
    const selectedAction = relatedActions[0];
    return {
      goal: goal?.title || "Not specified",
      strategicObjective: objectiveDetailsRow.strategicObjective || objective?.title || "Not specified",
      strategicOutcome: selectedOutcome?.title || "Not specified",
      keyStrategicAction: selectedAction?.title || "Not specified",
      kpi: objectiveDetailsRow.specificObjective || objectiveDetailsRow.kpiTitle || "Not specified"
    };
  }, [objectiveDetailsRow, goals, objectives, strategicOutcomes, keyStrategicActions]);

  const responsibilityDetails = useMemo((): ResolvedResponsibility | null => {
    if (!responsibilityDetailsRow) return null;
    return responsibilityForAssignment(responsibilityDetailsRow);
  }, [responsibilityDetailsRow]);

  const viewerOwnsAnyKpiLine = useMemo(
    () => (budget?.assignments ?? []).some((row) => row.isProcessOwner || row.displayMode === "owner"),
    [budget]
  );

  const userPickerOptions = useMemo(() => {
    const sorted = [...users].sort((a, b) => {
      const aEmp = a.role === "Employee" ? 0 : 1;
      const bEmp = b.role === "Employee" ? 0 : 1;
      if (aEmp !== bEmp) return aEmp - bEmp;
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [users]);

  const targetUser = budget?.targetUser ?? null;
  const selectedFy = fys.find((fy) => fy.id === fyId);
  const selectedUserOption = users.find((user) => user.id === selectedUserId);
  const printDepartment =
    selectedUserOption?.department?.name ??
    budget?.assignments.find((row) => row.department)?.department ??
    "—";
  const printMetadata = useMemo(
    () => ({
      title: "Individual Card",
      quarter: "Plan phase",
      userName: targetUser?.name ?? me?.name ?? "—",
      department: printDepartment,
      strategicPeriod: selectedFy?.strategicPeriod?.name ?? "—",
      fiscalYear: selectedFy ? `FY ${selectedFy.year}` : "—",
      employeeSignedAt: cardSignature?.employeeSignedAt,
      employeeSignedName: cardSignature?.employeeSignedName,
      signatureData: cardSignature?.signatureData,
      managerApprovedAt: cardSignature?.managerApprovedAt,
      managerApprovedBy: cardSignature?.managerApprovedBy?.name,
      ceoApprovedAt: cardSignature?.ceoApprovedAt,
      ceoApprovedBy: cardSignature?.ceoApprovedBy?.name
    }),
    [
      cardSignature?.ceoApprovedAt,
      cardSignature?.ceoApprovedBy?.name,
      cardSignature?.employeeSignedAt,
      cardSignature?.employeeSignedName,
      cardSignature?.managerApprovedAt,
      cardSignature?.managerApprovedBy?.name,
      cardSignature?.signatureData,
      me?.name,
      printDepartment,
      selectedFy,
      targetUser?.name
    ]
  );

  const handleExportPdf = useCallback(() => {
    if (!budget || budget.assignments.length === 0) return;
    downloadIndividualCardPdf({
      fileName: `Individual-Card-${(targetUser?.name ?? me?.name ?? "export").replace(/\s+/g, "-")}-FY${selectedFy?.year ?? ""}`,
      metadata: printMetadata,
      groupedByPerspectiveAndKpi
    });
  }, [budget, groupedByPerspectiveAndKpi, me?.name, printMetadata, selectedFy?.year, targetUser?.name]);

  if (loading) {
    return <p className="text-sm text-slate-600" role="status">Loading individual card access…</p>;
  }

  if (error || !me) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900" role="alert">
        <p className="font-medium">Could not verify user access</p>
        <p className="text-sm">{error ?? "Please sign in again."}</p>
      </div>
    );
  }

  // Restrict access: only Employee can view their own card; elevated roles can view any user's card.
  if (normalizedRole !== "Employee" && !isElevated) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900" role="region">
        <p className="font-medium">Individual card access</p>
        <p className="text-sm">
          Your current role is <span className="font-semibold">{me.role}</span>. This page is not available for your role.
        </p>
        <p className="text-sm">
          Use <Link href="/corporate-scorecard" className="underline">Corporate card</Link> or{" "}
          <Link href="/department-scorecards" className="underline">Department card</Link> for shared views.
        </p>
      </div>
    );
  }

  const showFloatingSave = canEditAssignments && !!budget && budget.assignments.length > 0;
  const individualCardPrintRootId = "individual-card-print-root";
  const fromApprovals = searchParams.get("from") === "approvals";
  const viewingOtherUser = !!me && selectedUserId !== me.id;
  const showBackToApprovals = fromApprovals || (viewingOtherUser && isElevated);

  return (
    <>
    <div className={showFloatingSave ? "space-y-6 pb-28 md:pb-32" : "space-y-6"}>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {showBackToApprovals ? (
              <Link
                href={`/individual-card-approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
                className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                ← Back to individual card approvals (Plan)
              </Link>
            ) : null}
            <h1 className="text-2xl font-semibold text-slate-900">Individual Card — Plan</h1>
            <p className="mt-2 text-sm text-slate-600">
              Individual-level planning view of cascaded KPI lines.{" "}
              {canEditAssignments
                ? "Edit line weights in the table below (each line at least 0.1% when set). You may save a partial distribution as long as no quadrant exceeds your tier cap — the total does not need to reach 100% until you are ready. Use Save weights to store your values, or Auto-balance to tier for an automatic split."
                : cardSignatureLocksEdits
                  ? cardSignature?.status === "ReturnedForAmendments"
                    ? "Amendment feedback is shown below — update your KPI lines and sign again."
                    : "Your card is signed — resubmit below to edit weights and targets."
                  : "Read-only view of the selected user's individual card."}
            </p>
            {isElevated ? (
              <p className="mt-2 text-sm">
                <Link
                  href={`/individual-card-approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
                  className="font-medium text-indigo-800 underline hover:text-indigo-900"
                >
                  Individual card approvals (Plan) →
                </Link>
                {" · "}
                <Link
                  href={`/staff/check/approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
                  className="font-medium text-amber-800 underline hover:text-amber-900"
                >
                  Moderated scorecard approvals →
                </Link>
              </p>
            ) : null}
          </div>
          {budget && budget.assignments.length > 0 ? (
            <ScorecardPdfExportButton
              onExport={handleExportPdf}
              documentTitle={`Individual Card ${targetUser?.name ?? me.name} FY ${fys.find((fy) => fy.id === fyId)?.year ?? ""}`}
            />
          ) : null}
        </div>
        <BalancedCardTabs active="individual" />
        <PlanPerformanceTabs level="individual" active="plan" />
        <CascadeHelpCallout variant="plan" />
      </section>

      <SectionJumpNav
        accent="plan"
        sections={[
          { id: "plan-filters", label: "Filters" },
          ...(budget ? [{ id: "plan-weights", label: "Weights" }] : []),
          ...(budget && budget.assignments.length > 0
            ? [{ id: individualCardPrintRootId, label: "KPI lines", badge: String(budget.assignments.length) }]
            : []),
          ...(viewingSelf ? [{ id: "plan-signature", label: "Signature" }] : [])
        ]}
      />

      <section
        id="plan-filters"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">Filters</h2>
        <p className="mt-1 text-sm text-slate-600">
          Choose a fiscal year and user to view individual KPI lines. You can browse any user&apos;s initiatives; editing is limited to your own card.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">User</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
            >
              <option value={me.id}>{me.name} (you)</option>
              {userPickerOptions
                .filter((u) => u.id !== me.id)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                    {user.role ? ` — ${user.role}` : ""}
                    {user.department?.name ? ` · ${user.department.name}` : ""}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Fiscal year</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={fyId}
              onChange={(e) => setFyId(e.target.value)}
            >
              {fys.length === 0 ? <option value="">No fiscal years</option> : null}
              {fys.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!canEdit && targetUser && !viewingSelf ? (
          <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Read-only view —&nbsp;
            <span className="font-medium">{targetUser.name}</span>
            {targetUser.role ? ` (${targetUser.role})` : ""}. Only the assigned employee can edit their own line weights.
          </p>
        ) : null}
      </section>

      <section
        id="plan-weights"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Perspective Weight Distribution</h2>
            {budget ? (
              <p className="mt-1 text-sm text-slate-600">
                <span className="font-medium text-slate-800">
                  Scorecard tier: {tierLabel(budget.staffScorecardTier)}.
                </span>{" "}
                This sets the target percentage for each BSC perspective:{" "}
                {formatTierWeightGuide(budget.staffScorecardTier)}.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-600">
                Each perspective has a target percentage of total weight set by the scorecard tier.
              </p>
            )}
          </div>
          {canEditAssignments && budget && budget.assignments.length > 0 ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void saveRedistribution()}
                disabled={savingRedistribution || balancingWeights || !!weightSaveBlockedReason}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingRedistribution ? "Saving…" : "Save weights"}
              </button>
              <button
                type="button"
                onClick={() => void autoBalanceToTier()}
                disabled={balancingWeights || savingRedistribution}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {balancingWeights ? "Balancing…" : "Auto-balance to tier"}
              </button>
            </div>
          ) : null}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PERSPECTIVE_ORDER.map((p) => {
            const style = PERSPECTIVE_STYLES[p];
            const row = budget?.byPerspective[p];
            const active = perspectiveHasAssignments(p);
            const currentSum = active ? draftWeightSumByPerspective[p] : (row?.sum ?? 0);
            const target = row?.target ?? 0;
            const delta = active ? target - currentSum : 0;
            const exceeded = perspectiveWeightExceeded(p);
            return (
              <div
                key={p}
                className={`rounded-lg border p-3 ${exceeded ? "border-rose-400 bg-rose-50" : `${style.border} ${style.surface}`}`}
              >
                <div className="flex items-center gap-2">
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                  <p className={`text-xs font-semibold uppercase tracking-wide ${style.pillText}`}>
                    {PERSP_LABEL[p]}
                  </p>
                </div>
                <p className="mt-2 text-sm text-slate-700">
                  Target:&nbsp;<span className="font-semibold">{row?.target ?? 0}%</span>
                  {!active ? (
                    <span className="ml-1 text-xs font-normal text-slate-500">(no lines yet)</span>
                  ) : null}
                </p>
                <p className="text-sm text-slate-700">
                  Current:&nbsp;
                  <span className={`font-semibold ${exceeded ? "text-rose-800" : ""}`}>
                    {currentSum.toFixed(1)}%
                  </span>
                </p>
                {active ? (
                  <p className={`text-xs ${exceeded ? "font-medium text-rose-800" : "text-slate-600"}`}>
                    Delta:&nbsp;{delta.toFixed(1)}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">Not counted toward your total until assigned.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section
        id={individualCardPrintRootId}
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <ScorecardPrintHeader metadata={printMetadata} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">KPI Lines by Perspective</h2>
          {canEditAssignments && budget && budget.assignments.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <span className="text-slate-700">
                Total weight (draft):&nbsp;
                <strong
                  className={
                    draftTotalWeight > 100.01
                      ? "text-rose-700"
                      : Math.abs(draftTotalWeight - expectedTotalWeight) > WEIGHT_TOLERANCE
                        ? "text-amber-700"
                        : "text-emerald-700"
                  }
                >
                  {draftTotalWeight.toFixed(1)}%
                </strong>
                <span className="ml-1 text-xs text-slate-500">
                  target {expectedTotalWeight.toFixed(1)}%
                  {expectedTotalWeight < 100 ? " (assigned perspectives only)" : ""}
                </span>
              </span>
            </div>
          ) : null}
        </div>
        {budgetError ? <p className="mt-2 text-sm text-rose-700">{budgetError}</p> : null}
        {weightSaveBlockedReason && !budgetError ? (
          <p className="mt-2 text-sm text-rose-700" role="alert">
            {weightSaveBlockedReason}
          </p>
        ) : null}
        {!weightSaveBlockedReason && weightSignWarning && canEditAssignments ? (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {weightSignWarning}
          </p>
        ) : null}
        {processOwnerError ? <p className="mt-2 text-sm text-rose-700">{processOwnerError}</p> : null}
        {reportingManager ? (
          <p className="mt-2 text-sm text-slate-600">
            Line manager: <span className="font-medium">{reportingManager.name}</span>
          </p>
        ) : null}
        {canEditAssignments && viewerOwnsAnyKpiLine ? (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            You are the <span className="font-medium">KPI owner</span> on one or more lines. Do not change{" "}
            <span className="font-medium">target output</span> here — that is set on the corporate scorecard. Adjust
            weight only to reflect how this line fits your individual card.
          </p>
        ) : null}
        {!budget || budget.assignments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No KPI assignments for this user in the selected fiscal year.</p>
        ) : null}
        {!budget?.validation.ok && budget?.validation.errors?.length ? (
          <ul className="mt-3 list-disc rounded-md border border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900">
            {budget.validation.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <ScorecardObjectivePinControl
            pinned={pinObjectives}
            onPinnedChange={setPinObjectives}
            freezeTierMessage={freezeTierMessage}
          />
        </div>
        <div ref={attachTableContainerRef} className="mt-4 space-y-4">
          {PERSPECTIVE_ORDER.map((perspective) => {
            const groups = groupedByPerspectiveAndKpi.get(perspective) ?? [];
            if (groups.length === 0) return null;
            const style = PERSPECTIVE_STYLES[perspective];
            const totalLines = groups.reduce(
              (sum, g) =>
                sum +
                (displayAssignmentRows(g.children).length || (isStandaloneKpiGroup(g.children) ? 1 : 0)),
              0
            );
            const hasInitiativeSubtotals = groups.some((g) => !isStandaloneKpiGroup(g.children));
            const perspectiveLineTotal = draftWeightSumByPerspective[perspective];
            const perspectiveTarget = budget?.targetPerspectiveWeights[perspective] ?? 0;
            return (
              <article key={perspective} className={`overflow-hidden rounded-lg border ${style.border}`}>
                <header
                  className={`flex flex-col gap-2 border-b ${style.border} ${style.header} px-3 py-2`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className={`flex items-center gap-2 font-semibold ${style.pillText}`}>
                      <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                      {PERSP_LABEL[perspective]}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs ${style.pillText}`}>
                        {groups.length} KPI{groups.length === 1 ? "" : "s"} · {totalLines} line
                        {totalLines === 1 ? "" : "s"}
                      </span>
                      <span className={`text-xs font-medium tabular-nums ${style.pillText}`}>
                        Lines total {perspectiveLineTotal.toFixed(1)}%
                        {perspectiveTarget > 0
                          ? ` / ${perspectiveTarget.toFixed(1)}%`
                          : ""}
                      </span>
                      <ScorecardObjectivePinControl
                        variant="button"
                        pinned={pinObjectives}
                        onPinnedChange={setPinObjectives}
                      />
                    </div>
                  </div>
                  {perspectiveWeightExceeded(perspective) ? (
                    <p
                      className="rounded-md border border-rose-300 bg-rose-50 px-2 py-1.5 text-xs font-medium text-rose-900"
                      role="alert"
                    >
                      {budget?.staffScorecardTier === "Normal" && perspective === "Financial" ? (
                        <>
                          Normal staff tier allocates <span className="tabular-nums">0%</span> weight to Financial
                          lines. These KPIs remain on your card for visibility, but their weight must be{" "}
                          <span className="tabular-nums">0%</span>. Use{" "}
                          <span className="font-semibold">Auto-balance to tier</span> to fix.
                        </>
                      ) : (
                        <>
                          Weight exceeded: your lines in this quadrant sum to{" "}
                          <span className="tabular-nums">{draftWeightSumByPerspective[perspective].toFixed(1)}%</span>,
                          which is above your tier target of{" "}
                          <span className="tabular-nums">
                            {(budget?.targetPerspectiveWeights[perspective] ?? 0).toFixed(1)}%
                          </span>
                          .
                        </>
                      )}
                    </p>
                  ) : null}
                </header>
                <div
                  className={`overflow-x-auto ${style.surface}`}
                  tabIndex={0}
                  role="region"
                  aria-label={`${PERSP_LABEL[perspective]} KPI lines`}
                >
                  <table className="w-full min-w-[1220px] table-fixed break-words text-left text-sm">
                    <colgroup>
                      <col className="w-9" />
                      <col className="w-12" />
                      <col className="w-[12.5rem]" />
                      <col className="w-[15.5rem]" />
                      <col className="w-[8rem]" />
                      <col className="w-[5.25rem]" />
                      <col className="w-[8.5rem]" />
                      <col className="w-[8.5rem]" />
                      <col className="w-[7rem]" />
                      <col className="w-[6.25rem]" />
                      <col className="w-[5rem]" />
                    </colgroup>
                    <thead className={`sticky top-0 z-20 ${style.header}`}>
                      <tr>
                        <th scope="col" className="px-2 py-1.5 text-left align-top text-xs">No.</th>
                        <th scope="col" className="px-2 py-1.5 text-left align-top text-xs">SR No.</th>
                        <th
                          scope="col"
                          {...scorecardIdentityCellProps(2, freezeTier, { isHeader: true, background: style.header })}
                        >
                          Strategic Objective
                        </th>
                        <th
                          scope="col"
                          {...scorecardIdentityCellProps(3, freezeTier, { isHeader: true, background: style.header })}
                        >
                          Specific objective / Initiative
                        </th>
                        <th className="px-2 py-1.5 text-left align-top text-xs">Department</th>
                        <th className="whitespace-nowrap px-2 py-1.5 text-left align-top text-xs">Measure</th>
                        <th className="whitespace-nowrap px-2 py-1.5 text-left align-top text-xs">Target Output</th>
                        <th className="whitespace-nowrap px-2 py-1.5 text-left align-top text-xs">Weight</th>
                        <th className="whitespace-nowrap px-2 py-1.5 text-left align-top text-xs">Responsibility</th>
                        <th className="px-2 py-1.5 text-left align-top text-xs">Cascade role</th>
                        <th className="whitespace-nowrap px-2 py-1.5 text-left align-top text-xs">Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((group) => {
                        const representative = group.children[0];
                        const parentTarget = rollupInitiativeTargets(
                          representative.measure,
                          group.children.map(
                            (row) => draftByAssignmentId[row.id]?.targetOutput ?? row.targetOutput
                          )
                        );
                        const parentWeight = sumNumberDrafts(
                          group.children.map((row) => draftByAssignmentId[row.id]?.weight ?? row.weight)
                        );
                        const standaloneGroup = isStandaloneKpiGroup(group.children);
                        const parentResponsibility = standaloneGroup
                          ? responsibilityForAssignment(representative)
                          : null;
                        return (
                          <Fragment key={group.corporateKpiId}>
                            <tr className="border-t border-white/60 bg-white/80 align-top">
                              <td className="p-2 font-semibold text-slate-900">{representative.no}</td>
                              <td className="p-2 text-slate-700">{representative.srNo || "—"}</td>
                              <td {...scorecardIdentityCellProps(2, freezeTier, { background: "bg-white/80" })}>
                                <button
                                  type="button"
                                  className={`text-left text-indigo-700 underline hover:text-indigo-900 ${objectiveTextClamp(freezeTier)}`}
                                  onClick={() => setObjectiveDetailsRow(representative)}
                                >
                                  {representative.strategicObjective || "Not specified"}
                                </button>
                              </td>
                              <td {...scorecardIdentityCellProps(3, freezeTier, { background: "bg-white/80" })}>
                                <span className={`block break-words font-medium text-slate-900 ${objectiveTextClamp(freezeTier)}`}>
                                  {representative.specificObjective || representative.corporateTitle}
                                </span>
                              </td>
                              <td className="break-words p-2 text-slate-700">
                                {representative.owningDepartment?.name ?? representative.department}
                              </td>
                              <td className="p-2 text-slate-700">{representative.measure}</td>
                              <td className="p-2 font-semibold text-slate-900 tabular-nums">
                                {standaloneGroup && canEditAssignments && !representative.isProcessOwner ? (
                                  <input
                                    type="number"
                                    min={0}
                                    max={representative.measure === "Percentage" ? 100 : undefined}
                                    step="any"
                                    value={
                                      draftByAssignmentId[representative.id]?.targetOutput ??
                                      String(representative.targetOutput)
                                    }
                                    onChange={(e) =>
                                      setDraftByAssignmentId((prev) => ({
                                        ...prev,
                                        [representative.id]: {
                                          weight:
                                            prev[representative.id]?.weight ?? String(representative.weight),
                                          targetOutput: e.target.value
                                        }
                                      }))
                                    }
                                    disabled={planInputsLocked}
                                    onFocus={onPlanFieldFocus}
                                    onBlur={scheduleSaveAfterBlur}
                                    className={performancePlanValueInputClass({
                                      invalid: isLineTargetInvalid(representative),
                                      saving: savingRedistribution
                                    })}
                                    aria-invalid={isLineTargetInvalid(representative)}
                                  />
                                ) : (
                                  Number(parentTarget.toFixed(4))
                                )}
                              </td>
                              <td className="p-2 font-semibold text-slate-900 tabular-nums">
                                {standaloneGroup && canEditAssignments ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={MIN_LINE_WEIGHT_PCT}
                                      max={100}
                                      step="0.1"
                                      value={
                                        draftByAssignmentId[representative.id]?.weight ??
                                        String(representative.weight)
                                      }
                                      onChange={(e) =>
                                        setDraftByAssignmentId((prev) => ({
                                          ...prev,
                                          [representative.id]: {
                                            weight: e.target.value,
                                            targetOutput:
                                              prev[representative.id]?.targetOutput ??
                                              String(representative.targetOutput)
                                          }
                                        }))
                                      }
                                      disabled={planInputsLocked}
                                      onFocus={onPlanFieldFocus}
                                      onBlur={scheduleSaveAfterBlur}
                                      className={performancePlanValueInputClass({
                                        invalid: isLineWeightInvalid(representative),
                                        saving: savingRedistribution
                                      })}
                                      aria-invalid={isLineWeightInvalid(representative)}
                                    />
                                    <span>%</span>
                                  </div>
                                ) : (
                                  <div>
                                    <span>
                                      {formatScorecardWeightLabel(
                                        { rowType: "parent", weight: parentWeight },
                                        !standaloneGroup
                                      )}
                                    </span>
                                    {!standaloneGroup ? (
                                      <span
                                        id={`weight-subtotal-hint-${group.corporateKpiId}`}
                                        className="mt-0.5 block text-[10px] font-normal leading-tight text-slate-500"
                                      >
                                        {representative.measure === "Percentage"
                                          ? "Average of initiatives below"
                                          : "Subtotal of initiatives below"}
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                              </td>
                              <td className="p-2 text-xs">
                                {standaloneGroup ? (
                                  <ResponsibilitySummary responsibility={parentResponsibility!} />
                                ) : (
                                  <span className="text-slate-600">Per initiative ↓</span>
                                )}
                              </td>
                              <td className="p-2 text-xs">{renderCascadeRoleCell(representative)}</td>
                              <td className="p-2">
                                {standaloneGroup && representative.departmentKpiId ? (
                                  <button
                                    type="button"
                                    className="text-xs font-medium text-indigo-700 hover:underline"
                                    onClick={() =>
                                      setEvidenceModal({
                                        departmentKpiId: representative.departmentKpiId!,
                                        kpiTitle: representative.specificObjective || representative.corporateTitle
                                      })
                                    }
                                  >
                                    Open
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                            {displayAssignmentRows(group.children).map((row) => {
                              const draft = draftByAssignmentId[row.id];
                              const lineResponsibility = responsibilityForAssignment(row);
                              const invalidW = isLineWeightInvalid(row);
                              const invalidTarget = isLineTargetInvalid(row);
                              const initiativeChildRow = !standaloneGroup;
                              return (
                                <tr
                                  key={row.id}
                                  className={`border-t border-white/60 bg-white/40 align-top ${
                                    invalidW || invalidTarget ? "outline outline-2 -outline-offset-2 outline-rose-500" : ""
                                  }`}
                                >
                                  <td className="p-2 text-slate-400" />
                                  <td className="p-2 text-slate-400" />
                                  <td {...scorecardIdentityCellProps(2, freezeTier, { background: "bg-white/40" })} />
                                  <td {...scorecardIdentityCellProps(3, freezeTier, { background: "bg-white/40" })}>
                                    <div className="flex items-start gap-2 pl-4 text-slate-800">
                                      <span aria-hidden="true" className="select-none shrink-0 text-slate-400">
                                        ↳
                                      </span>
                                      <span className={`break-words ${objectiveTextClamp(freezeTier)}`}>
                                        {row.initiativeTitle ||
                                          row.specificObjective ||
                                          row.corporateTitle ||
                                          "Direct KPI line"}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="break-words p-2 text-slate-700">
                                    {row.initiative?.department?.name ?? row.department}
                                  </td>
                                  <td className="p-2 text-slate-700">{row.measure}</td>
                                  <td className="p-2 tabular-nums">
                                    {canEditAssignments && !row.isProcessOwner ? (
                                      <input
                                        type="number"
                                        min={0}
                                        max={row.measure === "Percentage" ? 100 : undefined}
                                        step="any"
                                        value={draft?.targetOutput ?? String(row.targetOutput)}
                                        onChange={(e) =>
                                          setDraftByAssignmentId((prev) => ({
                                            ...prev,
                                            [row.id]: {
                                              weight: prev[row.id]?.weight ?? String(row.weight),
                                              targetOutput: e.target.value
                                            }
                                          }))
                                        }
                                        disabled={planInputsLocked}
                                        onFocus={onPlanFieldFocus}
                                        onBlur={scheduleSaveAfterBlur}
                                        className={performancePlanValueInputClass({
                                          invalid: invalidTarget,
                                          saving: savingRedistribution
                                        })}
                                        aria-invalid={invalidTarget}
                                      />
                                    ) : (
                                      <span className="text-slate-700">
                                        {row.initiativeTargetOutput ?? row.targetOutput}
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2 tabular-nums">
                                    {canEditAssignments ? (
                                      <div>
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="number"
                                            min={MIN_LINE_WEIGHT_PCT}
                                            max={100}
                                            step="0.1"
                                            value={draft?.weight ?? String(row.weight)}
                                            onChange={(e) =>
                                              setDraftByAssignmentId((prev) => ({
                                                ...prev,
                                                [row.id]: {
                                                  weight: e.target.value,
                                                  targetOutput: prev[row.id]?.targetOutput ?? String(row.targetOutput)
                                                }
                                              }))
                                            }
                                            disabled={planInputsLocked}
                                            onFocus={onPlanFieldFocus}
                                            onBlur={scheduleSaveAfterBlur}
                                            className={performancePlanValueInputClass({
                                              invalid: invalidW,
                                              saving: savingRedistribution
                                            })}
                                            aria-invalid={invalidW}
                                            aria-describedby={
                                              initiativeChildRow
                                                ? `weight-subtotal-hint-${group.corporateKpiId}`
                                                : undefined
                                            }
                                          />
                                          <span>%</span>
                                        </div>
                                        {initiativeChildRow ? (
                                          <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">
                                            Counts toward Σ above
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : (
                                      <span>{row.weight.toFixed(1)}%</span>
                                    )}
                                  </td>
                                  <td className="p-2 text-xs">
                                    <ResponsibilitySummary responsibility={lineResponsibility} />
                                    {row.displayMode === "assignee" ? (
                                      <p className="mt-1 text-[11px] text-slate-500">Assignee — months sync from owner</p>
                                    ) : row.isProcessOwner ? (
                                      <p className="mt-1 text-[11px] font-medium text-amber-900">You own this line</p>
                                    ) : null}
                                  </td>
                                  <td className="p-2 text-xs">{renderCascadeRoleCell(row, true)}</td>
                                  <td className="p-2">
                                    {row.departmentKpiId ? (
                                      <button
                                        type="button"
                                        className="text-xs font-medium text-indigo-700 hover:underline"
                                        onClick={() =>
                                          setEvidenceModal({
                                            departmentKpiId: row.departmentKpiId!,
                                            kpiTitle: row.initiativeTitle || row.kpiTitle
                                          })
                                        }
                                      >
                                        Open
                                      </button>
                                    ) : (
                                      <span className="text-xs text-slate-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot className={`border-t-2 ${style.border} ${style.surface}`}>
                      <tr>
                        <td colSpan={7} className="px-2 py-2 text-right text-xs text-slate-700">
                          <span className="font-medium">Line weights total</span>
                          {hasInitiativeSubtotals ? (
                            <span className="mt-0.5 block font-normal text-slate-500">
                              Σ rows are subtotals — add initiative lines and standalone KPIs only, not Σ and
                              initiatives together.
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-2 text-sm font-bold tabular-nums text-slate-900">
                          {perspectiveLineTotal.toFixed(1)}%
                        </td>
                        <td colSpan={3} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {budget && budget.assignments.length > 0 ? (
        <div id="plan-signature" className="scroll-mt-24" tabIndex={-1}>
        <IndividualCardSignatureSection
          fiscalYearId={fyId}
          userName={targetUser?.name ?? me.name}
          department={printDepartment}
          scopeLabel={SIGNATURE_SCOPE_LABEL.Plan}
          canSign={canEdit && (!cardSignature || cardSignature.status === "PendingEmployee" || cardSignature.status === "ReturnedForAmendments")}
          canResubmit={canEdit && (cardSignature?.canResubmit ?? cardSignatureLocksEdits)}
          signature={cardSignature}
          onSigned={setCardSignature}
          onResubmitted={setCardSignature}
          onApproved={setCardSignature}
          signBlockedReason={weightSignBlockedReason}
          signWarning={weightSignWarning}
        />
        </div>
      ) : null}

      {canEdit ? (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm" role="region" aria-label="Next action">
          <h2 className="text-base font-semibold text-emerald-950">Open staff workspace</h2>
          <p className="mt-1 text-sm text-emerald-950">Enter monthly values and evidence on your assigned KPIs.</p>
          <Link
            href="/staff"
            className="mt-3 inline-flex rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800"
          >
            Open individual workspace
          </Link>
        </section>
      ) : null}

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
                <p className="mt-1 text-sm text-slate-600">Context for this individual KPI line.</p>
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
                <p className="mt-1 text-sm text-slate-600">Owner, assignees, and supervisor for this KPI line.</p>
              </div>
              <button
                type="button"
                onClick={() => setResponsibilityDetailsRow(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            {responsibilityDetails ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-sm font-medium text-slate-900">
                  {responsibilityDetailsRow?.initiativeTitle ??
                    responsibilityDetailsRow?.specificObjective ??
                    "KPI line"}
                </p>
                <ResponsibilitySummary responsibility={responsibilityDetails} className="mt-1.5" />
              </div>
            ) : (
              <p className="text-sm text-slate-500">No users assigned.</p>
            )}
          </div>
        </div>
      ) : null}
    </div>

    {showFloatingSave ? (
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-6"
        aria-live="polite"
      >
        <div className="pointer-events-auto flex max-w-[min(100vw-2rem,22rem)] flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur-md sm:max-w-none sm:flex-row sm:items-center sm:gap-4">
          <div className="text-xs text-slate-600 sm:text-sm">
            <span className="font-medium text-slate-900">Draft total</span>{" "}
            <span className={`tabular-nums ${hasInvalidEditedWeights ? "font-semibold text-rose-600" : "text-slate-800"}`}>
              {draftTotalWeight.toFixed(1)}%
            </span>
            {hasInvalidEditedWeights ? (
              <span className="mt-1 block text-rose-700">Each edited line weight must be at least 0.1%.</span>
            ) : null}
            {weightSaveBlockedReason ? (
              <span className="mt-1 block text-rose-700">{weightSaveBlockedReason}</span>
            ) : null}
            {budgetError && !weightSaveBlockedReason ? (
              <span className="mt-1 block text-rose-700">{budgetError}</span>
            ) : null}
            {saveMessage && !hasInvalidEditedWeights && !budgetError && !weightSaveBlockedReason ? (
              <span className="mt-1 block text-emerald-700">{saveMessage}</span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void saveRedistribution()}
            disabled={savingRedistribution || !!weightSaveBlockedReason}
            className="shrink-0 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {savingRedistribution ? "Saving…" : "Save weights"}
          </button>
        </div>
      </div>
    ) : null}

    {evidenceModal && fyId ? (
      <EvidenceModal
        open
        onClose={() => setEvidenceModal(null)}
        departmentKpiId={evidenceModal.departmentKpiId}
        fiscalYearId={fyId}
        kpiTitle={evidenceModal.kpiTitle}
        canEdit={canEdit}
      />
    ) : null}
    </>
  );
}
