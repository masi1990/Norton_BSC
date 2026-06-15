"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { BalancedScorecardTabs } from "@/components/BalancedScorecardTabs";
import { EvidenceModal } from "@/components/EvidenceModal";
import { NarrativeEntryView } from "@/components/EvidenceNarrativeEntry";
import { KpiNotificationBadge, useNotificationSummary } from "@/components/NotificationsPanel";
import { PreliminaryReviewPanel } from "@/components/PreliminaryReviewPanel";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { ScorecardPrintHeader } from "@/lib/scorecardPrintHeader";
import { StatusBadge } from "@/components/StatusBadge";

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
};

type ScorecardGridResponse = {
  level: "individual" | "department" | "corporate";
  fiscalYearId: string;
  rows: ScorecardGridRow[];
};

type ScorecardTab = "corporate" | "department" | "individual";
type PerformanceTab = QuarterKey | "all" | "cumulative";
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

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

type MonthKey = (typeof MONTH_KEYS)[number];

const PERFORMANCE_TABS: Array<{ key: PerformanceTab; label: string; hint?: string }> = [
  { key: "Q1", label: "Q1", hint: "M1–3" },
  { key: "Q2", label: "Q2", hint: "M4–6" },
  { key: "Q3", label: "Q3", hint: "M7–9" },
  { key: "Q4", label: "Q4", hint: "M10–12" },
  { key: "all", label: "All months", hint: "M1–12" },
  { key: "cumulative", label: "Cumulative" }
];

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

const isQuarterTab = (tab: PerformanceTab): tab is QuarterKey => tab !== "all" && tab !== "cumulative";

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

type PerspectiveAggregate = {
  weight: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeWeighted: number;
};

