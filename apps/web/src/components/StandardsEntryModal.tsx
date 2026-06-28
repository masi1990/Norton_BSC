"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson, apiUrl } from "@/lib/api";
import {
  STANDARDS_DOCUMENT_TYPES,
  STANDARDS_STAGE_CATALOG,
  defaultDocumentTypeForStage,
  stageLabel,
  type StandardsMonthlyMatrixReport,
  type StandardsStageKey
} from "@/lib/standardsStageCatalog";
import { StandardsMonthlyMatrixPanels } from "@/components/StandardsMonthlyMatrixTable";
import { AggregationModeBadge, ProcessOwnerBadge, StandardsKpiBadge } from "@/components/CascadeIndicators";
import {
  ASSIGNEES_LABEL,
  KPI_OWNER_LABEL,
  STANDARDS_REGISTER_LABEL,
  STANDARDS_REGISTER_READ_ONLY,
  TC_MANAGER_LABEL
} from "@/lib/kpiLineTerminology";

type StandardsProject = {
  id: string;
  projectRef: string;
  documentType: string;
  proceduralStage: StandardsStageKey;
  title: string | null;
  titleEn: string | null;
  titleFr: string | null;
  technicalCommitteeId: string | null;
  publishedAt: string | null;
  updatedAt: string;
  technicalCommittee?: { id: string; code: string; name: string } | null;
  publishedDocuments?: Array<{
    id: string;
    language: string;
    fileName: string;
    fileUrl: string;
    mimeType: string | null;
  }>;
};

type TechnicalCommittee = {
  id: string;
  code: string;
  name: string;
  manager?: { id: string; name: string } | null;
};

type LinePerson = { id: string; name: string };

type LineAssignee = {
  userId: string;
  name: string;
  isProcessOwner: boolean;
  weight: number;
  targetOutput: number;
  reviewingManager: LinePerson | null;
};

type StandardsProgressResponse = {
  departmentKpiId: string;
  fiscalYearId: string;
  kpiTitle: string;
  targetOutput: number;
  standardsKpiKind: "SectorDeliverables" | "PipelineStatus";
  aggregationMode: string;
  technicalCommittee: TechnicalCommittee | null;
  technicalCommittees: TechnicalCommittee[];
  tcManager: LinePerson | null;
  processOwner: LineAssignee | null;
  assignees: LineAssignee[];
  canEdit: boolean;
  assigneeCount: number;
  lastUpdatedAt: string | null;
  lastUpdatedBy: { id: string; name: string } | null;
  monthlyMatrix?: StandardsMonthlyMatrixReport;
  monthlyMatrixByTechnicalCommittee?: Record<string, StandardsMonthlyMatrixReport>;
  matrixSource?: "manual" | "derived";
  projects: StandardsProject[];
};

type DraftProject = {
  key: string;
  projectRef: string;
  documentType: string;
  proceduralStage: StandardsStageKey;
  titleEn: string;
  titleFr: string;
  technicalCommitteeId: string;
  publishedAt: string;
  delete?: boolean;
};

const PIPELINE_STAGES: StandardsStageKey[] = [
  "Preliminary",
  "Proposal",
  "Preparatory",
  "Committee",
  "Enquiry",
  "Ballot",
  "Approval"
];

const stageDisplay: Record<StandardsStageKey, string> = Object.fromEntries(
  STANDARDS_STAGE_CATALOG.map((row) => [row.stage, stageLabel(row.index, row.stageName)])
) as Record<StandardsStageKey, string>;

type StandardsEntryModalProps = {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
  departmentKpiId: string;
  fiscalYearId: string;
  kpiTitle: string;
};

