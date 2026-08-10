"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiJson } from "@/lib/api";
import { roleMatchesAny } from "@/lib/app-roles";
import { BSC_PERSPECTIVE_ACCENT, BSC_PERSPECTIVE_LABELS, BSC_PERSPECTIVE_ORDER, BSC_PERSPECTIVE_SHORT_LABELS, type BscPerspective } from "@/lib/bscPerspectives";
import { performanceTableInputClass } from "@/lib/performanceInputStyles";
import { isPercentageMeasure, rollupInitiativeTargets } from "@/lib/percentageMeasure";

type Me = { id: string; role: string; name: string };
type FiscalYear = {
  id: string;
  year: number;
  isActive?: boolean;
  strategicPeriodId?: string;
  strategicPeriod?: { id: string; name: string; startYear?: number; endYear?: number };
};

type MigrationKpiInitiative = {
  sourceInitiativeId: string;
  title: string;
  sortOrder: number;
  priorTargetOutput: number;
};

type MigrationKpiRow = {
  sourceCorporateKpiId: string;
  sourceNo: number;
  srNo: string | null;
  title: string;
  perspective: string;
  specificObjective: string;
  measure: string;
  targetOutput: number;
  weight: number;
  hasInitiatives: boolean;
  priorInitiativeTargetSum: number;
  initiatives: MigrationKpiInitiative[];
  initiativeCount: number;
  departmentRowCount: number;
  individualAssignmentCount: number;
  assigneeNames: string[];
  parentCorporateKpiId: string | null;
  status: "available" | "migrated";
  targetCorporateKpiId: string | null;
  targetTargetOutput: number | null;
  targetWeight: number | null;
  needsTargetUpdate: boolean;
};

type StrategicPeriodInfo = {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
};

type MigrationPreview = {
  sourceFiscalYearId: string;
  targetFiscalYearId: string;
  sourceYear: number;
  targetYear: number;
  sourceStrategicPeriod: StrategicPeriodInfo;
  targetStrategicPeriod: StrategicPeriodInfo;
  sameStrategicPeriod: boolean;
  kpis: MigrationKpiRow[];
  corporateKpis: {
    toCreate: number;
    toSkip: number;
    skipped: Array<{ srNo: string | null; title: string; reason: string }>;
  };
  initiatives: number;
  departmentRows: number;
  individualAssignments: number;
};

type MigrationResult = MigrationPreview & {
  created: {
    corporateKpis: number;
    initiatives: number;
    departmentRows: number;
    individualAssignments: number;
  };
  migratedSourceIds: string[];
  skippedSourceIds: string[];
};

const perspectiveLabel = (p: string) =>
  BSC_PERSPECTIVE_SHORT_LABELS[p as BscPerspective] ?? p;