const emptyPerspectiveAggregate = (): PerspectiveAggregate => ({
  weight: 0,
  q1Weighted: 0,
  q2Weighted: 0,
  q3Weighted: 0,
  q4Weighted: 0,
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

  const [grid, setGrid] = useState<ScorecardGridResponse | null>(null);
  const [loadingGrid, setLoadingGrid] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);

  const [monthDrafts, setMonthDrafts] = useState<Record<string, Record<MonthKey, string>>>({});
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [evidenceModal, setEvidenceModal] = useState<{
    departmentKpiId?: string;
    corporateKpiId?: string;
    initiativeId?: string;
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
  const monthDraftsRef = useRef<Record<string, Record<MonthKey, string>>>({});
  const saveTimersRef = useRef<Record<string, number>>({});

  const isElevated = roleHasAtLeast(me?.role, "Manager");
  const viewingSelf = !!me && (me.id === selectedUserId || !selectedUserId);
  const canEditMonths = activeTab === "individual" && viewingSelf;
  const evidenceViewerUserId = selectedUserId || me?.id || "";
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
        departmentKpiId: target.departmentKpiId,
        kpiTitle: row.initiativeTitle || row.kpiTitle
      });
      return;
    }
    setEvidenceModal({
      corporateKpiId: target.corporateKpiId,
      initiativeId: target.initiativeId,
      kpiTitle: row.initiativeTitle || row.kpiTitle
    });
  }, [evidenceTargetForRow]);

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
        const params = new URLSearchParams({ fiscalYearId: fyId, userId: evidenceViewerUserId });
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
    [evidenceTargetForRow, evidenceViewerUserId, fyId]
  );

  const closeEvidenceModal = useCallback(() => {
    setEvidenceModal(null);
    if (expandedEvidenceRowKey) {
      const row = grid?.rows.find((r) => r.rowKey === expandedEvidenceRowKey);
      if (row) void loadEvidencePreview(row);
    }
  }, [expandedEvidenceRowKey, grid?.rows, loadEvidencePreview]);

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
        elevated ? apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[]) : Promise.resolve([] as UserOption[])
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

  const loadGrid = useCallback(async (options?: { preserveSaveMessage?: boolean }) => {
    if (!fyId) {
      setGrid(null);
      return;
    }
    if (activeTab === "department" && !departmentId) {
      setGrid(null);
      return;
    }
    setLoadingGrid(true);
    setGridError(null);
    if (!options?.preserveSaveMessage) {
      setSaveMessage(null);
    }
    try {
      const params = new URLSearchParams({ level: activeTab, fiscalYearId: fyId });
      if (activeTab === "individual") {
        params.set("userId", selectedUserId || me?.id || "");
      }
      if (activeTab === "department") {
        params.set("departmentId", departmentId);
      }
      const data = await apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${params.toString()}`);
      setGrid(data);
      const drafts: Record<string, Record<MonthKey, string>> = {};
      for (const row of data.rows) {
        if (row.performance?.scorecardId) {
          const perf = row.performance;
          const key = row.performance.scorecardId;
          if (drafts[key]) continue;
          drafts[key] = Object.fromEntries(
            MONTH_KEYS.map((k) => [k, String(perf[k] ?? 0)])
          ) as Record<MonthKey, string>;
        }
      }
      setMonthDrafts(drafts);
      monthDraftsRef.current = drafts;
      persistedDraftsRef.current = drafts;
    } catch (e) {
      setGridError((e as Error).message);
      setGrid(null);
    } finally {
      setLoadingGrid(false);
    }
  }, [activeTab, departmentId, fyId, me, selectedUserId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  useEffect(() => {
    if (!loading && fyId) void Promise.resolve().then(() => loadGrid());
  }, [loadGrid, loading, fyId]);

  const groupedByPerspective = useMemo(() => {
    const grouped = new Map<Perspective, ScorecardGridRow[]>();
    for (const key of PERSPECTIVE_ORDER) grouped.set(key, []);
    for (const row of grid?.rows ?? []) {
      const existing = grouped.get(row.perspective) ?? [];
      grouped.set(row.perspective, [...existing, row]);
    }
    return grouped;
  }, [grid?.rows]);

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
        total.cumulativeWeighted += row.cumulativeWeighted;
        return total;
      },
      emptyPerspectiveAggregate()
    );
  }, [perspectiveAggregates]);

  const draftKeyForRow = (row: ScorecardGridRow) => row.performance?.scorecardId ?? row.rowKey;

  const isRowDirty = useCallback((row: ScorecardGridRow, draft?: Record<MonthKey, string>) => {
    const key = draftKeyForRow(row);
    const persisted = persistedDraftsRef.current[key];
    const current = draft ?? monthDraftsRef.current[key];
    if (!persisted || !current) return false;
    return MONTH_KEYS.some((monthKey) => persisted[monthKey] !== current[monthKey]);
  }, []);

  const saveRowMonths = useCallback(
    async (row: ScorecardGridRow, options?: { silent?: boolean; force?: boolean }) => {
      const scorecardId = row.performance?.scorecardId;
      const key = draftKeyForRow(row);
      const draft = monthDraftsRef.current[key];
      if (!scorecardId) {
        if (!options?.silent) {
          setGridError("No scorecard record exists for this line yet. Reload the page and try again.");
        }
        return;
      }
      if (!draft || row.performance?.readOnlyMonths) return;
      if (!options?.force && !isRowDirty(row, draft)) return;
      setSavingRowKey(row.rowKey);
      if (!options?.silent) {
        setGridError(null);
        setSaveMessage(null);
      }
      try {
        const body: Record<string, number> = {};
        for (const monthKey of MONTH_KEYS) {
          body[monthKey] = Number(draft[monthKey] ?? 0);
        }
        await apiJson(`/api/scorecards/${scorecardId}/months`, {
          method: "PATCH",
          body: JSON.stringify(body)
        });
        persistedDraftsRef.current = {
          ...persistedDraftsRef.current,
          [key]: { ...draft }
        };
        if (!options?.silent) {
          setSaveMessage(`Saved your monthly performance for ${row.initiativeTitle ?? row.kpiTitle}.`);
        }
        await loadGrid({ preserveSaveMessage: !options?.silent });
      } catch (e) {
        setGridError((e as Error).message);
      } finally {
        setSavingRowKey(null);
      }
    },
    [isRowDirty, loadGrid]
  );

  const scheduleRowSave = useCallback(
    (row: ScorecardGridRow) => {
      const key = draftKeyForRow(row);
      const existing = saveTimersRef.current[key];
      if (existing) window.clearTimeout(existing);
      saveTimersRef.current[key] = window.setTimeout(() => {
        void saveRowMonths(row, { silent: true });
      }, 800);
    },
    [saveRowMonths]
  );

  useEffect(
    () => () => {
      for (const timer of Object.values(saveTimersRef.current)) {
        window.clearTimeout(timer);
      }
    },
    []
  );

  const renderKri = (achievementPercent: number) => {
    const status = deriveAchievementStatus(achievementPercent);
    return (
      <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${kriStatusClass(status)}`}>
        {status}
      </span>
    );
  };

  const renderAchievement = (value: number) => (
    <span className={achievementPercentClass(value)}>{fmt(value)}%</span>
  );

  const renderMonthInput = (row: ScorecardGridRow, perf: ScorecardPerformance, key: MonthKey, monthNum: number) => (
    <td key={key} className="p-1 tabular-nums">
      <input
        type="number"
        step="any"
        className="w-16 rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
        value={monthDrafts[draftKeyForRow(row)]?.[key] ?? String(perf[key])}
        onChange={(e) => {
          const rowKey = draftKeyForRow(row);
          const nextDraft = {
            ...(monthDraftsRef.current[rowKey] ??
              Object.fromEntries(MONTH_KEYS.map((k) => [k, String(perf[k] ?? 0)])) as Record<MonthKey, string>),
            [key]: e.target.value
          };
          monthDraftsRef.current = { ...monthDraftsRef.current, [rowKey]: nextDraft };
          setMonthDrafts((prev) => ({ ...prev, [rowKey]: nextDraft }));
          scheduleRowSave(row);
        }}
        aria-label={`Month ${monthNum}`}
      />
    </td>
  );

  const renderMonthCell = (row: ScorecardGridRow, perf: ScorecardPerformance, key: MonthKey, monthNum: number) => {
    const editable =
      canEditMonths &&
      row.rowType === "child" &&
      perf.scorecardId &&
      !perf.readOnlyMonths &&
      perf.status !== "Locked";
    if (editable) return renderMonthInput(row, perf, key, monthNum);
    return (
      <td key={key} className="p-2 tabular-nums text-slate-700">
        {fmt(Number(perf[key]))}
      </td>
    );
  };

  const renderPerformanceCells = (row: ScorecardGridRow) => {
    const perf = row.performance;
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
      if (performanceTab === "all") {
        return (
          <>
            {MONTH_KEYS.map((k) => emptyCell(k))}
            {emptyCell("total")}{emptyCell("kri")}{emptyCell("ach")}{emptyCell("weighted")}
          </>
        );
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
          <td className="p-2">{renderKri(Number(perf.cumulativeAchieve))}</td>
          <td className="p-2 tabular-nums">{renderAchievement(Number(perf.cumulativeAchieve))}</td>
          <td className="p-2 tabular-nums font-medium">{fmt(perf.cumulativeWeighted)}</td>
        </>
      );
    }

    if (performanceTab === "all") {
      return (
        <>
          {MONTH_KEYS.map((key, idx) => renderMonthCell(row, perf, key, idx + 1))}
          <td className="p-2 tabular-nums font-medium">{fmt(Number(perf.cumulativeTotal))}</td>
          <td className="p-2">{renderKri(Number(perf.cumulativeAchieve))}</td>
          <td className="p-2 tabular-nums">{renderAchievement(Number(perf.cumulativeAchieve))}</td>
          <td className="p-2 tabular-nums font-medium">{fmt(perf.cumulativeWeighted)}</td>
        </>
      );
    }

    const q = QUARTER_CONFIG[performanceTab];
    const total = Number(perf[q.totalKey]);
    const achieve = Number(perf[q.achieveKey]);
    const weighted = Number(perf[q.weightedKey]);

    return (
      <>
        {q.months.map((key) => renderMonthCell(row, perf, key, Number(key.replace("month", ""))))}
        <td className="p-2 tabular-nums font-medium">{fmt(total)}</td>
        <td className="p-2">{renderKri(achieve)}</td>
        <td className="p-2 tabular-nums">{renderAchievement(achieve)}</td>
        <td className="p-2 tabular-nums font-medium">{fmt(weighted)}</td>
      </>
    );
  };

  /** Weighted score of an aggregate for the currently selected performance view. */
  const weightedForActiveTab = (aggregate: PerspectiveAggregate): number => {
    switch (performanceTab) {
      case "Q1": return aggregate.q1Weighted;
      case "Q2": return aggregate.q2Weighted;
      case "Q3": return aggregate.q3Weighted;
      case "Q4": return aggregate.q4Weighted;
      case "all": return aggregate.cumulativeWeighted;
      case "cumulative": return aggregate.cumulativeWeighted;
    }
  };

  const activeTabLabel = PERFORMANCE_TABS.find((t) => t.key === performanceTab)?.label ?? performanceTab;
  const selectedFy = fys.find((fy) => fy.id === fyId);
  const selectedUser = users.find((user) => user.id === selectedUserId);
  const printDepartment =
    selectedUser?.department?.name ??
    grid?.rows.find((row) => row.department)?.department ??
    "—";
  const printMetadata = {
    title: levelTitle[activeTab],
    quarter: activeTabLabel,
    userName: selectedUser?.name ?? me?.name ?? "—",
    department: printDepartment,
    strategicPeriod: selectedFy?.strategicPeriod?.name ?? "—",
    fiscalYear: selectedFy ? `FY ${selectedFy.year}` : "—"
  };

  /** One compact card per performance view: Q1–Q4, all months, and cumulative. */
  const QUADRANT_TOTAL_CARDS: Array<{
    key: string;
    label: string;
    hint?: string;
    value: (aggregate: PerspectiveAggregate) => number;
  }> = [
    { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
    { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
    { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
    { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
    {
      key: "all",
      label: "All months",
      hint: "M1–12",
      value: (a) => a.cumulativeWeighted
    },
    { key: "cumulative", label: "Cumulative", value: (a) => a.cumulativeWeighted }
  ];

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
    <div className="space-y-6">
      <section className="rounded-xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">PDCA · Do</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">{levelTitle[activeTab]}</h1>
            <p className="mt-2 text-sm text-slate-600">
              Each staff member records their own monthly performance against their individual target. Department and
              corporate scorecards roll up the sum of all staff entries on each KPI line.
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
                rootId={scorecardPrintRootId}
                documentTitle={`${levelTitle[activeTab]} FY ${fys.find((fy) => fy.id === fyId)?.year ?? ""}`}
              />
            ) : null}
          </div>
        </div>
        <BalancedScorecardTabs active={activeTab} onChange={setActiveTab} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Filters</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
          {activeTab === "individual" && isElevated ? (
            <label className="text-sm">
              <span className="mb-1 block text-slate-700">Employee</span>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Performance view</h2>
        <p className="mt-1 text-sm text-slate-600">
          {isQuarterTab(performanceTab)
            ? `${performanceTab}: months ${performanceTab === "Q1" ? "1–3" : performanceTab === "Q2" ? "4–6" : performanceTab === "Q3" ? "7–9" : "10–12"}, ${performanceTab} total, KRI, achievement %, and ${performanceTab} weighted score.`
            : performanceTab === "all"
              ? "All twelve months with M1–12 total, KRI, achievement %, and weighted score."
              : "Quarter weighted scores and cumulative achievement without monthly breakdown."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PERFORMANCE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setPerformanceTab(tab.key)}
              className={
                performanceTab === tab.key
                  ? "rounded-md bg-cyan-800 px-3 py-1.5 text-sm font-medium text-white"
                  : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              }
            >
              {tab.label}
              {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
            </button>
          ))}
        </div>
      </section>

      {gridError ? <p className="text-sm text-rose-700" role="alert">{gridError}</p> : null}
      {saveMessage ? <p className="text-sm text-emerald-700">{saveMessage}</p> : null}
      {loadingGrid ? <p className="text-sm text-slate-600">Loading scorecard lines…</p> : null}

      {!loadingGrid && grid && grid.rows.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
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
            {QUADRANT_TOTAL_CARDS.map((card) => (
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

      {!loadingGrid && grid && grid.rows.length === 0 ? (
        <p className="text-sm text-slate-600">No scorecard lines for this selection. Complete the Plan phase card first.</p>
      ) : null}

      <div id={scorecardPrintRootId} className="space-y-4">
        <ScorecardPrintHeader metadata={printMetadata} />
        {PERSPECTIVE_ORDER.map((perspective) => {
          const rows = groupedByPerspective.get(perspective) ?? [];
          const style = PERSPECTIVE_STYLES[perspective];
          const aggregate = perspectiveAggregates[perspective];
          return (
            <section key={perspective} className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}>
              <header className={`flex items-center justify-between px-3 py-2 ${style.header}`}>
                <h3 className={`flex items-center gap-2 font-semibold ${style.pillText}`}>
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                  {PERSP_LABEL[perspective]}
                </h3>
                <span className={`text-xs ${style.pillText}`}>{rows.filter((r) => r.rowType === "parent").length} KPI line(s)</span>
              </header>
              {rows.length === 0 ? (
                <p className={`px-3 py-4 text-sm ${style.pillText}`}>No KPI lines in this perspective for the current selection.</p>
              ) : (
              <div className={`overflow-x-auto ${style.surface}`}>
                <table className="w-full min-w-[1100px] text-left text-sm">
                  <thead className={style.header}>
                    <tr>
                      <th className="p-2">No.</th>
                      <th className="p-2">SR No.</th>
                      <th className="p-2">Strategic Objective</th>
                      <th className="p-2">Specific objective</th>
                      <th className="p-2">Department</th>
                      <th className="p-2">Measure</th>
                      <th className="p-2">Target Output</th>
                      <th className="p-2">Weight</th>
                      {performanceTab === "cumulative" ? (
                        <>
                          <th className="p-2">Q1 weighted</th>
                          <th className="p-2">Q2 weighted</th>
                          <th className="p-2">Q3 weighted</th>
                          <th className="p-2">Q4 weighted</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Achievement</th>
                          <th className="p-2">Cumulative weighted</th>
                          <th className="p-2">Evidence</th>
                        </>
                      ) : performanceTab === "all" ? (
                        <>
                          {Array.from({ length: 12 }, (_, i) => (
                            <th key={`m${i + 1}`} className="p-2">M{i + 1}</th>
                          ))}
                          <th className="p-2">Total</th>
                          <th className="p-2">KRI</th>
                          <th className="p-2">% Achievement</th>
                          <th className="p-2">Weighted score</th>
                          <th className="p-2">Evidence</th>
                          {canEditMonths ? <th className="p-2">Actions</th> : null}
                        </>
                      ) : (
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
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const isChild = row.rowType === "child";
                      const editableRow =
                        canEditMonths &&
                        isChild &&
                        row.performance?.scorecardId &&
                        !row.performance.readOnlyMonths &&
                        row.performance.status !== "Locked";
                      const parentCell = isChild ? "" : "font-bold text-slate-900";
                      const preview = evidencePreview[row.rowKey];
                      const hasEvidenceLine = isChild && !!evidenceTargetForRow(row);
                      const reviewScorecardId =
                        activeTab === "individual" && viewingSelf && isChild
                          ? row.performance?.scorecardId ?? null
                          : null;
                      const unreadForLine = reviewScorecardId
                        ? notificationSummary?.byScorecard[reviewScorecardId] ?? 0
                        : 0;
                      return (
                        <Fragment key={row.rowKey}>
                        <tr
                          className={`border-t align-top ${
                            isChild
                              ? "border-white/60 bg-white/40"
                              : "border-slate-300/80 bg-white font-bold shadow-sm"
                          }`}
                        >
                          <td className={`p-2 ${isChild ? "text-slate-400" : parentCell}`}>{isChild ? "" : row.no}</td>
                          <td className={`p-2 ${isChild ? "text-slate-400" : parentCell}`}>{isChild ? "" : row.srNo || "—"}</td>
                          <td className={`p-2 ${isChild ? "text-slate-400" : parentCell}`}>
                            {isChild ? "" : (row.strategicObjective || "—")}
                          </td>
                          <td className={`p-2 ${isChild ? "font-normal text-slate-800" : parentCell}`}>
                            {isChild ? (
                              <div className="flex items-start gap-2 pl-4 font-normal">
                                <span className="text-slate-400" aria-hidden="true">↳</span>
                                <span>{row.initiativeTitle || row.specificObjective || row.kpiTitle}</span>
                              </div>
                            ) : (
                              row.specificObjective || row.kpiTitle
                            )}
                          </td>
                          <td className={`p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}>{row.department}</td>
                          <td className={`p-2 ${isChild ? "font-normal text-slate-700" : parentCell}`}>{row.measure}</td>
                          <td className={`p-2 tabular-nums ${isChild ? "font-normal" : parentCell}`}>{row.targetOutput}</td>
                          <td className={`p-2 tabular-nums ${isChild ? "font-normal" : parentCell}`}>{row.weight.toFixed(1)}%</td>
                          {renderPerformanceCells(row)}
                          <td className="p-2">
                            {hasEvidenceLine || reviewScorecardId ? (
                              <div className="flex flex-col gap-1">
                                {hasEvidenceLine ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEvidenceModal(row)}
                                      className="text-left text-xs font-medium text-indigo-700 hover:underline"
                                    >
                                      Open evidence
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
                                    disabled={savingRowKey === row.rowKey}
                                    onClick={() => void saveRowMonths(row, { force: true })}
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    {savingRowKey === row.rowKey ? "Saving…" : "Save"}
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
                          <td className="p-2 tabular-nums">{fmt(aggregate.cumulativeWeighted)}</td>
                          <td className="p-2" />
                        </>
                      ) : performanceTab === "all" ? (
                        <>
                          <td colSpan={23} className="p-2 text-right">Total weighted score</td>
                          <td className="p-2 tabular-nums">{fmt(aggregate.cumulativeWeighted)}</td>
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

      {!loadingGrid && grid && grid.rows.length > 0 ? (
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
            departmentKpiId={evidenceModal.departmentKpiId}
            fiscalYearId={fyId}
            viewerUserId={evidenceViewerUserId}
            kpiTitle={evidenceModal.kpiTitle}
            canEdit={viewingSelf}
          />
        ) : evidenceModal.corporateKpiId ? (
          <EvidenceModal
            open
            onClose={closeEvidenceModal}
            corporateKpiId={evidenceModal.corporateKpiId}
            initiativeId={evidenceModal.initiativeId!}
            fiscalYearId={fyId}
            viewerUserId={evidenceViewerUserId}
            kpiTitle={evidenceModal.kpiTitle}
            canEdit={viewingSelf}
          />
        ) : null
      ) : null}

      {activeTab === "individual" && canEditMonths ? (
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p>
            Edit your month values on initiative lines — each person&apos;s performance is tracked against their own
            target. Changes auto-save shortly after you edit; you can also click <strong>Save</strong> to persist
            immediately.
          </p>
          <p className="mt-2">
            Plan your weights on the{" "}
            <Link href="/individual-scorecard" className="text-indigo-700 underline">Individual card</Link>.
          </p>
        </section>
      ) : null}
    </div>
  );
}
