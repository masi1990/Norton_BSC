"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson, ApiRequestError } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import { clampPercentageMeasureValue, isPercentageMeasure } from "@/lib/percentageMeasure";
import {
  kriForPerformancePeriod,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { BalancedScorecardTabs } from "@/components/BalancedScorecardTabs";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { ScorecardToolbar } from "@/components/ScorecardToolbar";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { VersionConflictBanner } from "@/components/VersionConflictBanner";
import {
  DEFAULT_LINE_FILTERS,
  filterScorecardRows,
  type ScorecardLineFilterState
} from "@/lib/scorecardLineFilters";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import {
  DO_PERIOD_TABS,
  MONTH_KEYS,
  type IndividualPerformancePeriod,
  type MonthKey,
  periodMetricsFromPerformance,
  periodWeightedFromPerformance,
  quadrantCardsForPhase,
  visibleMonthsForPeriod,
  isQuarterPeriod
} from "@/lib/individualPerformanceMetrics";
import { CascadeLineIndicators } from "@/components/CascadeIndicators";
import { PlanPerformanceTabs } from "@/components/PlanPerformanceTabs";
import { EvidenceModal } from "@/components/EvidenceModal";
import { StandardsEntryModal } from "@/components/StandardsEntryModal";
import { NarrativeEntryView } from "@/components/EvidenceNarrativeEntry";
import { KpiNotificationBadge, useNotificationSummary } from "@/components/NotificationsPanel";
import { PreliminaryReviewPanel } from "@/components/PreliminaryReviewPanel";
import { ScorecardKpiPager } from "@/components/ScorecardKpiPager";
import { ScorecardObjectivePinControl } from "@/components/ScorecardObjectivePinControl";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import { ScorecardAchievementPercent } from "@/components/ScorecardAchievementPercent";
import { ScorecardTargetOutput } from "@/components/ScorecardTargetOutput";
import { linePerformanceDisplay, type PerformanceDisplayPeriod } from "@/lib/proRataPerformanceDisplay";
import { performanceMonthInputClass } from "@/lib/performanceInputStyles";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadStaffScorecardPdf } from "@/lib/scorecardPdfBuilder";
import { ScorecardPrintHeader } from "@/lib/scorecardPrintHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { canEditScorecardMonths } from "@/lib/cascadePresentation";
import {
  EVIDENCE_ACTION_LABEL,
  EVIDENCE_CONTRIBUTION_HINT,
  KPI_OWNER_MONTH_ENTRY_HINT,
  STANDARDS_REGISTER_LABEL
} from "@/lib/kpiLineTerminology";
import { scorecardIdentityCellProps } from "@/lib/scorecardIdentityCell";
import {
  flattenScorecardRowGroups,
  formatScorecardWeightLabel,
  groupScorecardRowsByParent,
  paginateScorecardGroups,
  parentHasChildRowsByKey,
  type ScorecardFreezeTier
} from "@/lib/scorecardTableLayout";
import { useScorecardObjectivePin } from "@/lib/useScorecardObjectivePin";
import { useTableContainerWidth } from "@/lib/useTableContainerWidth";

type Me = {
  id: string;
  email: string;
  name: string;
  role: string;
};

type StrategicPeriod = { id: string; name: string; startYear: number; endYear: number };
type Fy = { id: string; year: number; isActive?: boolean; strategicPeriod?: StrategicPeriod };
type Department = { id: string; name: string };
type UserOption = {
  id: string;
  name: string;
  email?: string;
  role?: string | null;
  department?: { id: string; name: string } | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

type ScorecardPerformance = {
  scorecardId: string | null;
  departmentKpiId?: string | null;
  status: string | null;
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kri: { q1: KriStatus; q2: KriStatus; q3: KriStatus; q4: KriStatus; cumulative: KriStatus };
  readOnlyMonths?: boolean;
  pendingProcessOwner?: boolean;
  rollupSource?: string;
  version?: number;
};

type ScorecardGridRow = {
  rowKey: string;
  rowType: "parent" | "child";
  corporateKpiId: string;
  initiativeId: string | null;
  departmentKpiId?: string | null;
  no: number;
  srNo: string | null;
  strategicObjective: string | null;
  specificObjective: string | null;
  department: string;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: Perspective;
  kpiTitle: string;
  initiativeTitle: string | null;
  assignmentId: string | null;
  performance: ScorecardPerformance | null;
  isStandardsKpi?: boolean;
  standardsKpiKind?: string | null;
  isProcessOwner?: boolean;
  technicalCommittee?: { id: string; code: string; name: string } | null;
  aggregationMode?: string;
};

type ScorecardGridResponse = {
  level: "individual" | "department" | "corporate";
  fiscalYearId: string;
  rows: ScorecardGridRow[];
};

type ScorecardTab = "corporate" | "department" | "individual";
type PerformanceTab = IndividualPerformancePeriod;
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";

const PERSPECTIVE_ORDER: readonly Perspective[] = ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"];

const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_STYLES: Record<
  Perspective,
  { surface: string; header: string; border: string; pillText: string; swatch: string }
> = {
  Financial: { surface: "bg-sky-50", header: "bg-sky-100", border: "border-sky-200", pillText: "text-sky-900", swatch: "bg-sky-400" },
  Customer: { surface: "bg-emerald-50", header: "bg-emerald-100", border: "border-emerald-200", pillText: "text-emerald-900", swatch: "bg-emerald-400" },
  InternalProcess: { surface: "bg-amber-50", header: "bg-amber-100", border: "border-amber-200", pillText: "text-amber-900", swatch: "bg-amber-400" },
  LearningAndGrowth: { surface: "bg-violet-50", header: "bg-violet-100", border: "border-violet-200", pillText: "text-violet-900", swatch: "bg-violet-400" }
};

type CrudStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

type ScorecardMonthsPatchResponse = {
  id: string;
  status: string;
  version: number;
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  syncedPeerScorecards?: number;
  syncedPeerScorecardIds?: string[];
};

const isQuarterTab = (tab: PerformanceTab): tab is QuarterKey => isQuarterPeriod(tab);

const QUARTER_CONFIG: Record<
  QuarterKey,
  {
    months: MonthKey[];
    totalKey: keyof ScorecardPerformance;
    achieveKey: keyof ScorecardPerformance;
    weightedKey: keyof ScorecardPerformance;
    kriKey: keyof ScorecardPerformance["kri"];
  }
> = {
  Q1: { months: ["month1", "month2", "month3"], totalKey: "q1Total", achieveKey: "q1Achieve", weightedKey: "q1Weighted", kriKey: "q1" },
  Q2: { months: ["month4", "month5", "month6"], totalKey: "q2Total", achieveKey: "q2Achieve", weightedKey: "q2Weighted", kriKey: "q2" },
  Q3: { months: ["month7", "month8", "month9"], totalKey: "q3Total", achieveKey: "q3Achieve", weightedKey: "q3Weighted", kriKey: "q3" },
  Q4: { months: ["month10", "month11", "month12"], totalKey: "q4Total", achieveKey: "q4Achieve", weightedKey: "q4Weighted", kriKey: "q4" }
};

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

const monthValueForSave = (raw: string, measure: string): number => {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return isPercentageMeasure(measure) ? clampPercentageMeasureValue(parsed) : parsed;
};

const monthsResponseToDraft = (response: ScorecardMonthsPatchResponse): Record<MonthKey, string> =>
  Object.fromEntries(MONTH_KEYS.map((key) => [key, String(response[key] ?? 0)])) as Record<MonthKey, string>;

const objectiveTextClamp = (tier: ScorecardFreezeTier) =>
  tier === "compact" || tier === "minimal" ? "line-clamp-3" : "";

type PerspectiveAggregate = {
  weight: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  halfYearWeighted: number;
  cumulativeWeighted: number;
};

const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
  halfYearWeighted: 0,
  cumulativeWeighted: 0
});

const levelTitle: Record<ScorecardTab, string> = {
  corporate: "Corporate Scorecard",
  department: "Department Scorecard",
  individual: "Individual Scorecard"
};