function kpiMatchesSearch(row: MigrationKpiRow, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    row.srNo,
    row.title,
    row.specificObjective,
    perspectiveLabel(row.perspective),
    ...row.assigneeNames,
    ...row.initiatives.map((initiative) => initiative.title)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function initiativeDraftKey(corpId: string, initiativeId: string) {
  return `${corpId}:${initiativeId}`;
}

function rollupInitiativeTargetDrafts(row: MigrationKpiRow, drafts: Record<string, string>) {
  let allValid = true;
  const values: number[] = [];
  for (const initiative of row.initiatives) {
    const parsed = parseNewTargetDraft(drafts[initiativeDraftKey(row.sourceCorporateKpiId, initiative.sourceInitiativeId)] ?? "");
    if (parsed === null) allValid = false;
    else values.push(parsed);
  }
  return {
    rollup: rollupInitiativeTargets(row.measure, values),
    allValid
  };
}

function rowTargetReady(row: MigrationKpiRow, targetDrafts: Record<string, string>, initiativeDrafts: Record<string, string>) {
  if (row.hasInitiatives) {
    const { rollup, allValid } = rollupInitiativeTargetDrafts(row, initiativeDrafts);
    return allValid && rollup > 0;
  }
  return parseNewTargetDraft(targetDrafts[row.sourceCorporateKpiId] ?? "") !== null;
}

function resolvedKpiTarget(row: MigrationKpiRow, targetDrafts: Record<string, string>, initiativeDrafts: Record<string, string>) {
  if (row.hasInitiatives) {
    return rollupInitiativeTargetDrafts(row, initiativeDrafts).rollup;
  }
  return parseNewTargetDraft(targetDrafts[row.sourceCorporateKpiId] ?? "") ?? 0;
}

function groupKpisByQuadrant(rows: MigrationKpiRow[]) {
  const groups: Array<{
    perspective: string;
    label: string;
    accent: string;
    rows: MigrationKpiRow[];
  }> = [];
  for (const perspective of BSC_PERSPECTIVE_ORDER) {
    const matched = rows.filter((row) => row.perspective === perspective);
    if (matched.length > 0) {
      groups.push({
        perspective,
        label: BSC_PERSPECTIVE_LABELS[perspective],
        accent: BSC_PERSPECTIVE_ACCENT[perspective],
        rows: matched
      });
    }
  }
  const known = new Set<string>(BSC_PERSPECTIVE_ORDER);
  const other = rows.filter((row) => !known.has(row.perspective));
  if (other.length > 0) {
    groups.push({
      perspective: "Other",
      label: "Other",
      accent: "border-l-slate-400",
      rows: other
    });
  }
  return groups;
}

function AssigneesCell({ names }: { names: string[] }) {
  if (names.length === 0) {
    return <span className="text-slate-400">—</span>;
  }
  return (
    <ul className="max-w-[12rem] space-y-0.5 text-xs text-slate-700">
      {names.map((name) => (
        <li key={name}>{name}</li>
      ))}
    </ul>
  );
}

function parseNewTargetDraft(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function fiscalYearPeriodId(fy: FiscalYear | undefined) {
  return fy?.strategicPeriodId ?? fy?.strategicPeriod?.id ?? "";
}

export default function FiscalYearKpiMigrationPage() {
  const searchParams = useSearchParams();
  const targetFromQuery = searchParams.get("targetFiscalYearId") ?? "";

  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [sourceFiscalYearId, setSourceFiscalYearId] = useState("");
  const [targetFiscalYearId, setTargetFiscalYearId] = useState(targetFromQuery);
  const [preview, setPreview] = useState<MigrationPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editDrafts, setEditDrafts] = useState<Record<string, { targetOutput: string; weight: string }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [initiativeTargetDrafts, setInitiativeTargetDrafts] = useState<Record<string, string>>({});

  const canMigrate = me ? roleMatchesAny(me.role, ["Manager", "CEO", "SystemAdmin"]) : false;

  const sourceFy = useMemo(
    () => fiscalYears.find((fy) => fy.id === sourceFiscalYearId),
    [fiscalYears, sourceFiscalYearId]
  );
  const targetFy = useMemo(
    () => fiscalYears.find((fy) => fy.id === targetFiscalYearId),
    [fiscalYears, targetFiscalYearId]
  );
  const sourcePeriodId = fiscalYearPeriodId(sourceFy);
  const targetPeriodId = fiscalYearPeriodId(targetFy);
  const sameStrategicPeriod =
    !!sourcePeriodId && !!targetPeriodId && sourcePeriodId === targetPeriodId;
  const strategicPeriodMismatch =
    !!sourceFiscalYearId && !!targetFiscalYearId && !!sourcePeriodId && !!targetPeriodId && !sameStrategicPeriod;

  const selectableTargetYears = useMemo(() => {
    if (!sourcePeriodId) return fiscalYears;
    return fiscalYears.filter((fy) => fiscalYearPeriodId(fy) === sourcePeriodId);
  }, [fiscalYears, sourcePeriodId]);

  const selectableSourceYears = useMemo(() => {
    if (!targetPeriodId) return fiscalYears;
    return fiscalYears.filter((fy) => fiscalYearPeriodId(fy) === targetPeriodId);
  }, [fiscalYears, targetPeriodId]);

  useEffect(() => {
    Promise.all([
      apiJson<Me>("/api/auth/me").catch(() => null),
      apiJson<FiscalYear[]>("/api/ref/fiscal-years?all=1").catch(() => [] as FiscalYear[])
    ]).then(([user, fyRows]) => {
      setMe(user);
      const sorted = [...fyRows].sort((a, b) => b.year - a.year);
      setFiscalYears(sorted);
      if (!targetFromQuery && sorted.length >= 2) {
        setTargetFiscalYearId(sorted[0]?.id ?? "");
        setSourceFiscalYearId(sorted[1]?.id ?? "");
      } else if (targetFromQuery && sorted.length >= 2) {
        const targetIdx = sorted.findIndex((fy) => fy.id === targetFromQuery);
        const source = targetIdx >= 0 ? sorted[targetIdx + 1] : sorted[1];
        setSourceFiscalYearId(source?.id ?? "");
      }
    });
  }, [targetFromQuery]);

  useEffect(() => {
    if (targetFromQuery) setTargetFiscalYearId(targetFromQuery);
  }, [targetFromQuery]);

  const loadPreview = useCallback(async () => {
    if (
      !sourceFiscalYearId ||
      !targetFiscalYearId ||
      sourceFiscalYearId === targetFiscalYearId ||
      strategicPeriodMismatch
    ) {
      setPreview(null);
      setSelectedIds(new Set());
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<MigrationPreview>(
        `/api/plan/fiscal-year-migration/preview?sourceFiscalYearId=${encodeURIComponent(sourceFiscalYearId)}&targetFiscalYearId=${encodeURIComponent(targetFiscalYearId)}`
      );
      setPreview(data);
      setSelectedIds(new Set());
      setSearchDraft("");
      setSearchQuery("");
      setTargetDrafts({});
      setInitiativeTargetDrafts({});
      const drafts: Record<string, { targetOutput: string; weight: string }> = {};
      for (const row of data.kpis) {
        if (row.status === "migrated" && row.targetCorporateKpiId) {
          drafts[row.targetCorporateKpiId] = {
            targetOutput: String(row.targetTargetOutput ?? 0),
            weight: String(row.targetWeight ?? row.weight)
          };
        }
      }
      setEditDrafts(drafts);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : "Could not load KPI list");
    } finally {
      setLoading(false);
    }
  }, [sourceFiscalYearId, targetFiscalYearId, strategicPeriodMismatch]);

  useEffect(() => {
    if (canMigrate) void loadPreview();
  }, [canMigrate, loadPreview]);

  const sourceLabel = useMemo(
    () => fiscalYears.find((fy) => fy.id === sourceFiscalYearId)?.year,
    [fiscalYears, sourceFiscalYearId]
  );
  const targetLabel = useMemo(
    () => fiscalYears.find((fy) => fy.id === targetFiscalYearId)?.year,
    [fiscalYears, targetFiscalYearId]
  );

  const availableKpis = useMemo(
    () => preview?.kpis.filter((row) => row.status === "available") ?? [],
    [preview]
  );
  const migratedKpis = useMemo(
    () => preview?.kpis.filter((row) => row.status === "migrated") ?? [],
    [preview]
  );

  const filteredSourceKpis = useMemo(() => {
    if (!preview) return [];
    return preview.kpis.filter((row) => kpiMatchesSearch(row, searchQuery));
  }, [preview, searchQuery]);

  const filteredAvailableKpis = useMemo(
    () => filteredSourceKpis.filter((row) => row.status === "available"),
    [filteredSourceKpis]
  );

  const filteredMigratedKpis = useMemo(
    () => filteredSourceKpis.filter((row) => row.status === "migrated"),
    [filteredSourceKpis]
  );

  const sourceQuadrantGroups = useMemo(() => groupKpisByQuadrant(filteredSourceKpis), [filteredSourceKpis]);
  const migratedQuadrantGroups = useMemo(() => groupKpisByQuadrant(filteredMigratedKpis), [filteredMigratedKpis]);

  const applySearch = () => setSearchQuery(searchDraft.trim());
  const clearSearch = () => {
    setSearchDraft("");
    setSearchQuery("");
  };

  const selectedAvailable = useMemo(
    () => availableKpis.filter((row) => selectedIds.has(row.sourceCorporateKpiId)),
    [availableKpis, selectedIds]
  );

  const selectionStats = useMemo(() => {
    let initiatives = 0;
    let assignments = 0;
    for (const row of selectedAvailable) {
      initiatives += row.initiativeCount;
      assignments += row.individualAssignmentCount;
    }
    return { count: selectedAvailable.length, initiatives, assignments };
  }, [selectedAvailable]);

  const missingTargetCount = useMemo(() => {
    let missing = 0;
    for (const row of selectedAvailable) {
      if (!rowTargetReady(row, targetDrafts, initiativeTargetDrafts)) missing += 1;
    }
    return missing;
  }, [selectedAvailable, targetDrafts, initiativeTargetDrafts]);

  const canRunMigration = selectionStats.count > 0 && missingTargetCount === 0 && sameStrategicPeriod;

  const pendingTargetCount = useMemo(
    () => migratedKpis.filter((row) => row.needsTargetUpdate).length,
    [migratedKpis]
  );

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllAvailable = () => {
    setSelectedIds(new Set(filteredAvailableKpis.map((row) => row.sourceCorporateKpiId)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const runMigration = async () => {
    if (!canRunMigration) return;
    const kpiTargets = selectedAvailable.map((row) => {
      const targetOutput = resolvedKpiTarget(row, targetDrafts, initiativeTargetDrafts);
      const payload: {
        sourceCorporateKpiId: string;
        targetOutput: number;
        initiativeTargets?: Array<{ sourceInitiativeId: string; targetOutput: number }>;
      } = {
        sourceCorporateKpiId: row.sourceCorporateKpiId,
        targetOutput
      };
      if (row.hasInitiatives) {
        payload.initiativeTargets = row.initiatives.map((initiative) => ({
          sourceInitiativeId: initiative.sourceInitiativeId,
          targetOutput:
            parseNewTargetDraft(
              initiativeTargetDrafts[initiativeDraftKey(row.sourceCorporateKpiId, initiative.sourceInitiativeId)] ?? ""
            ) ?? 0
        }));
      }
      return payload;
    });
    const confirmed = window.confirm(
      `Migrate ${selectedAvailable.length} KPI(s) from FY ${sourceLabel} to FY ${targetLabel}? ` +
        `New plan targets you entered will be applied. Prior-year targets, evidence, reviews, standards register, and performance data are not copied.`
    );
    if (!confirmed) return;

    setMigrating(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiJson<MigrationResult>("/api/plan/fiscal-year-migration", {
        method: "POST",
        body: JSON.stringify({
          sourceFiscalYearId,
          targetFiscalYearId,
          sourceCorporateKpiIds: selectedAvailable.map((row) => row.sourceCorporateKpiId),
          kpiTargets
        })
      });
      setResult(data);
      await loadPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Migration failed");
    } finally {
      setMigrating(false);
    }
  };

  const saveMigratedKpi = async (row: MigrationKpiRow) => {
    const targetId = row.targetCorporateKpiId;
    if (!targetId) return;
    const draft = editDrafts[targetId];
    if (!draft) return;
    const nextTarget = parseNewTargetDraft(draft.targetOutput);
    if (nextTarget === null) {
      setError("Enter a target output greater than zero before saving.");
      return;
    }

    setSavingId(targetId);
    setError(null);
    try {
      await apiJson(`/api/kpis/corporate/${targetId}`, {
        method: "PATCH",
        body: JSON.stringify({
          targetOutput: nextTarget,
          weight: Number(draft.weight)
        })
      });
      await loadPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save KPI");
    } finally {
      setSavingId(null);
    }
  };

  const deleteMigratedKpi = async (row: MigrationKpiRow) => {
    const targetId = row.targetCorporateKpiId;
    if (!targetId) return;
    const confirmed = window.confirm(
      `Remove "${row.title}" from FY ${targetLabel}? This deletes the target-year KPI and all cascaded assignments.`
    );
    if (!confirmed) return;

    setDeletingId(targetId);
    setError(null);
    try {
      await apiJson<void>(`/api/kpis/corporate/${targetId}`, { method: "DELETE" });
      await loadPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete KPI");
    } finally {
      setDeletingId(null);
    }
  };

  if (me === undefined) {
    return <p className="p-4 text-sm text-slate-600">Loading…</p>;
  }

  if (!me) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-semibold">Sign in required</p>
      </div>
    );
  }

  if (!canMigrate) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-semibold">Access restricted</p>
        <p className="mt-1 text-sm">Only managers, the CEO, and system administrators can migrate KPIs between fiscal years.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Plan</p>
        <h1 className="text-2xl font-semibold text-slate-900">Fiscal year KPI migration</h1>
        <p className="text-sm text-slate-600">
          Copy KPI structure from one fiscal year to the next within the same strategic period. Each strategic period
          has its own{" "}
          <Link href="/corporate-scorecard/kpis" className="font-medium text-indigo-800 underline hover:text-indigo-900">
            corporate scorecard
          </Link>
          , so migration across periods is not supported.
        </p>
        <p className="text-sm text-slate-600">
          Prior-year targets are shown for reference only — enter new targets before migrating. KPI lines
          with initiatives require a target per initiative; those targets must roll up to the parent KPI target
          (sum for Number/Currency, average for Percentage).
          Weights, initiatives, and assignees carry over; evidence, reviews, standards register, and performance data
          stay in the source year.
        </p>
      </header>

      {preview && preview.sameStrategicPeriod ? (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 text-sm text-indigo-950">
          <p className="font-semibold">Strategic period scope</p>
          <p className="mt-1">
            Both fiscal years belong to <span className="font-medium">{preview.sourceStrategicPeriod.name}</span> (
            {preview.sourceStrategicPeriod.startYear}–{preview.sourceStrategicPeriod.endYear}). KPI lines migrate within
            this period&apos;s corporate scorecard only.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <p>
              <span className="text-indigo-700">Source:</span> FY {preview.sourceYear}
            </p>
            <p>
              <span className="text-indigo-700">Target:</span> FY {preview.targetYear}
            </p>
          </div>
        </div>
      ) : null}

      {strategicPeriodMismatch ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <p className="font-semibold">Different strategic periods</p>
          <p className="mt-1">
            FY {sourceLabel} and FY {targetLabel} belong to different strategic periods. KPI migration is only allowed
            within one period because each period has its own corporate scorecard hierarchy. Choose fiscal years from the
            same period, or set up KPIs on the{" "}
            <Link href="/corporate-scorecard/kpis" className="font-medium underline">
              corporate card
            </Link>{" "}
            for the new period.
          </p>
        </div>
      ) : null}

      <section className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm ring-1 ring-indigo-100/60">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Source fiscal year</span>
            <select
              value={sourceFiscalYearId}
              onChange={(e) => setSourceFiscalYearId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select source…</option>
              {selectableSourceYears.map((fy) => (
                <option key={fy.id} value={fy.id} disabled={fy.id === targetFiscalYearId}>
                  FY {fy.year}
                  {fy.strategicPeriod?.name ? ` · ${fy.strategicPeriod.name}` : ""}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Target fiscal year</span>
            <select
              value={targetFiscalYearId}
              onChange={(e) => setTargetFiscalYearId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select target…</option>
              {selectableTargetYears.map((fy) => (
                <option key={fy.id} value={fy.id} disabled={fy.id === sourceFiscalYearId}>
                  FY {fy.year}
                  {fy.strategicPeriod?.name ? ` · ${fy.strategicPeriod.name}` : ""}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        {sourceFiscalYearId && targetFiscalYearId && sourceFiscalYearId === targetFiscalYearId ? (
          <p className="mt-3 text-sm text-amber-800">Source and target must be different fiscal years.</p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadPreview()}
            disabled={
              loading ||
              !sourceFiscalYearId ||
              !targetFiscalYearId ||
              sourceFiscalYearId === targetFiscalYearId ||
              strategicPeriodMismatch
            }
            className="rounded-lg border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
          >
            {loading ? "Loading…" : "Refresh list"}
          </button>
          <Link
            href={`/corporate-scorecard/kpis${targetFiscalYearId ? `?fiscalYearId=${targetFiscalYearId}` : ""}`}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Open corporate card (target FY)
          </Link>
        </div>
      </section>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
      ) : null}

      {result ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <p className="font-semibold">Migration complete</p>
          <p className="mt-1">
            Created {result.created.corporateKpis} corporate KPI(s), {result.created.initiatives} initiative(s),{" "}
            {result.created.departmentRows} department row(s), and {result.created.individualAssignments} individual
            assignment(s) in FY {result.targetYear}.
            {result.skippedSourceIds.length > 0
              ? ` ${result.skippedSourceIds.length} selection(s) were already in the target year and were skipped.`
              : null}
          </p>
        </div>
      ) : null}

      {preview && preview.sameStrategicPeriod ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Source KPIs — FY {sourceLabel}
                </h2>
                <p className="text-sm text-slate-600">
                  {availableKpis.length} available · {migratedKpis.length} already migrated
                  {searchQuery ? ` · ${filteredSourceKpis.length} matching search` : ""}
                  {pendingTargetCount > 0 ? ` · ${pendingTargetCount} need target update` : ""}
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  Prior FY target is reference only. Standalone KPIs need one new target; KPIs with initiatives
                  show editable rows below each line — enter a target on every initiative (parent total is the sum or average by measure).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={selectAllAvailable}
                  disabled={filteredAvailableKpis.length === 0}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Select all visible
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={selectedIds.size === 0}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Clear selection
                </button>
              </div>
            </div>

            <div className="border-b border-slate-200 px-4 py-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-[14rem] flex-1 text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Search KPIs</span>
                  <input
                    type="search"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") applySearch();
                    }}
                    placeholder="Title, SR no., objective, assignee…"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <button
                  type="button"
                  onClick={applySearch}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Search
                </button>
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>

            {filteredSourceKpis.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                {preview.kpis.length === 0
                  ? "No corporate KPIs in the source fiscal year."
                  : "No KPIs match your search."}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {sourceQuadrantGroups.map((group) => (
                  <div key={group.perspective} className={`border-l-4 ${group.accent}`}>
                    <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-2">
                      <h3 className="text-sm font-semibold text-slate-900">{group.label}</h3>
                      <p className="text-xs text-slate-500">{group.rows.length} KPI line(s)</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-left text-sm">
                        <thead className="bg-white text-xs font-semibold uppercase text-slate-600">
                          <tr>
                            <th className="px-3 py-2 w-10" />
                            <th className="px-3 py-2">No.</th>
                            <th className="px-3 py-2">SR No.</th>
                            <th className="px-3 py-2">Title</th>
                            <th className="px-3 py-2">Measure</th>
                            <th className="px-3 py-2">Prior FY target</th>
                            <th className="px-3 py-2">New target (required)</th>
                            <th className="px-3 py-2">Weight</th>
                            <th className="px-3 py-2">Initiatives</th>
                            <th className="px-3 py-2">Assignees</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {group.rows.flatMap((row) => {
                            const isAvailable = row.status === "available";
                            const checked = selectedIds.has(row.sourceCorporateKpiId);
                            const initiativeRollup = row.hasInitiatives
                              ? rollupInitiativeTargetDrafts(row, initiativeTargetDrafts)
                              : null;
                            const targetDraft = targetDrafts[row.sourceCorporateKpiId] ?? "";
                            const targetValid = rowTargetReady(row, targetDrafts, initiativeTargetDrafts);
                            const targetMissing = checked && !targetValid;
                            const parentTargetDisplay = row.hasInitiatives
                              ? initiativeRollup?.allValid
                                ? initiativeRollup.rollup
                                : "—"
                              : null;

                            const mainRow = (
                              <tr
                                key={row.sourceCorporateKpiId}
                                className={
                                  isAvailable ? (checked ? "bg-indigo-50/60" : "bg-white") : "bg-slate-50/80 text-slate-500"
                                }
                              >
                                <td className="px-3 py-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!isAvailable}
                                    onChange={() => toggleRow(row.sourceCorporateKpiId)}
                                    aria-label={`Select ${row.title}`}
                                  />
                                </td>
                                <td className="px-3 py-2 tabular-nums">{row.sourceNo}</td>
                                <td className="px-3 py-2">{row.srNo || "—"}</td>
                                <td className="px-3 py-2 max-w-xs">
                                  <div className="font-medium text-slate-900">{row.title}</div>
                                  <div className="text-xs text-slate-500 truncate">{row.specificObjective}</div>
                                  {row.hasInitiatives ? (
                                    <div className="mt-1 text-xs text-indigo-700">
                                      {row.initiatives.length} initiative(s) · prior{" "}
                                      {isPercentageMeasure(row.measure) ? "average" : "sum"}{" "}
                                      {row.priorInitiativeTargetSum}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2">{row.measure}</td>
                                <td className="px-3 py-2 tabular-nums text-slate-500">
                                  {row.hasInitiatives ? row.priorInitiativeTargetSum : row.targetOutput}
                                </td>
                                <td className="px-3 py-2">
                                  {isAvailable ? (
                                    row.hasInitiatives ? (
                                      <div className="space-y-1">
                                        <div
                                          className={`tabular-nums font-medium ${targetMissing ? "text-amber-800" : "text-slate-900"}`}
                                        >
                                          {parentTargetDisplay}
                                        </div>
                                        <div className="text-xs text-slate-500">Sum of initiatives</div>
                                      </div>
                                    ) : (
                                      <input
                                        type="number"
                                        step="any"
                                        min={0}
                                        placeholder="Enter new target"
                                        className={`${performanceTableInputClass()} ${targetMissing ? "border-amber-400 ring-1 ring-amber-300" : ""}`}
                                        value={targetDraft}
                                        onChange={(e) =>
                                          setTargetDrafts((prev) => ({
                                            ...prev,
                                            [row.sourceCorporateKpiId]: e.target.value
                                          }))
                                        }
                                        aria-label={`New target for ${row.title}`}
                                      />
                                    )
                                  ) : (
                                    <span className="tabular-nums text-slate-500">
                                      {row.targetTargetOutput ?? "—"}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 tabular-nums">{row.weight.toFixed(1)}%</td>
                                <td className="px-3 py-2 tabular-nums">
                                  {row.hasInitiatives ? row.initiatives.length : row.initiativeCount || "—"}
                                </td>
                                <td className="px-3 py-2">
                                  {!row.hasInitiatives ? (
                                    <AssigneesCell names={row.assigneeNames ?? []} />
                                  ) : (
                                    <span className="text-xs text-slate-400">Per initiative</span>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  {isAvailable ? (
                                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">
                                      Available
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                                      Migrated
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );

                            const initiativeRows =
                              row.hasInitiatives && isAvailable
                                ? row.initiatives.map((initiative) => {
                                    const draftKey = initiativeDraftKey(
                                      row.sourceCorporateKpiId,
                                      initiative.sourceInitiativeId
                                    );
                                    const draft = initiativeTargetDrafts[draftKey] ?? "";
                                    const initValid = parseNewTargetDraft(draft) !== null;
                                    const initMissing = checked && !initValid;
                                    return (
                                      <tr
                                        key={draftKey}
                                        className={checked ? "bg-indigo-50/30" : "bg-white"}
                                      >
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2 pl-8">
                                          <div className="text-sm text-slate-800">↳ {initiative.title}</div>
                                          <div className="text-xs text-slate-500">Initiative {initiative.sortOrder + 1}</div>
                                        </td>
                                        <td className="px-3 py-2">{row.measure}</td>
                                        <td className="px-3 py-2 tabular-nums text-slate-500">
                                          {initiative.priorTargetOutput}
                                        </td>
                                        <td className="px-3 py-2">
                                          <input
                                            type="number"
                                            step="any"
                                            min={0}
                                            placeholder="New initiative target"
                                            className={`${performanceTableInputClass()} ${initMissing ? "border-amber-400 ring-1 ring-amber-300" : ""}`}
                                            value={draft}
                                            onChange={(e) => {
                                              const value = e.target.value;
                                              setInitiativeTargetDrafts((prev) => ({
                                                ...prev,
                                                [draftKey]: value
                                              }));
                                              if (value.trim() !== "") {
                                                setSelectedIds((prev) => {
                                                  if (prev.has(row.sourceCorporateKpiId)) return prev;
                                                  const next = new Set(prev);
                                                  next.add(row.sourceCorporateKpiId);
                                                  return next;
                                                });
                                              }
                                            }}
                                            aria-label={`New target for initiative ${initiative.title}`}
                                          />
                                        </td>
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2" />
                                        <td className="px-3 py-2" />
                                      </tr>
                                    );
                                  })
                                : [];

                            return [mainRow, ...initiativeRows];
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
              <div className="text-sm text-slate-600">
                <p>
                  {selectionStats.count} selected · {selectionStats.initiatives} initiative(s) ·{" "}
                  {selectionStats.assignments} assignment(s)
                </p>
                {selectionStats.count > 0 && missingTargetCount > 0 ? (
                  <p className="mt-1 text-xs text-amber-800">
                    Enter new targets for {missingTargetCount} selected KPI
                    {missingTargetCount === 1 ? "" : "s"} — include every initiative where the line has child
                    initiatives.
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => void runMigration()}
                disabled={migrating || !canRunMigration}
                className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {migrating
                  ? "Migrating…"
                  : selectionStats.count === 0
                    ? "Select KPIs to migrate"
                    : missingTargetCount > 0
                      ? "Enter initiative targets to migrate"
                      : `Migrate ${selectionStats.count} KPI(s)`}
              </button>
            </div>
          </section>

          {migratedKpis.length > 0 ? (
            <section className="rounded-xl border border-emerald-200 bg-white shadow-sm">
              <div className="border-b border-emerald-100 px-4 py-3">
                <h2 className="text-lg font-semibold text-slate-900">Migrated in FY {targetLabel}</h2>
                <p className="text-sm text-slate-600">
                  Review and save plan targets here, or open the corporate card for initiative-level targets and assignee
                  changes.
                  {pendingTargetCount > 0 ? (
                    <span className="font-medium text-amber-800">
                      {" "}
                      {pendingTargetCount} KPI{pendingTargetCount === 1 ? "" : "s"} still need a target output set.
                    </span>
                  ) : null}
                  {searchQuery ? ` Showing ${filteredMigratedKpis.length} matching search.` : ""}
                </p>
              </div>
              {filteredMigratedKpis.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">No migrated KPIs match your search.</div>
              ) : (
                <div className="divide-y divide-emerald-100">
                  {migratedQuadrantGroups.map((group) => (
                    <div key={group.perspective} className={`border-l-4 ${group.accent}`}>
                      <div className="border-b border-emerald-50 bg-emerald-50/40 px-4 py-2">
                        <h3 className="text-sm font-semibold text-slate-900">{group.label}</h3>
                        <p className="text-xs text-slate-500">{group.rows.length} migrated KPI line(s)</p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-sm">
                          <thead className="bg-white text-xs font-semibold uppercase text-slate-600">
                            <tr>
                              <th className="px-3 py-2">SR No.</th>
                              <th className="px-3 py-2">Title</th>
                              <th className="px-3 py-2">Measure</th>
                              <th className="px-3 py-2">Target (FY {targetLabel})</th>
                              <th className="px-3 py-2">Weight</th>
                              <th className="px-3 py-2">Initiatives</th>
                              <th className="px-3 py-2">Assignees</th>
                              <th className="px-3 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.rows.map((row) => {
                              const targetId = row.targetCorporateKpiId!;
                              const draft = editDrafts[targetId] ?? {
                                targetOutput: String(row.targetTargetOutput ?? 0),
                                weight: String(row.targetWeight ?? row.weight)
                              };
                              const needsTarget = row.needsTargetUpdate || parseNewTargetDraft(draft.targetOutput) === null;
                              return (
                                <tr
                                  key={row.sourceCorporateKpiId}
                                  className={needsTarget ? "bg-amber-50/60" : "bg-white"}
                                >
                                  <td className="px-3 py-2">{row.srNo || "—"}</td>
                                  <td className="px-3 py-2 max-w-xs">
                                    <div className="font-medium text-slate-900">{row.title}</div>
                                    <div className="text-xs text-slate-500">
                                      Prior FY {sourceLabel} target: {row.targetOutput} · migrated to FY {targetLabel}
                                    </div>
                                    {needsTarget ? (
                                      <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                                        Set target output
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2">{row.measure}</td>
                                  <td className="px-3 py-2">
                                    <input
                                      type="number"
                                      step="any"
                                      min={0}
                                      className={`${performanceTableInputClass()} ${needsTarget ? "border-amber-400 ring-1 ring-amber-300" : ""}`}
                                      value={draft.targetOutput}
                                      onChange={(e) =>
                                        setEditDrafts((prev) => ({
                                          ...prev,
                                          [targetId]: { ...draft, targetOutput: e.target.value }
                                        }))
                                      }
                                    />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input
                                      type="number"
                                      step="0.1"
                                      min={0}
                                      max={100}
                                      className={performanceTableInputClass()}
                                      value={draft.weight}
                                      onChange={(e) =>
                                        setEditDrafts((prev) => ({
                                          ...prev,
                                          [targetId]: { ...draft, weight: e.target.value }
                                        }))
                                      }
                                    />
                                    <span className="ml-0.5 text-slate-500">%</span>
                                  </td>
                                  <td className="px-3 py-2 tabular-nums">{row.initiativeCount}</td>
                                  <td className="px-3 py-2">
                                    <AssigneesCell names={row.assigneeNames ?? []} />
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex flex-wrap justify-end gap-2">
                                      <button
                                        type="button"
                                        disabled={savingId === targetId}
                                        onClick={() => void saveMigratedKpi(row)}
                                        className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
                                      >
                                        {savingId === targetId ? "Saving…" : "Save"}
                                      </button>
                                      <Link
                                        href={`/corporate-scorecard/kpis?fiscalYearId=${targetFiscalYearId}`}
                                        className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        Full edit
                                      </Link>
                                      <button
                                        type="button"
                                        disabled={deletingId === targetId}
                                        onClick={() => void deleteMigratedKpi(row)}
                                        className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                                      >
                                        {deletingId === targetId ? "Removing…" : "Remove"}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