function toDraft(project: StandardsProject): DraftProject {
  return {
    key: project.id,
    projectRef: project.projectRef,
    documentType: project.documentType,
    proceduralStage: project.proceduralStage,
    titleEn: project.titleEn ?? project.title ?? "",
    titleFr: project.titleFr ?? "",
    technicalCommitteeId: project.technicalCommitteeId ?? project.technicalCommittee?.id ?? "",
    publishedAt: project.publishedAt ? project.publishedAt.slice(0, 10) : ""
  };
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.includes(",") ? result.split(",")[1]! : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function cloneMatrix(matrix: StandardsMonthlyMatrixReport): StandardsMonthlyMatrixReport {
  return JSON.parse(JSON.stringify(matrix)) as StandardsMonthlyMatrixReport;
}

function columnTotalsForRows(rows: StandardsMonthlyMatrixReport["pipeline"]): number[] {
  const totals = Array(12).fill(0);
  for (const row of rows) {
    row.months.forEach((value, index) => {
      totals[index] += value;
    });
  }
  return totals;
}

function updateMatrixMonth(
  matrix: StandardsMonthlyMatrixReport,
  section: "pipeline" | "published",
  stage: StandardsStageKey,
  monthIndex: number,
  rawValue: string
): StandardsMonthlyMatrixReport {
  const next = cloneMatrix(matrix);
  const parsed = Math.max(0, Math.floor(Number(rawValue) || 0));
  next[section] = next[section].map((row) => {
    if (row.stage !== stage) return row;
    const months = [...row.months];
    months[monthIndex] = parsed;
    return { ...row, months, total: months.reduce((sum, n) => sum + n, 0) };
  });
  if (section === "pipeline") {
    next.pipelineTotals = columnTotalsForRows(next.pipeline);
  } else {
    next.publishedTotals = columnTotalsForRows(next.published);
  }
  return next;
}

function matrixToStageMonthCounts(
  matrix: StandardsMonthlyMatrixReport,
  isSector: boolean
): Array<{ stage: StandardsStageKey; months: number[] }> {
  const rows = isSector ? matrix.published : matrix.pipeline;
  return rows.map((row) => ({
    stage: row.stage,
    months: row.months.map((n) => Math.max(0, Math.floor(Number(n) || 0)))
  }));
}

export function StandardsEntryModal({
  open,
  onClose,
  onSaved,
  departmentKpiId,
  fiscalYearId,
  kpiTitle
}: StandardsEntryModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [meta, setMeta] = useState<StandardsProgressResponse | null>(null);
  const [drafts, setDrafts] = useState<DraftProject[]>([]);
  const [matrixDraft, setMatrixDraft] = useState<StandardsMonthlyMatrixReport | null>(null);

  const isSector = meta?.standardsKpiKind === "SectorDeliverables";
  const lineTechnicalCommittee = meta?.technicalCommittee ?? null;
  const hasFixedLineTc = Boolean(lineTechnicalCommittee?.id);
  const allowedStages = useMemo(() => {
    if (isSector) return ["PublishedStandard"] as StandardsStageKey[];
    return PIPELINE_STAGES;
  }, [isSector]);

  const committees = useMemo(() => {
    if (meta?.technicalCommittees?.length) return meta.technicalCommittees;
    if (meta?.technicalCommittee) return [meta.technicalCommittee];
    return [];
  }, [meta?.technicalCommittee, meta?.technicalCommittees]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<StandardsProgressResponse>(
        `/api/standards/tc-lines/${departmentKpiId}/progress?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setMeta(data);
      setDrafts(data.projects.map(toDraft));
      setMatrixDraft(data.monthlyMatrix ? cloneMatrix(data.monthlyMatrix) : null);
    } catch (e) {
      setError((e as Error).message);
      setMeta(null);
      setDrafts([]);
      setMatrixDraft(null);
    } finally {
      setLoading(false);
    }
  }, [departmentKpiId, fiscalYearId]);

  useEffect(() => {
    if (!open) return;
    setSuccess(null);
    void load();
  }, [open, load]);

  const projectsById = useMemo(() => {
    const map = new Map<string, StandardsProject>();
    for (const project of meta?.projects ?? []) {
      map.set(project.id, project);
    }
    return map;
  }, [meta?.projects]);

  const groupedSectorDrafts = useMemo(() => {
    if (!isSector) return [];
    const groups = new Map<string, { committee: TechnicalCommittee | null; rows: DraftProject[] }>();
    for (const row of drafts) {
      const committee =
        committees.find((tc) => tc.id === row.technicalCommitteeId) ??
        (row.technicalCommitteeId
          ? { id: row.technicalCommitteeId, code: "?", name: "Unknown TC", manager: null }
          : null);
      const key = row.technicalCommitteeId || "__none__";
      const bucket = groups.get(key) ?? { committee, rows: [] };
      bucket.rows.push(row);
      groups.set(key, bucket);
    }
    return [...groups.values()].sort((a, b) =>
      (a.committee?.code ?? "ZZZ").localeCompare(b.committee?.code ?? "ZZZ")
    );
  }, [committees, drafts, isSector]);

  const addRow = () => {
    const defaultStage = allowedStages[0] ?? "Preliminary";
    const defaultTc = lineTechnicalCommittee?.id ?? committees[0]?.id ?? "";
    setDrafts((rows) => [
      ...rows,
      {
        key: `new-${Date.now()}`,
        projectRef: "",
        documentType: defaultDocumentTypeForStage(defaultStage),
        proceduralStage: defaultStage,
        titleEn: "",
        titleFr: "",
        technicalCommitteeId: defaultTc,
        publishedAt: ""
      }
    ]);
  };

  const addPublishedRow = () => {
    const defaultTc = lineTechnicalCommittee?.id ?? committees[0]?.id ?? "";
    setDrafts((rows) => [
      ...rows,
      {
        key: `new-${Date.now()}`,
        projectRef: "",
        documentType: "ARS",
        proceduralStage: "PublishedStandard",
        titleEn: "",
        titleFr: "",
        technicalCommitteeId: defaultTc,
        publishedAt: ""
      }
    ]);
  };

  const updateRow = (key: string, patch: Partial<DraftProject>) => {
    setDrafts((rows) =>
      rows.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.proceduralStage) {
          next.documentType = defaultDocumentTypeForStage(patch.proceduralStage);
        }
        return next;
      })
    );
  };

  const removeRow = (key: string) => {
    setDrafts((rows) => {
      const target = rows.find((row) => row.key === key);
      if (!target) return rows;
      // Unsaved blank rows can be dropped immediately — no API delete needed.
      if (target.key.startsWith("new-") && !target.projectRef.trim()) {
        return rows.filter((row) => row.key !== key);
      }
      return rows.map((row) => (row.key === key ? { ...row, delete: !row.delete } : row));
    });
  };

  const projectsForSave = (rows: DraftProject[]) =>
    rows
      .filter((row) => row.delete === true || row.projectRef.trim().length > 0)
      .map((row) => ({
        projectRef: row.projectRef.trim(),
        documentType: row.documentType,
        proceduralStage: row.proceduralStage,
        titleEn: row.titleEn.trim() || null,
        titleFr: row.titleFr.trim() || null,
        title: row.titleEn.trim() || null,
        technicalCommitteeId: row.technicalCommitteeId || lineTechnicalCommittee?.id || null,
        publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null,
        delete: row.delete === true
      }));

  const uploadDocument = async (progressId: string, language: "en" | "fr", file: File) => {
    setUploadingKey(`${progressId}-${language}`);
    setError(null);
    try {
      const dataBase64 = await fileToBase64(file);
      await apiJson(`/api/standards/projects/${progressId}/documents`, {
        method: "POST",
        body: JSON.stringify({
          language,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          dataBase64
        })
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!meta?.canEdit || saving || saveInFlightRef.current) return;
    if (!matrixDraft) {
      setError("Monthly matrix is not loaded yet.");
      return;
    }
    saveInFlightRef.current = true;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = projectsForSave(drafts);
      const active = payload.filter((row) => !row.delete);
      for (const row of active) {
        if (!row.projectRef.trim()) {
          throw new Error("Every standard needs a reference code.");
        }
        if (isSector && !hasFixedLineTc && !row.technicalCommitteeId) {
          throw new Error("Select a technical committee for each published standard.");
        }
        if (isSector && (!row.titleEn?.trim() || !row.titleFr?.trim())) {
          throw new Error("Published standards require titles in both English and French.");
        }
        if (isSector && row.publishedAt) {
          const published = new Date(row.publishedAt);
          if (Number.isNaN(published.getTime())) {
            throw new Error("Published date is invalid.");
          }
        }
      }
      await apiJson(`/api/standards/tc-lines/${departmentKpiId}/progress`, {
        method: "PUT",
        body: JSON.stringify({
          fiscalYearId,
          projects: payload,
          stageMonthCounts: matrixToStageMonthCounts(matrixDraft, isSector)
        })
      });
      onSaved?.();
      setSuccess(
        isSector
          ? "Stage 7 monthly counts and published standards saved — scorecards synced."
          : "Pipeline monthly counts and projects saved — scorecards synced."
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  const renderDocumentCell = (row: DraftProject) => {
    const saved = projectsById.get(row.key);
    if (!isSector || !saved) {
      return <span className="text-xs text-slate-400">Save row first</span>;
    }
    const docs = saved.publishedDocuments ?? [];
    const enDoc = docs.find((d) => d.language === "en");
    const frDoc = docs.find((d) => d.language === "fr");
    return (
      <div className="flex flex-col gap-2">
        {(["en", "fr"] as const).map((lang) => {
          const doc = lang === "en" ? enDoc : frDoc;
          const busy = uploadingKey === `${saved.id}-${lang}`;
          return (
            <div key={lang} className="flex flex-wrap items-center gap-2">
              <span className="w-6 text-xs font-semibold uppercase text-slate-500">{lang}</span>
              {doc ? (
                <a
                  href={apiUrl(doc.fileUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-indigo-700 underline"
                >
                  {doc.fileName}
                </a>
              ) : (
                <span className="text-xs text-slate-400">No file</span>
              )}
              {meta?.canEdit ? (
                <label className="cursor-pointer text-xs font-medium text-indigo-700 hover:underline">
                  {busy ? "Uploading…" : doc ? "Replace" : "Attach"}
                  <input
                    type="file"
                    className="hidden"
                    disabled={saving || busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadDocument(saved.id, lang, file);
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  if (!open) return null;

  const lineAssignees = (meta?.assignees ?? []).filter((row) => !row.isProcessOwner);
  const modalTitle = isSector
    ? "Standards register — sector deliverables"
    : "Standards register — pipeline status";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="standards-entry-title"
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="standards-entry-title" className="text-lg font-semibold text-slate-900">
              {STANDARDS_REGISTER_LABEL}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{modalTitle}</p>
            <p className="mt-1 text-sm text-slate-600">{kpiTitle || meta?.kpiTitle}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <AggregationModeBadge mode={meta?.aggregationMode ?? "SharedOutcome"} />
                <StandardsKpiBadge />
                {meta?.processOwner?.isProcessOwner ? <ProcessOwnerBadge isProcessOwner /> : null}
                {meta?.technicalCommittee ? (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    {meta.technicalCommittee.code} — {meta.technicalCommittee.name}
                  </span>
                ) : null}
                {isSector ? (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900">Stage 7 — ARS published</span>
                ) : (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">Stages 0–6 — pipeline</span>
                )}
              </div>
              {meta ? (
                <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{TC_MANAGER_LABEL}</p>
                    <p className="mt-1 font-medium text-slate-900">
                      {meta.tcManager?.name ??
                        meta.technicalCommittee?.manager?.name ??
                        "Not assigned"}
                    </p>
                    {meta.technicalCommittee ? (
                      <p className="mt-0.5 text-xs text-slate-600">
                        {meta.technicalCommittee.code} — {meta.technicalCommittee.name}
                      </p>
                    ) : isSector ? (
                      <p className="mt-0.5 text-xs text-slate-600">Sector line — managers vary by TC below</p>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">KPI line team</p>
                    {meta.processOwner ? (
                      <p className="mt-1 text-slate-900">
                        <span className="font-medium text-slate-500">{KPI_OWNER_LABEL}:</span>{" "}
                        <span className="font-medium">{meta.processOwner.name}</span>
                      </p>
                    ) : (
                      <p className="mt-1 text-slate-600">No KPI owner designated</p>
                    )}
                    {lineAssignees.length > 0 ? (
                      <p className="mt-2 text-slate-700">
                        <span className="font-medium text-slate-500">{ASSIGNEES_LABEL}:</span>{" "}
                        {lineAssignees.map((assignee) => assignee.name).join(", ")}
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">No assignees on this line</p>
                    )}
                  </div>
                </div>
              ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {error ? <p className="text-sm text-rose-700">{error}</p> : null}
            {success ? <p className="text-sm text-emerald-700">{success}</p> : null}
            {loading ? (
              <p className="text-sm text-slate-500">Loading standards register…</p>
            ) : error && !meta ? null : (
              <>
                {!meta?.canEdit ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                    {STANDARDS_REGISTER_READ_ONLY}
                  </p>
                ) : matrixDraft ? (
                  <p className="rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
                    As TC manager, enter monthly counts in the matrix below (stages{" "}
                    {isSector ? "7" : "0–6"}). Totals sync to scorecards for everyone on this line when you
                    save. You can also register individual standards projects below.
                  </p>
                ) : null}

                {!isSector ? (
                  <>
                    {matrixDraft ? (
                      <StandardsMonthlyMatrixPanels
                        matrix={matrixDraft}
                        showPublished={false}
                        editable={!!meta?.canEdit}
                        disabled={saving}
                        onMonthChange={(section, stage, monthIndex, value) =>
                          setMatrixDraft((current) =>
                            current ? updateMatrixMonth(current, section, stage, monthIndex, value) : current
                          )
                        }
                      />
                    ) : null}

                    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                        <h3 className="text-sm font-semibold text-slate-900">Standards projects</h3>
                        <p className="mt-1 text-xs text-slate-600">
                          Register pipeline projects — Ref, type, stage, and title (aligned with the standards
                          pipeline report).
                        </p>
                      </header>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="p-2">Ref</th>
                              <th className="p-2">Type</th>
                              <th className="p-2">Stage</th>
                              <th className="p-2">Title</th>
                              {meta?.canEdit ? <th className="w-16 p-2" /> : null}
                            </tr>
                          </thead>
                          <tbody>
                            {drafts.length === 0 ? (
                              <tr>
                                <td colSpan={meta?.canEdit ? 5 : 4} className="p-4 text-slate-500">
                                  No standards projects registered yet.
                                </td>
                              </tr>
                            ) : (
                              drafts.map((row) => (
                                <tr
                                  key={row.key}
                                  className={`border-t border-slate-100 ${row.delete ? "opacity-50 line-through" : ""}`}
                                >
                                  <td className="p-2">
                                    {meta?.canEdit ? (
                                      <input
                                        className="w-full rounded border border-slate-300 px-2 py-1"
                                        value={row.projectRef}
                                        disabled={saving}
                                        onChange={(e) => updateRow(row.key, { projectRef: e.target.value })}
                                        placeholder="NWIP-001"
                                      />
                                    ) : (
                                      row.projectRef
                                    )}
                                  </td>
                                  <td className="p-2">
                                    {meta?.canEdit ? (
                                      <select
                                        className="w-full rounded border border-slate-300 px-2 py-1"
                                        value={row.documentType}
                                        disabled={saving}
                                        onChange={(e) => updateRow(row.key, { documentType: e.target.value })}
                                      >
                                        {STANDARDS_DOCUMENT_TYPES.map((type) => (
                                          <option key={type} value={type}>
                                            {type}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      row.documentType
                                    )}
                                  </td>
                                  <td className="p-2">
                                    {meta?.canEdit ? (
                                      <select
                                        className="w-full rounded border border-slate-300 px-2 py-1"
                                        value={row.proceduralStage}
                                        disabled={saving}
                                        onChange={(e) =>
                                          updateRow(row.key, {
                                            proceduralStage: e.target.value as StandardsStageKey
                                          })
                                        }
                                      >
                                        {allowedStages.map((stage) => (
                                          <option key={stage} value={stage}>
                                            {stageDisplay[stage]}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      stageDisplay[row.proceduralStage]
                                    )}
                                  </td>
                                  <td className="p-2">
                                    {meta?.canEdit ? (
                                      <input
                                        className="w-full rounded border border-slate-300 px-2 py-1"
                                        value={row.titleEn}
                                        disabled={saving}
                                        onChange={(e) => updateRow(row.key, { titleEn: e.target.value })}
                                      />
                                    ) : (
                                      row.titleEn || "—"
                                    )}
                                  </td>
                                  {meta?.canEdit ? (
                                    <td className="p-2">
                                      <div className="flex flex-col gap-1">
                                        <button
                                          type="button"
                                          disabled={saving}
                                          className="text-left text-xs text-rose-700 hover:underline"
                                          onClick={() => removeRow(row.key)}
                                        >
                                          {row.delete ? "Undo remove" : "Remove"}
                                        </button>
                                        {row.key.startsWith("new-") && !row.projectRef.trim() ? (
                                          <button
                                            type="button"
                                            disabled={saving}
                                            className="text-left text-xs text-slate-500 hover:underline"
                                            onClick={() =>
                                              setDrafts((rows) => rows.filter((item) => item.key !== row.key))
                                            }
                                          >
                                            Discard
                                          </button>
                                        ) : null}
                                      </div>
                                    </td>
                                  ) : null}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </>
                ) : null}

                {isSector ? (
                  <div className="space-y-6">
                    {matrixDraft ? (
                      <StandardsMonthlyMatrixPanels
                        matrix={matrixDraft}
                        showPipeline={false}
                        editable={!!meta?.canEdit}
                        disabled={saving}
                        onMonthChange={(section, stage, monthIndex, value) =>
                          setMatrixDraft((current) =>
                            current ? updateMatrixMonth(current, section, stage, monthIndex, value) : current
                          )
                        }
                      />
                    ) : null}
                    {meta?.canEdit && groupedSectorDrafts.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3">
                        <p className="text-sm text-indigo-950">
                          Register published African Regional Standards (ARS) for{" "}
                          {lineTechnicalCommittee
                            ? `${lineTechnicalCommittee.code} — ${lineTechnicalCommittee.name}`
                            : "the selected technical committee"}
                          . Counts sync to your scorecard months when you save.
                        </p>
                        <button
                          type="button"
                          disabled={saving || committees.length === 0}
                          onClick={addPublishedRow}
                          className="shrink-0 rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
                        >
                          + Add published standard
                        </button>
                      </div>
                    ) : null}
                    {groupedSectorDrafts.length === 0 ? (
                      <>
                        <p className="text-sm text-slate-500">No published standards registered yet.</p>
                      </>
                    ) : (
                      groupedSectorDrafts.map((group) => {
                        const tcKey = group.committee?.id ?? "__none__";
                        const tcMatrix = meta?.monthlyMatrixByTechnicalCommittee?.[tcKey];
                        return (
                        <section key={group.committee?.id ?? "none"} className="space-y-4">
                          <header className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                            <h3 className="text-sm font-semibold text-slate-900">
                              {group.committee
                                ? `${group.committee.code} — ${group.committee.name}`
                                : "Unassigned technical committee"}
                            </h3>
                            {group.committee?.manager ? (
                              <p className="mt-0.5 text-xs text-slate-600">
                                TC manager: <span className="font-medium">{group.committee.manager.name}</span>
                              </p>
                            ) : null}
                          </header>

                          {tcMatrix && !matrixDraft ? (
                            <StandardsMonthlyMatrixPanels matrix={tcMatrix} showPipeline={false} />
                          ) : null}

                          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                            <header className="border-b border-slate-200 bg-slate-50 px-3 py-2">
                              <h4 className="text-sm font-semibold text-slate-900">Published standards register</h4>
                              <p className="mt-0.5 text-xs text-slate-600">Ref, titles, publication date, and final documents.</p>
                            </header>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[900px] text-left text-sm">
                              <thead className="text-xs uppercase text-slate-500">
                                <tr>
                                  {!hasFixedLineTc ? <th className="p-2">TC</th> : null}
                                  <th className="p-2">Ref</th>
                                  <th className="p-2">Title (English)</th>
                                  <th className="p-2">Title (French)</th>
                                  <th className="p-2">Published</th>
                                  <th className="p-2">Final documents</th>
                                  {meta?.canEdit ? <th className="p-2 w-16" /> : null}
                                </tr>
                              </thead>
                              <tbody>
                                {group.rows.map((row) => (
                                  <tr
                                    key={row.key}
                                    className={`border-t border-slate-100 ${row.delete ? "opacity-50 line-through" : ""}`}
                                  >
                                    {!hasFixedLineTc ? (
                                      <td className="p-2">
                                        {meta?.canEdit ? (
                                          <select
                                            className="w-full min-w-[8rem] rounded border border-slate-300 px-2 py-1 text-sm"
                                            value={row.technicalCommitteeId}
                                            disabled={saving}
                                            onChange={(e) =>
                                              updateRow(row.key, { technicalCommitteeId: e.target.value })
                                            }
                                          >
                                            <option value="">Select TC…</option>
                                            {committees.map((tc) => (
                                              <option key={tc.id} value={tc.id}>
                                                {tc.code}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          group.committee?.code ?? "—"
                                        )}
                                      </td>
                                    ) : null}
                                    <td className="p-2">
                                      {meta?.canEdit ? (
                                        <input
                                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                                          value={row.projectRef}
                                          disabled={saving}
                                          onChange={(e) => updateRow(row.key, { projectRef: e.target.value })}
                                          placeholder="ARS-001"
                                        />
                                      ) : (
                                        row.projectRef
                                      )}
                                    </td>
                                    <td className="p-2">
                                      {meta?.canEdit ? (
                                        <input
                                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                                          value={row.titleEn}
                                          disabled={saving}
                                          onChange={(e) => updateRow(row.key, { titleEn: e.target.value })}
                                        />
                                      ) : (
                                        row.titleEn || "—"
                                      )}
                                    </td>
                                    <td className="p-2">
                                      {meta?.canEdit ? (
                                        <input
                                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                                          value={row.titleFr}
                                          disabled={saving}
                                          onChange={(e) => updateRow(row.key, { titleFr: e.target.value })}
                                        />
                                      ) : (
                                        row.titleFr || "—"
                                      )}
                                    </td>
                                    <td className="p-2">
                                      {meta?.canEdit ? (
                                        <input
                                          type="date"
                                          className="rounded border border-slate-300 px-2 py-1 text-sm"
                                          value={row.publishedAt}
                                          disabled={saving}
                                          onChange={(e) => updateRow(row.key, { publishedAt: e.target.value })}
                                        />
                                      ) : (
                                        row.publishedAt || "—"
                                      )}
                                    </td>
                                    <td className="p-2">{renderDocumentCell(row)}</td>
                                    {meta?.canEdit ? (
                                      <td className="p-2">
                                        <div className="flex flex-col gap-1">
                                          <button
                                            type="button"
                                            disabled={saving}
                                            className="text-left text-xs text-rose-700 hover:underline"
                                            onClick={() => removeRow(row.key)}
                                          >
                                            {row.delete ? "Undo remove" : "Remove"}
                                          </button>
                                          {row.key.startsWith("new-") && !row.projectRef.trim() ? (
                                            <button
                                              type="button"
                                              disabled={saving}
                                              className="text-left text-xs text-slate-500 hover:underline"
                                              onClick={() =>
                                                setDrafts((rows) => rows.filter((item) => item.key !== row.key))
                                              }
                                            >
                                              Discard
                                            </button>
                                          ) : null}
                                        </div>
                                      </td>
                                    ) : null}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          </div>
                        </section>
                      );
                      })
                    )}
                  </div>
                ) : null}

                {isSector && meta?.canEdit && !hasFixedLineTc ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="text-sm text-slate-700">
                      Technical committee for new standard
                      <select
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                        id="new-sector-tc"
                        defaultValue={committees[0]?.id ?? ""}
                      >
                        {committees.map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            {tc.code} — {tc.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={saving || committees.length === 0}
                        className="text-sm font-medium text-indigo-700 hover:underline disabled:opacity-50"
                        onClick={() => {
                          const select = document.getElementById("new-sector-tc") as HTMLSelectElement | null;
                          const tcId = select?.value ?? committees[0]?.id ?? "";
                          setDrafts((rows) => [
                            ...rows,
                            {
                              key: `new-${Date.now()}`,
                              projectRef: "",
                              documentType: "ARS",
                              proceduralStage: "PublishedStandard",
                              titleEn: "",
                              titleFr: "",
                              technicalCommitteeId: tcId,
                              publishedAt: ""
                            }
                          ]);
                        }}
                      >
                        + Add published standard
                      </button>
                    </div>
                  </div>
                ) : isSector && meta?.canEdit && hasFixedLineTc && groupedSectorDrafts.length > 0 ? (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={addPublishedRow}
                      className="text-sm font-medium text-indigo-700 hover:underline disabled:opacity-50"
                    >
                      + Add another published standard
                    </button>
                  </div>
                ) : null}

                {!isSector && meta?.canEdit ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={addRow}
                      disabled={saving}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                    >
                      + Add project
                    </button>
                    <p className="text-xs text-slate-500">
                      Add pipeline rows with a reference code (e.g. NWIP-001). Empty rows are ignored on save.
                    </p>
                  </div>
                ) : null}
              </>
            )}
            {error && meta ? <p className="text-sm text-rose-700">{error}</p> : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
            {meta?.canEdit ? (
              <button
                type="submit"
                disabled={saving || loading}
                className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save matrix & sync scorecards"}
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