export default function StaffScorecardPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentId, setDepartmentId] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");

  const [activeTab, setActiveTab] = useState<ScorecardTab>("individual");
  const [performanceTab, setPerformanceTab] = useState<PerformanceTab>("Q1");
  const [perspectivePages, setPerspectivePages] = useState<Record<Perspective, number>>({
    Financial: 0,
    Customer: 0,
    InternalProcess: 0,
    LearningAndGrowth: 0
  });
  const { containerWidth, attachTableContainerRef } = useTableContainerWidth();
  const { pinObjectives, setPinObjectives, freezeTier, freezeTierMessage } = useScorecardObjectivePin({
    containerWidth,
    wideMonthView: performanceTab === "halfYear"
  });

  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loadingGrid, setLoadingGrid] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);
  const [lineFilters, setLineFilters] = useState<ScorecardLineFilterState>(DEFAULT_LINE_FILTERS);
  const [perspectiveSearch, setPerspectiveSearch] = useState<Record<Perspective, string>>({
    Financial: "",
    Customer: "",
    InternalProcess: "",
    LearningAndGrowth: ""
  });
  const [collapsedInitiativeParents, setCollapsedInitiativeParents] = useState<Record<string, boolean>>({});
  const [versionConflict, setVersionConflict] = useState<{ labels: string[] } | null>(null);

  const [monthDrafts, setMonthDrafts] = useState<Record<string, Record<MonthKey, string>>>({});
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [savingTargetRowKey, setSavingTargetRowKey] = useState<string | null>(null);
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [inFlightScorecardIds, setInFlightScorecardIds] = useState<ReadonlySet<string>>(() => new Set());
  const [crudStatus, setCrudStatus] = useState<CrudStatus>({ kind: "idle" });
  const [evidenceModal, setEvidenceModal] = useState<{
    rowKey: string;
    departmentKpiId?: string;
    corporateKpiId?: string;
    initiativeId?: string;
    kpiTitle: string;
  } | null>(null);
  const [standardsModal, setStandardsModal] = useState<{
    rowKey: string;
    departmentKpiId: string;
    kpiTitle: string;
  } | null>(null);
  const [expandedEvidenceRowKey, setExpandedEvidenceRowKey] = useState<string | null>(null);
  const [expandedReviewRowKey, setExpandedReviewRowKey] = useState<string | null>(null);
  const [evidencePreview, setEvidencePreview] = useState<
    Record<
      string,
      {
        loading: boolean;
        items: Array<{ id: string; fileName: string; ownerName: string; scorecardId: string }>;
        narratives: Array<{
          id: string;
          summary: string;
          correctiveAction: string;
          timeline: string;
          ownerName: string;
          updatedAt: string;
          attachments: Array<{ id: string; fileName: string }>;
        }>;
      }
    >
  >({});
  const persistedDraftsRef = useRef<Record<string, Record<MonthKey, string>>>({});
  const scorecardVersionsRef = useRef<Record<string, number>>({});
  const monthDraftsRef = useRef<Record<string, Record<MonthKey, string>>>({});
  /** Months the user explicitly edited — only these are sent on save. */
  const touchedMonthsRef = useRef<Record<string, Set<MonthKey>>>({});
  const inFlightSavesRef = useRef<Set<string>>(new Set());
  const silentRefreshTimerRef = useRef<number | null>(null);
  const gridLoadSeqRef = useRef(0);
  const focusRestoreRef = useRef<{ scorecardId: string; monthKey: MonthKey; caret: number | null } | null>(
    null
  );
  const crudDismissTimerRef = useRef<number | null>(null);

  const showCrudStatus = useCallback((next: Exclude<CrudStatus, { kind: "idle" }>) => {
    if (crudDismissTimerRef.current) {
      window.clearTimeout(crudDismissTimerRef.current);
      crudDismissTimerRef.current = null;
    }
    setCrudStatus(next);
    if (next.kind === "success") {
      crudDismissTimerRef.current = window.setTimeout(() => {
        setCrudStatus({ kind: "idle" });
        crudDismissTimerRef.current = null;
      }, 4000);
    }
  }, []);

  const viewingSelf = !!me && (me.id === selectedUserId || !selectedUserId);
  const selectedEmployee = users.find((user) => user.id === selectedUserId) ?? null;
  const canEditMonths = activeTab === "individual" && viewingSelf;
  const canContributeEvidence = activeTab === "individual" && viewingSelf;
  const { summary: notificationSummary, reload: reloadNotifications } = useNotificationSummary(fyId || undefined);
  const scorecardPrintRootId = "staff-scorecard-print-root";

  const evidenceTargetForRow = useCallback((row: ScorecardGridRow) => {
    const departmentKpiId = row.departmentKpiId ?? row.performance?.departmentKpiId ?? null;
    if (departmentKpiId) {
      return { kind: "department" as const, departmentKpiId };
    }
    if (activeTab === "corporate" && row.rowType === "child" && row.initiativeId) {
      return {
        kind: "corporate" as const,
        corporateKpiId: row.corporateKpiId,
        initiativeId: row.initiativeId
      };
    }
    return null;
  }, [activeTab]);

  const openEvidenceModal = useCallback((row: ScorecardGridRow) => {
    const target = evidenceTargetForRow(row);
    if (!target) return;
    if (target.kind === "department") {
      setEvidenceModal({
        rowKey: row.rowKey,
        departmentKpiId: target.departmentKpiId,
        kpiTitle: row.initiativeTitle || row.kpiTitle
      });
      return;
    }
    setEvidenceModal({
      rowKey: row.rowKey,
      corporateKpiId: target.corporateKpiId,
      initiativeId: target.initiativeId,
      kpiTitle: row.initiativeTitle || row.kpiTitle
    });
  }, [evidenceTargetForRow]);

  const openStandardsModal = useCallback((row: ScorecardGridRow) => {
    const departmentKpiId = row.departmentKpiId ?? row.performance?.departmentKpiId;
    if (!departmentKpiId || !row.isStandardsKpi) return;
    setStandardsModal({
      rowKey: row.rowKey,
      departmentKpiId,
      kpiTitle: row.initiativeTitle || row.kpiTitle
    });
  }, []);

  const closeStandardsModal = useCallback(() => {
    setStandardsModal(null);
  }, []);

  const loadEvidencePreview = useCallback(
    async (row: ScorecardGridRow) => {
      const target = evidenceTargetForRow(row);
      if (!target || !fyId) return;
      setEvidencePreview((prev) => ({
        ...prev,
        [row.rowKey]: {
          loading: true,
          items: prev[row.rowKey]?.items ?? [],
          narratives: prev[row.rowKey]?.narratives ?? []
        }
      }));
      try {
        const params = new URLSearchParams({ fiscalYearId: fyId });
        const path =
          target.kind === "department"
            ? `/api/kpi-lines/${target.departmentKpiId}/evidence?${params.toString()}`
            : (() => {
                params.set("initiativeId", target.initiativeId);
                return `/api/corporate-kpis/${target.corporateKpiId}/evidence?${params.toString()}`;
              })();
        const data = await apiJson<{
          artifacts: Array<{ id: string; fileName: string; scorecardId: string; owner: { name: string } }>;
          narratives?: Array<{
            scorecardId: string;
            summary: string;
            correctiveAction: string;
            timeline: string;
            updatedAt: string;
            owner: { name: string };
          }>;
        }>(path);
        setEvidencePreview((prev) => ({
          ...prev,
          [row.rowKey]: {
            loading: false,
            items: data.artifacts.map((a) => ({
              id: a.id,
              fileName: a.fileName,
              ownerName: a.owner.name,
              scorecardId: a.scorecardId
            })),
            narratives: (data.narratives ?? []).map((n) => ({
              id: n.scorecardId,
              summary: n.summary,
              correctiveAction: n.correctiveAction,
              timeline: n.timeline,
              ownerName: n.owner.name,
              updatedAt: n.updatedAt,
              attachments: data.artifacts
                .filter((artifact) => artifact.scorecardId === n.scorecardId)
                .map((artifact) => ({ id: artifact.id, fileName: artifact.fileName }))
            }))
          }
        }));
      } catch {
        setEvidencePreview((prev) => ({
          ...prev,
          [row.rowKey]: { loading: false, items: [], narratives: [] }
        }));
      }
    },
    [evidenceTargetForRow, fyId]
  );

  const closeEvidenceModal = useCallback(() => {
    setEvidenceModal(null);
    if (expandedEvidenceRowKey) {
      const row = grid?.rows.find((r) => r.rowKey === expandedEvidenceRowKey);
      if (row) void loadEvidencePreview(row);
    }
  }, [expandedEvidenceRowKey, grid?.rows, loadEvidencePreview]);

  const handleEvidenceChanged = useCallback(() => {
    const rowKey = evidenceModal?.rowKey ?? expandedEvidenceRowKey;
    if (!rowKey) return;
    const row = grid?.rows.find((r) => r.rowKey === rowKey);
    if (row) void loadEvidencePreview(row);
    showCrudStatus({ kind: "success", message: "Evidence updated." });
  }, [evidenceModal?.rowKey, expandedEvidenceRowKey, grid?.rows, loadEvidencePreview, showCrudStatus]);

  const toggleEvidencePreview = useCallback(
    (row: ScorecardGridRow) => {
      if (expandedEvidenceRowKey === row.rowKey) {
        setExpandedEvidenceRowKey(null);
        return;
      }
      setExpandedEvidenceRowKey(row.rowKey);
      void loadEvidencePreview(row);
    },
    [expandedEvidenceRowKey, loadEvidencePreview]
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(user.role, "Manager");
      const [fyRows, deptRows, userRows] = await Promise.all([
        apiJson<Fy[]>(`/api/ref/fiscal-years${elevated ? "?all=1" : ""}`),
        apiJson<Department[]>("/api/ref/departments"),
        apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[])
      ]);
      setMe(user);
      setFys(fyRows);
      setDepartments(deptRows);
      setUsers(userRows);
      setSelectedUserId(user.id);
      setFyId((prev) => {
        if (prev && fyRows.some((row) => row.id === prev)) return prev;
        return fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      });
      setDepartmentId((prev) => (prev && deptRows.some((d) => d.id === prev) ? prev : (deptRows[0]?.id ?? "")));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const applyGridDrafts = useCallback(
    (rows: ScorecardGridRow[], options?: { preserveDirtyDrafts?: boolean }) => {
      const drafts: Record<string, Record<MonthKey, string>> = {};
      const persisted = { ...persistedDraftsRef.current };
      const versions = { ...scorecardVersionsRef.current };
      const touched = { ...touchedMonthsRef.current };
      for (const row of rows) {
        const scorecardId = row.performance?.scorecardId;
        if (!scorecardId || !row.performance) continue;
        const perf = row.performance;
        if (typeof perf.version === "number") {
          versions[scorecardId] = perf.version;
        }
        const serverDraft = Object.fromEntries(
          MONTH_KEYS.map((k) => [k, String(perf[k] ?? 0)])
        ) as Record<MonthKey, string>;
        const existingDraft = monthDraftsRef.current[scorecardId];
        const rowTouched = touched[scorecardId];
        const wasDirty =
          options?.preserveDirtyDrafts &&
          existingDraft &&
          persisted[scorecardId] &&
          rowTouched &&
          rowTouched.size > 0 &&
          [...rowTouched].some(
            (monthKey) => persisted[scorecardId][monthKey] !== existingDraft[monthKey]
          );
        if (wasDirty) {
          drafts[scorecardId] = existingDraft;
        } else {
          drafts[scorecardId] = serverDraft;
          persisted[scorecardId] = serverDraft;
          delete touched[scorecardId];
        }
      }
      setMonthDrafts(drafts);
      monthDraftsRef.current = drafts;
      persistedDraftsRef.current = persisted;
      scorecardVersionsRef.current = versions;
      touchedMonthsRef.current = touched;
    },
    []
  );

  const loadGrid = useCallback(
    async (options?: { silent?: boolean; preserveDirtyDrafts?: boolean }) => {
      if (!fyId) {
        setGrid(null);
        return;
      }
      if (activeTab === "department" && !departmentId) {
        setGrid(null);
        return;
      }
      const loadSeq = ++gridLoadSeqRef.current;
      if (!options?.silent) {
        setLoadingGrid(true);
      }
      setGridError(null);
      try {
        const params = new URLSearchParams({ level: activeTab, fiscalYearId: fyId });
        if (activeTab === "individual") {
          params.set("userId", selectedUserId || me?.id || "");
        }
        if (activeTab === "department") {
          params.set("departmentId", departmentId);
        }
        const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
        if (loadSeq !== gridLoadSeqRef.current) return;
        setGrid(data);
        applyGridDrafts(data.rows, { preserveDirtyDrafts: options?.preserveDirtyDrafts });
      } catch (e) {
        if (loadSeq !== gridLoadSeqRef.current) return;
        setGridError((e as Error).message);
        if (!options?.silent) {
          setGrid(null);
        }
      } finally {
        if (!options?.silent && loadSeq === gridLoadSeqRef.current) {
          setLoadingGrid(false);
        }
      }
    },
    [activeTab, applyGridDrafts, departmentId, fyId, me, selectedUserId]
  );

  const refreshGridSilently = useCallback(async () => {
    await loadGrid({ silent: true, preserveDirtyDrafts: true });
  }, [loadGrid]);

  const scheduleSilentRefresh = useCallback(() => {
    if (silentRefreshTimerRef.current) {
      window.clearTimeout(silentRefreshTimerRef.current);
    }
    silentRefreshTimerRef.current = window.setTimeout(() => {
      silentRefreshTimerRef.current = null;
      void refreshGridSilently();
    }, 450);
  }, [refreshGridSilently]);

  const markScorecardSaveInFlight = useCallback((scorecardId: string) => {
    inFlightSavesRef.current.add(scorecardId);
    setInFlightScorecardIds(new Set(inFlightSavesRef.current));
  }, []);

  const clearScorecardSaveInFlight = useCallback((scorecardId: string) => {
    inFlightSavesRef.current.delete(scorecardId);
    setInFlightScorecardIds(new Set(inFlightSavesRef.current));
  }, []);

  const handleStandardsSaved = useCallback(() => {
    showCrudStatus({
      kind: "success",
      message: "Standards register saved — monthly performance synced for everyone on the line."
    });
    void loadGrid({ silent: true, preserveDirtyDrafts: true });
  }, [loadGrid, showCrudStatus]);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  useEffect(() => {
    if (!loading && fyId) void Promise.resolve().then(() => loadGrid());
  }, [loadGrid, loading, fyId]);

  useEffect(() => {
    setPerspectivePages({
      Financial: 0,
      Customer: 0,
      InternalProcess: 0,
      LearningAndGrowth: 0
    });
  }, [activeTab, fyId, performanceTab, selectedUserId, departmentId]);

  useEffect(() => {
    setLineFilters(DEFAULT_LINE_FILTERS);
    setVersionConflict(null);
  }, [activeTab, fyId, selectedUserId, departmentId]);

  const filteredRows = useMemo(
    () => filterScorecardRows(grid?.rows ?? [], lineFilters),
    [grid?.rows, lineFilters]
  );

  const groupedByPerspective = useMemo(() => {
    const grouped = new Map<Perspective, ScorecardGridRow[]>();
    for (const key of PERSPECTIVE_ORDER) grouped.set(key, []);
    for (const row of filteredRows) {
      const existing = grouped.get(row.perspective) ?? [];
      grouped.set(row.perspective, [...existing, row]);
    }
    return grouped;
  }, [filteredRows]);

  /** Roll up parent KPI line weights and weighted scores per BSC quadrant (perspective). */
  const perspectiveAggregates = useMemo(() => {
    const agg: Record<Perspective, PerspectiveAggregate> = {
      Financial: emptyPerspectiveAggregate(),
      Customer: emptyPerspectiveAggregate(),
      InternalProcess: emptyPerspectiveAggregate(),
      LearningAndGrowth: emptyPerspectiveAggregate()
    };
    for (const row of grid?.rows ?? []) {
      if (row.rowType !== "parent") continue;
      const bucket = agg[row.perspective];
      bucket.weight += Number(row.weight) || 0;
      const perf = row.performance;
      if (!perf) continue;
      bucket.q1Weighted += Number(perf.q1Weighted) || 0;
      bucket.q2Weighted += Number(perf.q2Weighted) || 0;
      bucket.q3Weighted += Number(perf.q3Weighted) || 0;
      bucket.q4Weighted += Number(perf.q4Weighted) || 0;
      bucket.halfYearWeighted += periodWeightedFromPerformance(perf, "halfYear", Number(row.weight) || 0, {
        measure: row.measure,
        annualTarget: row.targetOutput
      });
      bucket.cumulativeWeighted += Number(perf.cumulativeWeighted) || 0;
    }
    return agg;
  }, [grid?.rows]);

  const grandAggregate = useMemo(() => {
    return PERSPECTIVE_ORDER.reduce<PerspectiveAggregate>(
      (total, perspective) => {
        const row = perspectiveAggregates[perspective];
        total.weight += row.weight;
        total.q1Weighted += row.q1Weighted;
        total.q2Weighted += row.q2Weighted;
        total.q3Weighted += row.q3Weighted;
        total.q4Weighted += row.q4Weighted;
        total.halfYearWeighted += row.halfYearWeighted;
        total.cumulativeWeighted += row.cumulativeWeighted;
        return total;
      },
      emptyPerspectiveAggregate()
    );
  }, [perspectiveAggregates]);

  const draftKeyForRow = (row: ScorecardGridRow) => row.performance?.scorecardId ?? row.rowKey;

  /** Full 12-month draft — in-flight edits win, then persisted baseline, then grid row. */
  const baseDraftForRow = useCallback((row: ScorecardGridRow, perf: ScorecardPerformance): Record<MonthKey, string> => {
    const key = draftKeyForRow(row);
    const inFlight = monthDraftsRef.current[key];
    const persisted = persistedDraftsRef.current[key];
    const source = inFlight ?? persisted;
    return Object.fromEntries(
      MONTH_KEYS.map((monthKey) => [monthKey, source?.[monthKey] ?? String(perf[monthKey] ?? 0)])
    ) as Record<MonthKey, string>;
  }, []);

  /** Standalone KPI lines use a single parent row with departmentKpiId; initiative KPIs use child rows. */
  const isPerformanceLine = (row: ScorecardGridRow) =>
    row.rowType === "child" || (row.rowType === "parent" && !!row.departmentKpiId);

  const isRowEditable = useCallback(
    (row: ScorecardGridRow) =>
      canEditMonths &&
      isPerformanceLine(row) &&
      canEditScorecardMonths({
        isStandardsKpi: row.isStandardsKpi,
        isProcessOwner: row.isProcessOwner,
        performance: row.performance
      }),
    [canEditMonths]
  );

  const isRowSaving = useCallback(
    (row: ScorecardGridRow) => {
      if (savingAll) return true;
      if (savingRowKey === row.rowKey) return true;
      const scorecardId = row.performance?.scorecardId;
      return scorecardId != null && inFlightScorecardIds.has(scorecardId);
    },
    [inFlightScorecardIds, savingAll, savingRowKey]
  );

  const restoreMonthInputFocus = useCallback(() => {
    const target = focusRestoreRef.current;
    if (!target) return;
    const el = document.querySelector<HTMLInputElement>(
      `input[data-scorecard-id="${target.scorecardId}"][data-month-key="${target.monthKey}"]`
    );
    if (el) {
      el.focus();
      if (target.caret != null) {
        const pos = Math.min(target.caret, el.value.length);
        el.setSelectionRange(pos, pos);
      }
    }
    focusRestoreRef.current = null;
  }, []);

  const markMonthTouched = useCallback((rowKey: string, monthKey: MonthKey) => {
    const prior = touchedMonthsRef.current[rowKey] ?? new Set<MonthKey>();
    if (prior.has(monthKey)) return;
    touchedMonthsRef.current = {
      ...touchedMonthsRef.current,
      [rowKey]: new Set([...prior, monthKey])
    };
  }, []);

  const isRowDirty = useCallback((row: ScorecardGridRow, draft?: Record<MonthKey, string>) => {
    const key = draftKeyForRow(row);
    const persisted = persistedDraftsRef.current[key];
    const current = draft ?? monthDraftsRef.current[key];
    const touched = touchedMonthsRef.current[key];
    if (!persisted || !current || !touched?.size) return false;
    return [...touched].some((monthKey) => persisted[monthKey] !== current[monthKey]);
  }, []);

  const dirtyEditableRows = useMemo(() => {
    if (!canEditMonths || !grid?.rows) return [] as ScorecardGridRow[];
    return grid.rows.filter((row) => {
      const draft = monthDrafts[draftKeyForRow(row)];
      return isRowEditable(row) && isRowDirty(row, draft);
    });
  }, [canEditMonths, grid?.rows, isRowDirty, isRowEditable, monthDrafts]);

  const hasPendingChanges = dirtyEditableRows.length > 0;
  const showFloatingSave = canEditMonths && hasPendingChanges;
  const crudStatusVisible = crudStatus.kind !== "idle";

  const saveRowMonths = useCallback(
    async (
      row: ScorecardGridRow,
      options?: { silent?: boolean; force?: boolean; skipRefresh?: boolean; skipNotify?: boolean }
    ) => {
      const scorecardId = row.performance?.scorecardId;
      const key = draftKeyForRow(row);
      const draft = monthDraftsRef.current[key];
      if (!scorecardId) {
        const message = "No scorecard record exists for this line yet. Reload the page and try again.";
        if (!options?.silent) {
          setGridError(message);
          showCrudStatus({ kind: "error", message });
        }
        throw new Error(message);
      }
      if (!draft) {
        if (!options?.silent) {
          const message = "Nothing to save for this line.";
          setGridError(message);
          showCrudStatus({ kind: "error", message });
        }
        return;
      }
      if (
        !canEditScorecardMonths({
          isStandardsKpi: row.isStandardsKpi,
          isProcessOwner: row.isProcessOwner,
          performance: row.performance
        })
      ) {
        const message = row.isStandardsKpi
          ? "Only the KPI owner may enter official standards counts on this line."
          : "Only the KPI owner may enter official actuals for this line.";
        showCrudStatus({ kind: "error", message });
        if (!options?.silent) {
          setGridError(message);
        }
        return;
      }
      if (!options?.force && !isRowDirty(row, draft)) return;
      if (inFlightSavesRef.current.has(scorecardId)) return;

      const version =
        scorecardVersionsRef.current[scorecardId] ?? row.performance?.version;
      if (version == null) {
        const message = "Missing scorecard version — reload the page and try again.";
        if (!options?.silent) {
          setGridError(message);
          showCrudStatus({ kind: "error", message });
        }
        throw new Error(message);
      }
      const persisted = persistedDraftsRef.current[key];
      if (!persisted) {
        const message = "Missing saved baseline for this line — reload the page and try again.";
        if (!options?.silent) {
          setGridError(message);
          showCrudStatus({ kind: "error", message });
        }
        throw new Error(message);
      }
      const touched = touchedMonthsRef.current[key];
      const body: Record<string, number> = { version };
      if (touched?.size) {
        for (const monthKey of touched) {
          if (persisted[monthKey] === draft[monthKey]) continue;
          body[monthKey] = monthValueForSave(draft[monthKey] ?? persisted[monthKey], row.measure);
        }
      }
      if (Object.keys(body).length <= 1) {
        if (!options?.silent) {
          showCrudStatus({ kind: "success", message: "No month changes to save." });
        }
        return false;
      }

      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement &&
        active.dataset.scorecardId === scorecardId &&
        active.dataset.monthKey
      ) {
        focusRestoreRef.current = {
          scorecardId,
          monthKey: active.dataset.monthKey as MonthKey,
          caret: active.selectionStart
        };
      }

      markScorecardSaveInFlight(scorecardId);
      if (!options?.silent) {
        setSavingRowKey(row.rowKey);
      }
      if (!options?.silent) {
        setGridError(null);
        showCrudStatus({
          kind: "loading",
          message: `Saving ${row.initiativeTitle ?? row.kpiTitle}…`
        });
      }
      let notified = false;
      try {
        const updated = await apiJson<ScorecardMonthsPatchResponse>(`/api/scorecards/${scorecardId}/months`, {
          method: "PATCH",
          body: JSON.stringify(body)
        });
        const savedDraft = monthsResponseToDraft(updated);
        scorecardVersionsRef.current = {
          ...scorecardVersionsRef.current,
          [scorecardId]: updated.version
        };
        monthDraftsRef.current = { ...monthDraftsRef.current, [key]: savedDraft };
        persistedDraftsRef.current = {
          ...persistedDraftsRef.current,
          [key]: savedDraft
        };
        setMonthDrafts((prev) => ({ ...prev, [key]: savedDraft }));
        touchedMonthsRef.current = { ...touchedMonthsRef.current, [key]: new Set() };
        setGrid((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            rows: prev.rows.map((gridRow) => {
              if (gridRow.performance?.scorecardId !== scorecardId || !gridRow.performance) {
                return gridRow;
              }
              return {
                ...gridRow,
                performance: {
                  ...gridRow.performance,
                  month1: updated.month1,
                  month2: updated.month2,
                  month3: updated.month3,
                  month4: updated.month4,
                  month5: updated.month5,
                  month6: updated.month6,
                  month7: updated.month7,
                  month8: updated.month8,
                  month9: updated.month9,
                  month10: updated.month10,
                  month11: updated.month11,
                  month12: updated.month12,
                  q1Total: updated.q1Total,
                  q2Total: updated.q2Total,
                  q3Total: updated.q3Total,
                  q4Total: updated.q4Total,
                  q1Achieve: updated.q1Achieve,
                  q2Achieve: updated.q2Achieve,
                  q3Achieve: updated.q3Achieve,
                  q4Achieve: updated.q4Achieve,
                  q1Weighted: updated.q1Weighted,
                  q2Weighted: updated.q2Weighted,
                  q3Weighted: updated.q3Weighted,
                  q4Weighted: updated.q4Weighted,
                  cumulativeTotal: updated.cumulativeTotal,
                  cumulativeAchieve: updated.cumulativeAchieve,
                  cumulativeWeighted: updated.cumulativeWeighted,
                  version: updated.version,
                  status: updated.status
                }
              };
            })
          };
        });
        if (!options?.skipRefresh) {
          await refreshGridSilently();
        }
        if (focusRestoreRef.current) {
          requestAnimationFrame(() => restoreMonthInputFocus());
        }
        if (!options?.silent && !options?.skipNotify) {
          const peerCount = updated.syncedPeerScorecards ?? 0;
          const lineLabel = row.initiativeTitle ?? row.kpiTitle;
          showCrudStatus({
            kind: "success",
            message:
              peerCount > 0
                ? `Saved ${lineLabel} — synced M1–M12 to ${peerCount} teammate${peerCount === 1 ? "" : "s"} on this KPI line (database updated).`
                : `Saved monthly performance for ${lineLabel}.`
          });
          notified = true;
        }
        return true;
      } catch (e) {
        const isConflict =
          e instanceof ApiRequestError &&
          (e.code === "VERSION_CONFLICT" || e.status === 409);
        if (isConflict) {
          await loadGrid({ silent: true });
          const label = row.initiativeTitle ?? row.kpiTitle;
          setVersionConflict((prev) => ({
            labels: [...new Set([...(prev?.labels ?? []), label])]
          }));
          const message =
            "This line was updated elsewhere — reloaded the latest values. Review your edits and save again.";
          setGridError(message);
          if (!options?.silent) {
            showCrudStatus({ kind: "error", message });
            notified = true;
          }
          throw e;
        }
        const message = (e as Error).message;
        setGridError(message);
        if (!options?.silent) {
          showCrudStatus({ kind: "error", message });
        }
        notified = true;
        throw e;
      } finally {
        clearScorecardSaveInFlight(scorecardId);
        if (!options?.silent) {
          setSavingRowKey(null);
          if (!notified) {
            setCrudStatus({ kind: "idle" });
          }
        }
      }
    },
    [clearScorecardSaveInFlight, isRowDirty, loadGrid, markScorecardSaveInFlight, refreshGridSilently, restoreMonthInputFocus, scheduleSilentRefresh, showCrudStatus]
  );

  const saveAllPendingChanges = useCallback(async () => {
    if (savingAll || savingRowKey !== null || inFlightScorecardIds.size > 0) return;
    const rowsToSave = (grid?.rows ?? []).filter((row) => isRowEditable(row) && isRowDirty(row));
    if (rowsToSave.length === 0) {
      showCrudStatus({ kind: "success", message: "No pending changes to save." });
      return;
    }
    setSavingAll(true);
    setGridError(null);
    showCrudStatus({
      kind: "loading",
      message: `Saving ${rowsToSave.length} KPI line${rowsToSave.length === 1 ? "" : "s"}…`
    });
    const failures: string[] = [];
    let savedCount = 0;
    try {
      for (const row of rowsToSave) {
        try {
          const saved = await saveRowMonths(row, {
            silent: true,
            force: true,
            skipRefresh: true,
            skipNotify: true
          });
          if (saved) savedCount += 1;
        } catch (e) {
          failures.push(`${row.initiativeTitle ?? row.kpiTitle}: ${(e as Error).message}`);
        }
      }
      await refreshGridSilently();
      if (failures.length > 0) {
        const message =
          failures.length === rowsToSave.length
            ? failures[0] ?? "Could not save your changes."
            : `Saved ${rowsToSave.length - failures.length} of ${rowsToSave.length} lines. ${failures[0]}`;
        showCrudStatus({ kind: "error", message });
        setGridError(message);
      } else if (savedCount === 0) {
        showCrudStatus({ kind: "success", message: "No month changes to save." });
      } else {
        showCrudStatus({
          kind: "success",
          message: `Saved ${savedCount} KPI line${savedCount === 1 ? "" : "s"}.`
        });
      }
    } finally {
      setSavingAll(false);
    }
  }, [grid?.rows, inFlightScorecardIds.size, isRowDirty, isRowEditable, refreshGridSilently, saveRowMonths, showCrudStatus, savingAll, savingRowKey]);

  const saveTargetOutput = useCallback(
    async (row: ScorecardGridRow) => {
      if (!isRowEditable(row) || !row.performance?.scorecardId) return;
      const draft = targetDrafts[row.rowKey] ?? String(row.targetOutput);
      const nextTarget = Number(draft);
      if (!Number.isFinite(nextTarget) || nextTarget < 0) {
        showCrudStatus({ kind: "error", message: "Target output must be a valid non-negative number." });
        return;
      }
      if (Math.abs(nextTarget - Number(row.targetOutput)) < 0.0001) {
        setTargetDrafts((prev) => {
          const next = { ...prev };
          delete next[row.rowKey];
          return next;
        });
        return;
      }
      if (row.performance.version == null) {
        showCrudStatus({ kind: "error", message: "Missing scorecard version — reload the page and try again." });
        return;
      }

      setSavingTargetRowKey(row.rowKey);
      showCrudStatus({ kind: "loading", message: `Saving target output for ${row.initiativeTitle ?? row.kpiTitle}…` });
      try {
        await apiJson(`/api/scorecards/${row.performance.scorecardId}/target-output`, {
          method: "PATCH",
          body: JSON.stringify({
            targetOutput: nextTarget,
            version: row.performance.version
          })
        });
        setTargetDrafts((prev) => {
          const next = { ...prev };
          delete next[row.rowKey];
          return next;
        });
        showCrudStatus({ kind: "success", message: "Target output updated." });
        await loadGrid({ silent: true, preserveDirtyDrafts: true });
      } catch (e) {
        const message =
          e instanceof ApiRequestError && e.status === 409
            ? "This target was updated elsewhere — reload and review before saving again."
            : e instanceof Error
              ? e.message
              : "Could not save target output.";
        showCrudStatus({ kind: "error", message });
        setGridError(message);
      } finally {
        setSavingTargetRowKey(null);
      }
    },
    [isRowEditable, loadGrid, showCrudStatus, targetDrafts]
  );

  const commitRowMonthsOnLeave = useCallback(
    (row: ScorecardGridRow, perf: ScorecardPerformance, monthKey: MonthKey, relatedTarget: EventTarget | null) => {
      const rowElement = document.querySelector<HTMLTableRowElement>(`tr[data-row-key="${row.rowKey}"]`);
      if (rowElement && relatedTarget instanceof Node && rowElement.contains(relatedTarget)) {
        return;
      }
      const rowKey = draftKeyForRow(row);
      const current = monthDraftsRef.current[rowKey]?.[monthKey] ?? String(perf[monthKey]);
      if (isPercentageMeasure(row.measure)) {
        const clamped = String(monthValueForSave(current, row.measure));
        if (clamped !== current) {
          const nextDraft = {
            ...baseDraftForRow(row, perf),
            [monthKey]: clamped
          };
          markMonthTouched(rowKey, monthKey);
          monthDraftsRef.current = { ...monthDraftsRef.current, [rowKey]: nextDraft };
          setMonthDrafts((prev) => ({ ...prev, [rowKey]: nextDraft }));
        }
      }
      if (!isRowDirty(row)) return;
      void saveRowMonths(row, { silent: true, force: true, skipRefresh: true })
        .then((saved) => {
          if (saved) scheduleSilentRefresh();
        })
        .catch((e) => {
          showCrudStatus({
            kind: "error",
            message: `Could not save ${row.initiativeTitle ?? row.kpiTitle}: ${(e as Error).message}`
          });
        });
    },
    [baseDraftForRow, isRowDirty, markMonthTouched, saveRowMonths, scheduleSilentRefresh, showCrudStatus]
  );

  useEffect(
    () => () => {
      if (crudDismissTimerRef.current) {
        window.clearTimeout(crudDismissTimerRef.current);
      }
    },
    []
  );

  const renderKri = (
    perf: ScorecardPerformance,
    period: PerformanceTab,
    targetOutput: number,
    measure: string,
    lineWeight: number
  ) => {
    const status = kriForPerformancePeriod(perf, period, targetOutput, measure, {
      lineWeight,
      suppressCumulativeKri: period === "cumulative"
    });
    return (
      <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(status)}`}>
        {status ?? "—"}
      </span>
    );
  };

  const renderAchievement = (
    achieve: number,
    uncappedAchieve?: number
  ) => (
    <ScorecardAchievementPercent achievePercent={achieve} uncappedAchievePercent={uncappedAchieve} compact />
  );

  const renderPerformanceMetrics = (
    perf: ScorecardPerformance,
    period: PerformanceDisplayPeriod,
    lineWeight: number,
    row: ScorecardGridRow
  ) => {
    const display = linePerformanceDisplay(perf, period, row.targetOutput, lineWeight, row.measure);
    if (!display) return null;
    return (
      <>
        <td className="p-2 tabular-nums">
          {renderAchievement(display.achieve, display.uncappedAchieve)}
        </td>
        <td className="p-2">
          <ScorecardWeightedScore
            weighted={display.weighted}
            achievePercent={display.achieve}
            weight={lineWeight}
            className="font-medium"
            compact
          />
        </td>
      </>
    );
  };

  const renderMonthInput = (row: ScorecardGridRow, perf: ScorecardPerformance, key: MonthKey, monthNum: number) => {
    const scorecardId = row.performance?.scorecardId ?? "";
    const rowSaving = isRowSaving(row);
    const inputsLocked = rowSaving || savingAll;
    return (
    <td key={key} className="min-w-[5.5rem] p-1 tabular-nums">
      <input
        type="number"
        step="any"
        min={0}
        max={isPercentageMeasure(row.measure) ? 100 : undefined}
        disabled={inputsLocked}
        data-scorecard-id={scorecardId}
        data-month-key={key}
        className={performanceMonthInputClass({ saving: rowSaving })}
        value={monthDrafts[draftKeyForRow(row)]?.[key] ?? String(perf[key])}
        onChange={(e) => {
          if (inputsLocked) return;
          const rowKey = draftKeyForRow(row);
          markMonthTouched(rowKey, key);
          const nextDraft = {
            ...baseDraftForRow(row, perf),
            [key]: e.target.value
          };
          monthDraftsRef.current = { ...monthDraftsRef.current, [rowKey]: nextDraft };
          setMonthDrafts((prev) => ({ ...prev, [rowKey]: nextDraft }));
        }}
        onBlur={(e) => {
          if (inputsLocked) return;
          commitRowMonthsOnLeave(row, perf, key, e.relatedTarget);
        }}
        onWheel={(e) => e.currentTarget.blur()}
        aria-label={`Month ${monthNum}`}
        aria-busy={rowSaving}
      />
    </td>
  );
  };

  const renderMonthCell = (row: ScorecardGridRow, perf: ScorecardPerformance, key: MonthKey, monthNum: number) => {
    if (isRowEditable(row)) return renderMonthInput(row, perf, key, monthNum);
    return (
      <td key={key} className="p-2 tabular-nums text-slate-700">
        {fmt(Number(perf[key]))}
      </td>
    );
  };

  const renderPerformanceCells = (row: ScorecardGridRow) => {
    const perf = row.performance;
    const lineWeight = Number(row.weight) || 0;
    const emptyCell = (key: string) => <td key={key} className="p-2 text-slate-300">—</td>;

    if (!perf) {
      if (performanceTab === "cumulative") {
        return (
          <>
            {emptyCell("q1w")}{emptyCell("q2w")}{emptyCell("q3w")}{emptyCell("q4w")}
            {emptyCell("kri")}{emptyCell("ach")}{emptyCell("cw")}
          </>
        );
      }
      if (performanceTab === "halfYear") {
        return (
          <>
            {visibleMonthsForPeriod("halfYear").map((k, i) => emptyCell(`m-${i}`))}
            {emptyCell("total")}{emptyCell("kri")}{emptyCell("ach")}{emptyCell("w")}
          </>
        );
      }
      if (performanceTab === "all") {
        return (
          <>
            {visibleMonthsForPeriod("all").map((k, i) => emptyCell(`m-${i}`))}
            {emptyCell("total")}{emptyCell("kri")}{emptyCell("ach")}{emptyCell("w")}
          </>
        );
      }
      if (!isQuarterTab(performanceTab)) {
        return null;
      }
      const q = QUARTER_CONFIG[performanceTab];
      return (
        <>
          {q.months.map((k, i) => emptyCell(`m-${i}`))}
          {emptyCell("total")}{emptyCell("kri")}{emptyCell("ach")}{emptyCell("w")}
        </>
      );
    }

    if (performanceTab === "cumulative") {
      return (
        <>
          <td className="p-2 tabular-nums">{fmt(perf.q1Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q2Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q3Weighted)}</td>
          <td className="p-2 tabular-nums">{fmt(perf.q4Weighted)}</td>
          <td className="p-2">{renderKri(perf, "cumulative", row.targetOutput, row.measure, lineWeight)}</td>
          {renderPerformanceMetrics(perf, "cumulative", lineWeight, row)}
        </>
      );
    }

    if (performanceTab === "halfYear") {
      const months = visibleMonthsForPeriod("halfYear");
      const display = linePerformanceDisplay(perf, "halfYear", row.targetOutput, lineWeight, row.measure);
      return (
        <>
          {months.map((key) => renderMonthCell(row, perf, key, Number(key.replace("month", ""))))}
          <td className="p-2 tabular-nums font-medium">{fmt(display?.total ?? 0)}</td>
          <td className="p-2">{renderKri(perf, "halfYear", row.targetOutput, row.measure, lineWeight)}</td>
          {display ? renderPerformanceMetrics(perf, "halfYear", lineWeight, row) : null}
        </>
      );
    }

    if (performanceTab === "all") {
      const months = visibleMonthsForPeriod("all");
      const display = linePerformanceDisplay(perf, "all", row.targetOutput, lineWeight, row.measure);
      return (
        <>
          {months.map((key) => renderMonthCell(row, perf, key, Number(key.replace("month", ""))))}
          <td className="p-2 tabular-nums font-medium">{fmt(display?.total ?? 0)}</td>
          <td className="p-2">{renderKri(perf, "all", row.targetOutput, row.measure, lineWeight)}</td>
          {display ? renderPerformanceMetrics(perf, "all", lineWeight, row) : null}
        </>
      );
    }

    if (!isQuarterTab(performanceTab)) {
      return null;
    }

    const q = QUARTER_CONFIG[performanceTab];
    const total = Number(perf[q.totalKey]);

    return (
      <>
        {q.months.map((key) => renderMonthCell(row, perf, key, Number(key.replace("month", ""))))}
        <td className="p-2 tabular-nums font-medium">{fmt(total)}</td>
        <td className="p-2">{renderKri(perf, performanceTab, row.targetOutput, row.measure, lineWeight)}</td>
        {renderPerformanceMetrics(perf, performanceTab, lineWeight, row)}
      </>
    );
  };

  /** Weighted score of an aggregate for the currently selected performance view (capped at 100). */
  const weightedForActiveTab = (aggregate: PerspectiveAggregate): number => {
    let raw: number;
    switch (performanceTab) {
      case "Q1": raw = aggregate.q1Weighted; break;
      case "Q2": raw = aggregate.q2Weighted; break;
      case "Q3": raw = aggregate.q3Weighted; break;
      case "Q4": raw = aggregate.q4Weighted; break;
      case "halfYear": raw = aggregate.halfYearWeighted; break;
      case "cumulative": raw = (aggregate.q1Weighted + aggregate.q2Weighted + aggregate.q3Weighted + aggregate.q4Weighted) / 4; break;
      case "all": raw = aggregate.cumulativeWeighted; break;
      default: raw = aggregate.cumulativeWeighted;
    }
    return Math.min(Math.max(0, raw), 100);
  };

  const activeTabLabel = DO_PERIOD_TABS.find((t) => t.key === performanceTab)?.label ?? performanceTab;
  const selectedFy = fys.find((fy) => fy.id === fyId);
  const selectedUser = users.find((user) => user.id === selectedUserId);
  const printDepartment =
    selectedUser?.department?.name ??
    grid?.rows.find((row) => row.department)?.department ??
    "—";
  const printMetadata = useMemo(
    () => ({
      title: levelTitle[activeTab],
      quarter: activeTabLabel,
      userName: selectedUser?.name ?? me?.name ?? "—",
      department: printDepartment,
      strategicPeriod: selectedFy?.strategicPeriod?.name ?? "—",
      fiscalYear: selectedFy ? `FY ${selectedFy.year}` : "—"
    }),
    [activeTab, activeTabLabel, me?.name, printDepartment, selectedFy, selectedUser?.name]
  );

  const handleExportPdf = useCallback(() => {
    if (!grid || grid.rows.length === 0) return;
    downloadStaffScorecardPdf({
      fileName: `${levelTitle[activeTab].replace(/\s+/g, "-")}-${(selectedUser?.name ?? "export").replace(/\s+/g, "-")}-FY${selectedFy?.year ?? ""}`,
      metadata: printMetadata,
      groupedByPerspective,
      performanceTab
    });
  }, [activeTab, grid, groupedByPerspective, performanceTab, printMetadata, selectedFy?.year, selectedUser?.name]);

  const quadrantTotalCards = quadrantCardsForPhase("do");

  const jumpToScorecardLines = () => {
    const el = document.getElementById(scorecardPrintRootId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const jumpSections = useMemo(
    () => [
      { id: "workspace-scope-filters", label: "Scope" },
      { id: "workspace-filters", label: "Search" },
      { id: "workspace-performance", label: "Period" },
      ...(grid && grid.rows.length > 0 ? [{ id: "workspace-quadrant-totals", label: "Quadrants" }] : []),
      ...(grid && grid.rows.length > 0
        ? [{ id: scorecardPrintRootId, label: "KPI lines", badge: String(filteredRows.length) }]
        : []),
      ...(grid && grid.rows.length > 0
        ? PERSPECTIVE_ORDER.map((perspective) => ({
            id: `perspective-${perspective}`,
            label: PERSP_LABEL[perspective]
          }))
        : [])
    ],
    [filteredRows.length, grid]
  );

  if (loading) {
    return <p className="text-sm text-slate-600" role="status">Loading scorecard workspace…</p>;
  }

  if (error || !me) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900" role="alert">
        <p className="font-medium">Could not load workspace</p>
        <p className="text-sm">{error ?? "Please sign in again."}</p>
      </div>
    );
  }

  const normalizedRole = normalizeAppRole(me.role);
  if (!normalizedRole || !["Employee", "Manager", "CEO", "SystemAdmin"].includes(normalizedRole)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Scorecard workspace unavailable</p>
        <p className="text-sm">Your role does not have access to the Do phase scorecards.</p>
      </div>
    );
  }

  return (
    <div className={showFloatingSave ? "space-y-6 pb-28 md:pb-32" : "space-y-6"}>
      {crudStatusVisible ? (
        <div className="fixed right-4 top-4 z-[100] max-w-sm" role="status" aria-live="polite">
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
                {crudStatus.kind === "loading" ? "Working…" : crudStatus.kind === "success" ? "Saved" : "Error"}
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
                onClick={() => setCrudStatus({ kind: "idle" })}
                aria-label="Dismiss notification"
                className="rounded text-slate-500 transition hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {versionConflict ? (
        <VersionConflictBanner
          lineLabels={versionConflict.labels}
          onDismiss={() => setVersionConflict(null)}
          onReload={() => {
            setVersionConflict(null);
            void loadGrid();
          }}
        />
      ) : null}
      <SectionJumpNav
        sections={jumpSections}
        accent="do"
        className="border-red-300 bg-red-50/95 [&_button]:font-bold [&_button]:text-red-700"
      />
      <section className="rounded-xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">PDCA · Do</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">
              {levelTitle[activeTab]} — Performance
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Monthly performance entry (Do). Enter values on your initiative lines (↳ rows), not the parent rollup.
              {KPI_OWNER_MONTH_ENTRY_HINT} Assignees and supervisors see read-only months that update when the owner
              saves. {EVIDENCE_CONTRIBUTION_HINT}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(notificationSummary?.unreadTotal ?? 0) > 0 ? (
              <Link
                href="/notifications"
                className="inline-flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-900 hover:bg-indigo-100"
              >
                Notifications
                <KpiNotificationBadge count={notificationSummary?.unreadTotal ?? 0} />
              </Link>
            ) : null}
            {activeTab === "individual" && grid && grid.rows.length > 0 ? (
              <ScorecardPdfExportButton
                onExport={handleExportPdf}
                documentTitle={`${levelTitle[activeTab]} FY ${fys.find((fy) => fy.id === fyId)?.year ?? ""}`}
              />
            ) : null}
          </div>
        </div>
        {activeTab === "individual" ? (
          <PlanPerformanceTabs level="individual" active="performance" className="mt-3" />
        ) : null}
        <BalancedScorecardTabs active={activeTab} onChange={setActiveTab} />
        {activeTab === "individual" ? <CascadeHelpCallout variant="do" /> : null}
      </section>

      <section
        id="workspace-scope-filters"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-base font-semibold text-slate-900">Scope</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Fiscal year</span>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2" value={fyId} onChange={(e) => setFyId(e.target.value)}>
              {fys.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}{fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          {activeTab === "department" ? (
            <label className="text-sm">
              <span className="mb-1 block text-slate-700">Department</span>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {activeTab === "individual" ? (
            <label className="text-sm">
              <span className="mb-1 block text-slate-700">Employee</span>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}{u.id === me?.id ? " (you)" : ""}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {activeTab === "individual" && !viewingSelf && selectedEmployee ? (
          <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Read-only view — <span className="font-medium">{selectedEmployee.name}</span>
            {selectedEmployee.role ? ` (${selectedEmployee.role})` : ""}. Only the assigned employee can edit monthly
            performance; you can still open {EVIDENCE_ACTION_LABEL.toLowerCase()} and{" "}
            {STANDARDS_REGISTER_LABEL.toLowerCase()} modals to review contributions.
          </p>
        ) : null}
      </section>

      <ScorecardToolbar
        filters={lineFilters}
        onChange={setLineFilters}
        onSearch={jumpToScorecardLines}
        resultCount={filteredRows.length}
        totalCount={grid?.rows.length ?? 0}
      />

      <section
        id="workspace-performance"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        tabIndex={-1}
      >
        <h2 className="text-lg font-semibold text-slate-900">Performance view</h2>
        <p className="mt-1 text-sm text-slate-600">
          Self-evaluated actuals only. Achievement % uses pro-rata targets (Q1 25%, Q2 50%, half-year 50% YTD, year-end 100%).
          Half-year weighted score = line weight × achievement % (capped at line weight).
        </p>
        <div className="mt-4">
          <IndividualPerformancePeriodTabs
            tabs={DO_PERIOD_TABS}
            active={performanceTab}
            onChange={setPerformanceTab}
            accent="cyan"
            idPrefix="staff-do-period"
          />
        </div>
        <div className="mt-4">
          <ScorecardObjectivePinControl
            pinned={pinObjectives}
            onPinnedChange={setPinObjectives}
            freezeTierMessage={freezeTierMessage}
          />
        </div>
      </section>

      {gridError ? <p className="text-sm text-rose-700" role="alert">{gridError}</p> : null}
      {loadingGrid && !grid ? <p className="text-sm text-slate-600">Loading scorecard lines…</p> : null}

      {grid && grid.rows.length > 0 ? (
        <section
          id="workspace-quadrant-totals"
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          tabIndex={-1}
        >
          <h2 className="text-lg font-semibold text-slate-900">Quadrant totals</h2>
          <p className="mt-1 text-sm text-slate-600">
            Weighted scores per balanced-scorecard quadrant, rolled up from parent KPI lines, for every performance
            view at once.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Total weight:</span>
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const hasLines = (groupedByPerspective.get(perspective) ?? []).some((r) => r.rowType === "parent");
              return (
                <span key={perspective} className="inline-flex items-center gap-1.5">
                  <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}{" "}
                  <span className="tabular-nums font-medium">
                    {hasLines ? `${perspectiveAggregates[perspective].weight.toFixed(1)}%` : "—"}
                  </span>
                </span>
              );
            })}
            <span className="font-semibold text-slate-900 tabular-nums">
              All: {grandAggregate.weight.toFixed(1)}%
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quadrantTotalCards.map((card) => (
              <div key={card.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-sm font-semibold text-slate-900">
                  {card.label}
                  {card.hint ? <span className="ml-1 text-xs font-normal text-slate-500">({card.hint})</span> : null}
                  <span className="ml-1 text-xs font-normal text-slate-500">weighted</span>
                </p>
                <ul className="mt-2 space-y-1 text-xs">
                  {PERSPECTIVE_ORDER.map((perspective) => {
                    const style = PERSPECTIVE_STYLES[perspective];
                    const hasLines = (groupedByPerspective.get(perspective) ?? []).some(
                      (r) => r.rowType === "parent"
                    );
                    return (
                      <li key={perspective} className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 ${style.pillText}`}>
                          <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                          {PERSP_LABEL[perspective]}
                        </span>
                        <span className={`tabular-nums ${hasLines ? "text-slate-800" : "text-slate-300"}`}>
                          {hasLines ? fmt(card.value(perspectiveAggregates[perspective])) : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1.5 text-xs font-semibold text-slate-900">
                  <span>All quadrants</span>
                  <span className="tabular-nums">{fmt(card.value(grandAggregate))}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No scorecard lines for this selection. Complete the Plan phase card first.</p>
      ) : null}

      <div id={scorecardPrintRootId} ref={attachTableContainerRef} className="scroll-mt-24 space-y-4" tabIndex={-1}>
        <ScorecardPrintHeader metadata={printMetadata} />
        {PERSPECTIVE_ORDER.map((perspective) => {
          const allRows = groupedByPerspective.get(perspective) ?? [];
          const parentChildFlags = parentHasChildRowsByKey(allRows);
          const kpiGroups = groupScorecardRowsByParent(allRows);
          const quadrantQuery = perspectiveSearch[perspective].trim().toLowerCase();
          const searchedGroups = quadrantQuery
            ? kpiGroups.filter((group) =>
                [group.parent, ...group.children].some((row) =>
                  [
                    row.kpiTitle,
                    row.initiativeTitle,
                    row.specificObjective,
                    row.strategicObjective,
                    row.department,
                    row.srNo
                  ]
                    .filter(Boolean)
                    .some((value) => String(value).toLowerCase().includes(quadrantQuery))
                )
              )
            : kpiGroups;
          const parentCount = searchedGroups.length;
          const page = perspectivePages[perspective] ?? 0;
          const pagedGroups = paginateScorecardGroups(searchedGroups, page);
          const childCountByParent = new Map(pagedGroups.map((group) => [group.parent.rowKey, group.children.length]));
          const collapsedParentRows = new Set<string>();
          const rows = pagedGroups.flatMap((group) => {
            const defaultCollapsed = group.children.length > 6;
            const collapsed = collapsedInitiativeParents[group.parent.rowKey] ?? defaultCollapsed;
            if (collapsed && group.children.length > 0) {
              collapsedParentRows.add(group.parent.rowKey);
              return [group.parent];
            }
            return [group.parent, ...group.children];
          });
          const style = PERSPECTIVE_STYLES[perspective];
          const aggregate = perspectiveAggregates[perspective];
          const headerBg = style.header;
          return (
            <section
              key={perspective}
              id={`perspective-${perspective}`}
              className={`scroll-mt-24 overflow-hidden rounded-xl border ${style.border} shadow-sm`}
              tabIndex={-1}
            >
              <header className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${style.header}`}>
                <h3 className={`flex items-center gap-2 font-semibold ${style.pillText}`}>
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs">
                    <span className={style.pillText}>Search quadrant</span>
                    <input
                      type="search"
                      value={perspectiveSearch[perspective]}
                      onChange={(e) => {
                        const value = e.target.value;
                        setPerspectiveSearch((prev) => ({ ...prev, [perspective]: value }));
                        setPerspectivePages((prev) => ({ ...prev, [perspective]: 0 }));
                      }}
                      placeholder="KPI or initiative"
                      className="w-40 rounded-md border border-white/70 bg-white px-2 py-1 text-xs text-slate-800 shadow-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-200"
                    />
                  </label>
                  <span className={`text-xs ${style.pillText}`}>{parentCount} KPI line(s)</span>
                  <ScorecardObjectivePinControl
                    variant="button"
                    pinned={pinObjectives}
                    onPinnedChange={setPinObjectives}
                  />
                  <ScorecardKpiPager
                    page={page}
                    totalItems={parentCount}
                    onPageChange={(nextPage) =>
                      setPerspectivePages((prev) => ({ ...prev, [perspective]: nextPage }))
                    }
                  />
                </div>
              </header>
              {allRows.length === 0 ? (
                <p className={`px-3 py-4 text-sm ${style.pillText}`}>No KPI lines in this perspective for the current selection.</p>
              ) : (
              <div
                className={`max-h-[min(70vh,42rem)] overflow-auto ${style.surface}`}
                tabIndex={0}
                role="region"
                aria-label={`${PERSP_LABEL[perspective]} scorecard table — scroll horizontally for month fields`}
              >
                <table
                  className={`w-full border-separate border-spacing-0 text-left text-sm ${
                    performanceTab === "cumulative"
                      ? "min-w-[1100px]"
                      : performanceTab === "all"
                        ? "min-w-[1500px]"
                      : performanceTab === "halfYear"
                        ? "min-w-[1040px]"
                        : "min-w-[980px]"
                  }`}
                >
                  <thead className={`sticky top-0 z-30 ${headerBg}`}>
                    <tr>
                      <th scope="col" className="p-1.5 align-top sm:p-2">No.</th>
                      <th scope="col" className="p-1.5 align-top sm:p-2">SR No.</th>
                      <th scope="col" {...scorecardIdentityCellProps(2, freezeTier, { isHeader: true, background: headerBg })}>
                        Strategic Objective
                      </th>
                      <th scope="col" {...scorecardIdentityCellProps(3, freezeTier, { isHeader: true, background: headerBg })}>
                        Specific objective
                      </th>
                      <th scope="col" className="p-1.5 align-top sm:p-2">Department</th>
                      <th scope="col" className="p-1.5 align-top sm:p-2">Measure</th>
                      <th scope="col" className="p-1.5 align-top sm:p-2">
                        Target output
                        <span className="mt-0.5 block text-[10px] font-normal normal-case text-slate-500">Annual plan</span>
                      </th>
                      <th scope="col" className="p-1.5 align-top sm:p-2">Weight</th>
                      {performanceTab === "cumulative" ? (
                        <>
                          <th className="p-2">Q1 weighted</th>
                          <th className="p-2">Q2 weighted</th>
                          <th className="p-2">Q3 weighted</th>
                          <th className="p-2">Q4 weighted</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Avg achievement</th>
                          <th className="p-2">Year-end avg weighted</th>
                          <th className="p-2">Evidence</th>
                        </>
                      ) : performanceTab === "all" ? (
                        <>
                          {visibleMonthsForPeriod("all").map((key) => (
                            <th key={key} className="p-2">M{key.replace("month", "")}</th>
                          ))}
                          <th className="p-2">M1-M12 total</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Achievement</th>
                          <th className="p-2">Cumulative weighted</th>
                          <th className="p-2">Evidence</th>
                          {canEditMonths ? <th className="p-2">Actions</th> : null}
                        </>
                      ) : performanceTab === "halfYear" ? (
                        <>
                          {visibleMonthsForPeriod("halfYear").map((key) => (
                            <th key={key} className="p-2">M{key.replace("month", "")}</th>
                          ))}
                          <th className="p-2">Half-year total</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Achievement</th>
                          <th className="p-2">Half-year weighted</th>
                          <th className="p-2">Evidence</th>
                          {canEditMonths ? <th className="p-2">Actions</th> : null}
                        </>
                      ) : isQuarterTab(performanceTab) ? (
                        <>
                          {QUARTER_CONFIG[performanceTab].months.map((key) => (
                            <th key={key} className="p-2">M{key.replace("month", "")}</th>
                          ))}
                          <th className="p-2">{performanceTab} total</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Achievement</th>
                          <th className="p-2">{performanceTab} weighted</th>
                          <th className="p-2">Evidence</th>
                          {canEditMonths ? <th className="p-2">Actions</th> : null}
                        </>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const isChild = row.rowType === "child";
                      const childCount = childCountByParent.get(row.rowKey) ?? 0;
                      const hasCollapsedInitiatives = !isChild && collapsedParentRows.has(row.rowKey);
                      const editableRow = isRowEditable(row);
                      const parentCell = isChild ? "" : "font-bold text-slate-900";
                      const frozenBg = isChild ? style.surface : "bg-white";
                      const preview = evidencePreview[row.rowKey];
                      const hasStandardsLine =
                        activeTab === "individual" &&
                        isPerformanceLine(row) &&
                        row.isStandardsKpi &&
                        !!(row.departmentKpiId ?? row.performance?.departmentKpiId);
                      const hasEvidenceLine = isPerformanceLine(row) && !!evidenceTargetForRow(row);
                      const reviewScorecardId =
                        activeTab === "individual" && viewingSelf && isPerformanceLine(row)
                          ? row.performance?.scorecardId ?? null
                          : null;
                      const unreadForLine = reviewScorecardId
                        ? notificationSummary?.byScorecard[reviewScorecardId] ?? 0
                        : 0;
                      return (
                        <Fragment key={row.rowKey}>
                        <tr
                          data-row-key={row.rowKey}
                          className={`border-t align-top ${
                            isChild
                              ? "border-white/60 bg-white/40"
                              : "border-slate-300/80 bg-white font-bold shadow-sm"
                          }`}
                        >
                          <td className={`p-1.5 sm:p-2 ${isChild ? "text-slate-400" : parentCell}`}>{isChild ? "" : row.no}</td>
                          <td className={`p-1.5 sm:p-2 ${isChild ? "text-slate-400" : parentCell}`}>{isChild ? "" : row.srNo || "—"}</td>
                          <td {...scorecardIdentityCellProps(2, freezeTier, { background: frozenBg, extraClassName: isChild ? "text-slate-400" : parentCell })}>
                            {isChild ? "" : (
                              <span className={`block break-words leading-snug ${objectiveTextClamp(freezeTier)}`}>
                                {row.strategicObjective || "—"}
                              </span>
                            )}
                          </td>
                          <td {...scorecardIdentityCellProps(3, freezeTier, { background: frozenBg, extraClassName: isChild ? "font-normal text-slate-800" : parentCell })}>
                            {isChild ? (
                              <div className="flex items-start gap-2 pl-4 font-normal">
                                <span className="text-slate-400" aria-hidden="true">↳</span>
                                <span className={`break-words leading-snug ${objectiveTextClamp(freezeTier)}`}>
                                  {row.initiativeTitle || row.specificObjective || row.kpiTitle}
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span className={`block break-words leading-snug ${objectiveTextClamp(freezeTier)}`}>
                                  {row.specificObjective || row.kpiTitle}
                                </span>
                                {childCount > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCollapsedInitiativeParents((prev) => ({
                                        ...prev,
                                        [row.rowKey]: !(prev[row.rowKey] ?? childCount > 6)
                                      }))
                                    }
                                    className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    {hasCollapsedInitiatives ? "Show" : "Hide"} {childCount} initiative
                                    {childCount === 1 ? "" : "s"}
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </td>
                          <td className={`p-1.5 sm:p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}>{row.department}</td>
                          <td className={`p-1.5 sm:p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}>{row.measure}</td>
                          <td className={`p-1.5 sm:p-2 tabular-nums ${isChild ? "font-normal" : parentCell}`}>
                            {activeTab === "individual" && editableRow && row.performance?.scorecardId ? (
                              <div className="flex min-w-[7rem] flex-col gap-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={targetDrafts[row.rowKey] ?? String(row.targetOutput)}
                                  disabled={savingTargetRowKey === row.rowKey}
                                  onChange={(e) =>
                                    setTargetDrafts((prev) => ({ ...prev, [row.rowKey]: e.target.value }))
                                  }
                                  onBlur={() => void saveTargetOutput(row)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 shadow-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-200 disabled:opacity-60"
                                  aria-label={`Target output for ${row.initiativeTitle ?? row.kpiTitle}`}
                                />
                                <span className="text-[10px] font-normal text-slate-500">
                                  {savingTargetRowKey === row.rowKey ? "Saving target…" : "Assignee target"}
                                </span>
                              </div>
                            ) : (
                              <ScorecardTargetOutput
                                annualTarget={row.targetOutput}
                                period={performanceTab === "all" ? null : performanceTab}
                                compact
                              />
                            )}
                          </td>
                          <td className={`p-1.5 sm:p-2 tabular-nums ${isChild ? "font-normal" : parentCell}`}>
                            {formatScorecardWeightLabel(row, parentChildFlags.get(row.rowKey) ?? false)}
                          </td>
                          {renderPerformanceCells(row)}
                          <td className="p-2">
                            {hasStandardsLine || hasEvidenceLine || reviewScorecardId || row.aggregationMode ? (
                              <div className="flex flex-col gap-1">
                                {(row.aggregationMode || row.isStandardsKpi || row.performance?.readOnlyMonths) && activeTab === "individual" ? (
                                  <CascadeLineIndicators
                                    aggregationMode={row.aggregationMode}
                                    isProcessOwner={row.isProcessOwner}
                                    isStandardsKpi={row.isStandardsKpi}
                                    technicalCommittee={row.technicalCommittee}
                                    readOnlyMonths={
                                      row.performance?.readOnlyMonths &&
                                      !(row.isStandardsKpi && row.isProcessOwner)
                                    }
                                    pendingProcessOwner={row.performance?.pendingProcessOwner}
                                    rollupSource={row.performance?.rollupSource}
                                    useCanonicalFinancialValues={row.performance?.rollupSource === "canonical"}
                                  />
                                ) : null}
                                {hasStandardsLine ? (
                                  <button
                                    type="button"
                                    onClick={() => openStandardsModal(row)}
                                    className="text-left text-xs font-medium text-violet-800 hover:underline"
                                  >
                                    {STANDARDS_REGISTER_LABEL}
                                  </button>
                                ) : null}
                                {hasEvidenceLine ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEvidenceModal(row)}
                                      className="text-left text-xs font-medium text-indigo-700 hover:underline"
                                    >
                                      {EVIDENCE_ACTION_LABEL}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleEvidencePreview(row)}
                                      className="text-left text-xs text-slate-600 hover:underline"
                                    >
                                      {expandedEvidenceRowKey === row.rowKey ? "Hide preview" : "View more"}
                                    </button>
                                  </>
                                ) : null}
                                {reviewScorecardId ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedReviewRowKey((current) =>
                                          current === row.rowKey ? null : row.rowKey
                                        )
                                      }
                                      className="text-left text-xs font-medium text-blue-700 hover:underline"
                                    >
                                      {expandedReviewRowKey === row.rowKey ? "Hide reviews" : "Reviews"}
                                    </button>
                                    <KpiNotificationBadge count={unreadForLine} />
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          {canEditMonths && performanceTab !== "cumulative" ? (
                            <td className="p-2">
                              {editableRow ? (
                                <div className="flex flex-col gap-1">
                                  <button
                                    type="button"
                                    disabled={isRowSaving(row) || !isRowDirty(row, monthDrafts[draftKeyForRow(row)])}
                                    onClick={() => void saveRowMonths(row, { force: true })}
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {isRowSaving(row) ? "Saving…" : "Save"}
                                  </button>
                                  {row.performance?.status ? (
                                    <StatusBadge status={row.performance.status} />
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                        {expandedEvidenceRowKey === row.rowKey && hasEvidenceLine ? (
                          <tr key={`${row.rowKey}::evidence-preview`} className="border-t border-white/60 bg-white/30">
                            <td colSpan={99} className="px-4 py-2">
                              {preview?.loading ? (
                                <p className="text-xs text-slate-500">Loading team evidence…</p>
                              ) : preview?.items.length || preview?.narratives.length ? (
                                <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-700">
                                  {preview.items.length > 0 ? (
                                    <div>
                                      <p className="font-semibold text-slate-800">Team evidence ({preview.items.length})</p>
                                      <ul className="mt-1 divide-y divide-slate-100">
                                        {preview.items.slice(0, 5).map((item) => (
                                          <li key={item.id} className="flex items-center justify-between gap-3 py-1.5">
                                            <span className="font-medium text-slate-800">{item.fileName}</span>
                                            <span className="shrink-0 text-slate-500">{item.ownerName}</span>
                                          </li>
                                        ))}
                                      </ul>
                                      {preview.items.length > 5 ? (
                                        <button
                                          type="button"
                                          onClick={() => openEvidenceModal(row)}
                                          className="mt-1 font-medium text-indigo-700 hover:underline"
                                        >
                                          View all {preview.items.length} items
                                        </button>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <p className="text-slate-500">No evidence uploaded yet for this KPI line.</p>
                                  )}
                                  {preview.narratives.length > 0 ? (
                                    <div>
                                      <p className="font-semibold text-slate-800">
                                        Team narratives ({preview.narratives.length})
                                      </p>
                                      <ul className="mt-1 divide-y divide-slate-100">
                                        {preview.narratives.slice(0, 3).map((entry) => (
                                          <li key={entry.id} className="py-2">
                                            <NarrativeEntryView
                                              compact
                                              entry={{
                                                scorecardId: entry.id,
                                                summary: entry.summary,
                                                correctiveAction: entry.correctiveAction,
                                                timeline: entry.timeline,
                                                updatedAt: entry.updatedAt,
                                                owner: { id: entry.id, name: entry.ownerName },
                                                attachments: entry.attachments
                                              }}
                                            />
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}
                                </div>
                              ) : (
                                <p className="text-xs text-slate-500">No evidence yet on this KPI line.</p>
                              )}
                            </td>
                          </tr>
                        ) : null}
                        {expandedReviewRowKey === row.rowKey && reviewScorecardId ? (
                          <tr key={`${row.rowKey}::reviews`} className="border-t border-white/60 bg-white/30">
                            <td colSpan={99} className="px-4 py-3">
                              <div className="rounded-lg border border-slate-200 bg-white p-3">
                                <PreliminaryReviewPanel
                                  scorecardId={reviewScorecardId}
                                  mode="owner"
                                  onReviewsChanged={() => {
                                    void reloadNotifications();
                                  }}
                                />
                              </div>
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className={`border-t-2 ${style.border} bg-white font-semibold text-slate-900`}>
                      {performanceTab === "cumulative" ? (
                        <>
                          <td colSpan={8} className="p-2 text-right">Total weighted score</td>
                          <td className="p-2 tabular-nums">{fmt(aggregate.q1Weighted)}</td>
                          <td className="p-2 tabular-nums">{fmt(aggregate.q2Weighted)}</td>
                          <td className="p-2 tabular-nums">{fmt(aggregate.q3Weighted)}</td>
                          <td className="p-2 tabular-nums">{fmt(aggregate.q4Weighted)}</td>
                          <td className="p-2" colSpan={2} />
                          <td className="p-2 tabular-nums">{fmt(weightedForActiveTab(aggregate))}</td>
                          <td className="p-2" />
                        </>
                      ) : performanceTab === "all" ? (
                        <>
                          <td colSpan={20} className="p-2 text-right">Total weighted score (Cumulative M1-M12)</td>
                          <td className="p-2 tabular-nums">{fmt(weightedForActiveTab(aggregate))}</td>
                          <td className="p-2" colSpan={canEditMonths ? 2 : 1} />
                        </>
                      ) : performanceTab === "halfYear" ? (
                        <>
                          <td colSpan={14} className="p-2 text-right">Total weighted score (Half-year)</td>
                          <td className="p-2 tabular-nums">{fmt(weightedForActiveTab(aggregate))}</td>
                          <td className="p-2" colSpan={canEditMonths ? 2 : 1} />
                        </>
                      ) : (
                        <>
                          <td colSpan={14} className="p-2 text-right">Total weighted score ({performanceTab})</td>
                          <td className="p-2 tabular-nums">{fmt(weightedForActiveTab(aggregate))}</td>
                          <td className="p-2" colSpan={canEditMonths ? 2 : 1} />
                        </>
                      )}
                    </tr>
                  </tfoot>
                </table>
              </div>
              )}
            </section>
          );
        })}
      </div>

      {grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Overall weighted score <span className="text-sm font-normal text-slate-500">({activeTabLabel} view)</span>
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Sum of the total weighted scores of all four quadrants for the selected performance view.
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {PERSPECTIVE_ORDER.map((perspective) => {
              const style = PERSPECTIVE_STYLES[perspective];
              const hasLines = (groupedByPerspective.get(perspective) ?? []).some((r) => r.rowType === "parent");
              return (
                <li key={perspective} className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 ${style.pillText}`}>
                    <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[perspective]}
                  </span>
                  <span className={`tabular-nums ${hasLines ? "text-slate-800" : "text-slate-300"}`}>
                    {hasLines ? fmt(weightedForActiveTab(perspectiveAggregates[perspective])) : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex items-center justify-between border-t-2 border-slate-300 pt-2 text-base font-semibold text-slate-900">
            <span>Sum of all quadrants</span>
            <span className="tabular-nums">{fmt(weightedForActiveTab(grandAggregate))}</span>
          </div>
        </section>
      ) : null}

      {evidenceModal && fyId ? (
        evidenceModal.departmentKpiId ? (
          <EvidenceModal
            open
            onClose={closeEvidenceModal}
            onChanged={handleEvidenceChanged}
            departmentKpiId={evidenceModal.departmentKpiId}
            fiscalYearId={fyId}
            kpiTitle={evidenceModal.kpiTitle}
            canEdit={canContributeEvidence}
            viewingEmployeeName={viewingSelf ? null : selectedEmployee?.name ?? null}
          />
        ) : evidenceModal.corporateKpiId ? (
          <EvidenceModal
            open
            onClose={closeEvidenceModal}
            onChanged={handleEvidenceChanged}
            corporateKpiId={evidenceModal.corporateKpiId}
            initiativeId={evidenceModal.initiativeId!}
            fiscalYearId={fyId}
            kpiTitle={evidenceModal.kpiTitle}
            canEdit={canContributeEvidence}
            viewingEmployeeName={viewingSelf ? null : selectedEmployee?.name ?? null}
          />
        ) : null
      ) : null}

      {standardsModal && fyId ? (
        <StandardsEntryModal
          open
          onClose={closeStandardsModal}
          onSaved={handleStandardsSaved}
          departmentKpiId={standardsModal.departmentKpiId}
          fiscalYearId={fyId}
          kpiTitle={standardsModal.kpiTitle}
        />
      ) : null}

      {activeTab === "individual" && canEditMonths ? (
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p>
            Edit your month values on KPI lines — each person&apos;s performance is tracked against their own
            target. Changes auto-save in the background; use the floating <strong>Save all changes</strong> button
            to persist every pending line at once if auto-save fails.
          </p>
          <p className="mt-2">
            Plan your weights on the{" "}
            <Link href="/individual-scorecard" className="text-indigo-700 underline">Individual card</Link>.
          </p>
        </section>
      ) : null}

      {showFloatingSave ? (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-6"
          aria-live="polite"
        >
          <div className="pointer-events-auto flex max-w-[min(100vw-2rem,24rem)] flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur-md sm:max-w-none sm:flex-row sm:items-center sm:gap-4">
            <div className="text-xs text-slate-600 sm:text-sm">
              <span className="font-medium text-slate-900">Unsaved changes</span>{" "}
              <span className="tabular-nums text-slate-800">
                {dirtyEditableRows.length} KPI line{dirtyEditableRows.length === 1 ? "" : "s"}
              </span>
              <span className="mt-1 block text-slate-500">Save all pending month values across every edited line.</span>
            </div>
            <button
              type="button"
              onClick={() => void saveAllPendingChanges()}
              disabled={savingAll || savingRowKey !== null || inFlightScorecardIds.size > 0}
              className="shrink-0 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {savingAll ? "Saving…" : "Save all changes"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
