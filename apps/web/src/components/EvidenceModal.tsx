"use client";

import { FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";
import {
  CONTRIBUTOR_LABEL,
  EVIDENCE_CONTRIBUTION_HINT,
  EVIDENCE_LOCKED_MESSAGE,
  evidenceViewOnlyMessage
} from "@/lib/kpiLineTerminology";

export type EvidenceArtifact = {
  id: string;
  scorecardId: string;
  fileName: string;
  fileUrl: string;
  mimeType: string | null;
  confidence: number;
  createdAt: string;
  owner: { id: string; name: string };
  canEdit: boolean;
};

export type NarrativeEntry = {
  scorecardId: string;
  summary: string;
  correctiveAction: string;
  timeline: string;
  updatedAt: string;
  owner: { id: string; name: string };
  canEdit: boolean;
};

type KpiLineEvidence = {
  departmentKpiId: string;
  fiscalYearId: string;
  kpiTitle: string;
  scorecardId: string | null;
  locked: boolean;
  narrative: {
    summary: string;
    correctiveAction: string;
    timeline: string;
  } | null;
  narratives?: NarrativeEntry[];
  artifacts: EvidenceArtifact[];
};

type EvidenceModalBaseProps = {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
  fiscalYearId: string;
  kpiTitle: string;
  canEdit: boolean;
  /** When set, the viewer is browsing another employee's scorecard (read-only contributions). */
  viewingEmployeeName?: string | null;
};

type EvidenceModalProps = EvidenceModalBaseProps &
  (
    | { departmentKpiId: string; corporateKpiId?: never; initiativeId?: never }
    | { departmentKpiId?: never; corporateKpiId: string; initiativeId?: string | null }
  );

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const ROWS_PER_PAGE = 5;

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: "short" });

type EvidenceDetailRow = {
  scorecardId: string;
  owner: { id: string; name: string };
  canEdit: boolean;
  narrative: NarrativeEntry | null;
  attachments: EvidenceArtifact[];
  sortAt: string;
};

function rowTypeLabel(row: EvidenceDetailRow) {
  if (row.narrative && row.attachments.length > 0) return "Narrative + files";
  if (row.narrative) return "Narrative";
  return "Attachment";
}

export function buildEvidenceDetailRows(
  artifacts: EvidenceArtifact[],
  narratives: NarrativeEntry[]
): EvidenceDetailRow[] {
  const byOwner = new Map<string, EvidenceDetailRow>();

  const ensureRow = (owner: { id: string; name: string }) => {
    const existing = byOwner.get(owner.id);
    if (existing) return existing;
    const created: EvidenceDetailRow = {
      scorecardId: "",
      owner,
      canEdit: false,
      narrative: null,
      attachments: [],
      sortAt: ""
    };
    byOwner.set(owner.id, created);
    return created;
  };

  for (const artifact of artifacts) {
    const row = ensureRow(artifact.owner);
    if (!row.attachments.some((item) => item.id === artifact.id)) {
      row.attachments.push(artifact);
    }
    row.scorecardId = row.scorecardId || artifact.scorecardId;
    row.canEdit = row.canEdit || artifact.canEdit;
    if (!row.sortAt || artifact.createdAt.localeCompare(row.sortAt) > 0) {
      row.sortAt = artifact.createdAt;
    }
  }

  for (const entry of narratives) {
    const row = ensureRow(entry.owner);
    row.narrative = entry;
    row.scorecardId = entry.scorecardId;
    row.canEdit = row.canEdit || entry.canEdit;
    if (!row.sortAt || entry.updatedAt.localeCompare(row.sortAt) > 0) {
      row.sortAt = entry.updatedAt;
    }
    for (const artifact of artifacts) {
      const belongsToEntry =
        artifact.scorecardId === entry.scorecardId || artifact.owner.id === entry.owner.id;
      if (belongsToEntry && !row.attachments.some((item) => item.id === artifact.id)) {
        row.attachments.push(artifact);
      }
    }
  }

  return Array.from(byOwner.values())
    .filter((row) => row.narrative || row.attachments.length > 0)
    .sort((a, b) => a.sortAt.localeCompare(b.sortAt));
}

export const findEditableEvidenceRow = (rows: EvidenceDetailRow[]) =>
  rows.find((row) => row.canEdit) ?? null;

type RawUploadedArtifact = {
  id: string;
  scorecardId: string;
  fileName: string;
  fileUrl: string;
  mimeType: string | null;
  confidence?: number;
  createdAt: string;
};

const ACCEPTED_FILE_TYPES =
  ".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf,image/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation";

const isPreviewable = (mimeType: string | null) =>
  !!mimeType && (mimeType.startsWith("image/") || mimeType === "application/pdf");

const isOfficeDoc = (mimeType: string | null) =>
  !!mimeType &&
  (mimeType.includes("word") ||
    mimeType.includes("excel") ||
    mimeType.includes("spreadsheet") ||
    mimeType.includes("powerpoint") ||
    mimeType.includes("presentation") ||
    mimeType === "application/msword" ||
    mimeType === "application/vnd.ms-excel" ||
    mimeType === "application/vnd.ms-powerpoint");

export function EvidencePreview({ artifact }: { artifact: EvidenceArtifact }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const load = async () => {
      if (!isPreviewable(artifact.mimeType)) return;
      try {
        const path = artifact.fileUrl.startsWith("http")
          ? artifact.fileUrl.replace(apiUrl(""), "")
          : artifact.fileUrl;
        const blob = await apiBlob(path);
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Preview unavailable");
        }
      }
    };
    void load();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [artifact.fileUrl, artifact.mimeType]);

  if (isPreviewable(artifact.mimeType)) {
    if (loadError) {
      return <p className="mt-2 text-xs text-rose-600">{loadError}</p>;
    }
    if (!blobUrl) {
      return <p className="mt-2 text-xs text-slate-500">Loading preview…</p>;
    }
    if (artifact.mimeType === "application/pdf") {
      return (
        <iframe
          src={blobUrl}
          title={`Preview ${artifact.fileName}`}
          className="mt-2 h-48 w-full rounded-lg bg-slate-50"
        />
      );
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element -- blob URL preview from authenticated download
      <img
        src={blobUrl}
        alt={artifact.fileName}
        className="mt-2 max-h-48 w-full rounded-lg object-contain bg-slate-50"
      />
    );
  }

  if (isOfficeDoc(artifact.mimeType)) {
    return (
      <p className="mt-2 text-xs text-slate-500">
        Office document — use Download to open in Word, Excel, or PowerPoint.
      </p>
    );
  }

  return null;
}

function EvidenceRowContent({
  row,
  rowNumber,
  previewArtifactId,
  editable,
  onTogglePreview,
  onDownload,
  onDelete,
  onEdit
}: {
  row: EvidenceDetailRow;
  rowNumber: number;
  previewArtifactId: string | null;
  editable: boolean;
  onTogglePreview: (id: string) => void;
  onDownload: (artifact: EvidenceArtifact) => void;
  onDelete: (id: string) => void;
  onEdit: (row: EvidenceDetailRow) => void;
}) {
  const previewArtifact =
    previewArtifactId != null
      ? row.attachments.find((item) => item.id === previewArtifactId) ?? null
      : null;

  return (
    <Fragment>
      <tr className="group hover:bg-slate-50/80">
        <td className="px-3 py-2.5 text-xs tabular-nums text-slate-400">{rowNumber}</td>
        <td className="px-3 py-2.5 text-sm text-slate-800">
          {row.owner.name}
          {row.canEdit ? <span className="ml-1 text-[10px] text-emerald-600">(you)</span> : null}
        </td>
        <td className="px-3 py-2.5 text-sm text-slate-600">{rowTypeLabel(row)}</td>
        <td className="px-3 py-2.5 text-sm whitespace-pre-wrap text-slate-800">
          {row.narrative?.summary || "—"}
        </td>
        <td className="px-3 py-2.5 text-sm whitespace-pre-wrap text-slate-700">
          {row.narrative?.correctiveAction || "—"}
        </td>
        <td className="px-3 py-2.5 text-sm whitespace-pre-wrap text-slate-700">
          {row.narrative?.timeline || "—"}
        </td>
        <td className="px-3 py-2.5 text-sm whitespace-nowrap text-slate-600">
          {row.narrative
            ? fmtDate(row.narrative.updatedAt)
            : row.attachments[0]
              ? fmtDate(row.attachments[0].createdAt)
              : "—"}
        </td>
        <td className="px-3 py-2.5 text-sm">
          {row.attachments.length > 0 ? (
            <ul className="space-y-1">
              {row.attachments.map((artifact) => (
                <li key={artifact.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <button
                    type="button"
                    onClick={() => onTogglePreview(artifact.id)}
                    className="text-left text-xs font-medium text-indigo-700 hover:underline"
                  >
                    {artifact.fileName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownload(artifact)}
                    className="text-[11px] text-slate-500 hover:text-indigo-700 hover:underline"
                  >
                    Download
                  </button>
                  {artifact.canEdit && editable ? (
                    <button
                      type="button"
                      onClick={() => onDelete(artifact.id)}
                      className="text-[11px] text-rose-600 hover:underline"
                    >
                      Delete
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-sm">
          {row.canEdit && editable ? (
            <button
              type="button"
              onClick={() => onEdit(row)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
      </tr>
      {previewArtifact ? (
        <tr>
          <td colSpan={9} className="border-t border-slate-100 bg-slate-50/50 px-3 py-3">
            <p className="mb-1 text-xs font-medium text-slate-600">{previewArtifact.fileName}</p>
            <EvidencePreview artifact={previewArtifact} />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

export function EvidenceModal(props: EvidenceModalProps) {
  const {
    open,
    onClose,
    onChanged,
    fiscalYearId,
    kpiTitle,
    canEdit,
    departmentKpiId,
    corporateKpiId,
    initiativeId,
    viewingEmployeeName
  } = props;

  const [bundle, setBundle] = useState<KpiLineEvidence | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [previewArtifactId, setPreviewArtifactId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [page, setPage] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jumpedToNewestRef = useRef(false);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const formSectionRef = useRef<HTMLElement | null>(null);
  const [narr, setNarr] = useState({ summary: "", correctiveAction: "", timeline: "" });
  const [editingScorecardId, setEditingScorecardId] = useState<string | null>(null);

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const evidencePath = useMemo(() => {
    const params = new URLSearchParams({ fiscalYearId });
    if (departmentKpiId) {
      return `/api/kpi-lines/${departmentKpiId}/evidence?${params.toString()}`;
    }
    if (!corporateKpiId) return "";
    if (initiativeId) params.set("initiativeId", initiativeId);
    return `/api/corporate-kpis/${corporateKpiId}/evidence?${params.toString()}`;
  }, [corporateKpiId, departmentKpiId, fiscalYearId, initiativeId]);

  const loadEvidence = useCallback(async (options?: { silent?: boolean }) => {
    if (!evidencePath) return;
    if (!options?.silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await apiJson<KpiLineEvidence>(evidencePath);
      const artifacts = Array.isArray(data.artifacts) ? data.artifacts : [];
      const narratives = Array.isArray(data.narratives) ? data.narratives : [];
      setBundle({ ...data, artifacts, narratives });
      setNarr({ summary: "", correctiveAction: "", timeline: "" });
      setEditingScorecardId(null);
    } catch (e) {
      setError((e as Error).message);
      if (!options?.silent) setBundle(null);
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, [evidencePath]);

  useEffect(() => {
    if (!open) return;
    void Promise.resolve().then(() => {
      setPreviewArtifactId(null);
      setSelectedFile(null);
      setMessage(null);
      setPage(0);
      setEditingScorecardId(null);
      jumpedToNewestRef.current = false;
      void loadEvidence();
    });
  }, [open, loadEvidence]);

  const evidenceSheetRows = useMemo(
    () => (bundle ? buildEvidenceDetailRows(bundle.artifacts ?? [], bundle.narratives ?? []) : []),
    [bundle]
  );
  const editableEvidenceRow = useMemo(
    () => findEditableEvidenceRow(evidenceSheetRows),
    [evidenceSheetRows]
  );

  const totalPages = Math.max(1, Math.ceil(evidenceSheetRows.length / ROWS_PER_PAGE));

  useEffect(() => {
    if (!open || loading || jumpedToNewestRef.current) return;
    if (evidenceSheetRows.length > 0) {
      setPage(Math.max(0, totalPages - 1));
      jumpedToNewestRef.current = true;
    }
  }, [open, loading, evidenceSheetRows.length, totalPages]);

  const pagedRows = useMemo(() => {
    const start = page * ROWS_PER_PAGE;
    return evidenceSheetRows.slice(start, start + ROWS_PER_PAGE);
  }, [evidenceSheetRows, page]);

  const locked = bundle?.locked === true;
  const uploadDepartmentKpiId =
    departmentKpiId || (bundle?.departmentKpiId ? bundle.departmentKpiId : null);
  const hasUploadTarget = !!uploadDepartmentKpiId || !!bundle?.scorecardId;
  const canModify = canEdit && !locked;
  const editable = canModify && hasUploadTarget;
  const editingExisting = editingScorecardId != null;
  const addDisabledByExistingContribution = editable && !!editableEvidenceRow && !editingExisting;

  const goToLastPage = useCallback((rowCount?: number) => {
    const count = rowCount ?? evidenceSheetRows.length;
    setPage(Math.max(0, Math.ceil(Math.max(count, 1) / ROWS_PER_PAGE) - 1));
  }, [evidenceSheetRows.length]);

  const focusNewestRows = useCallback(
    (rowCount?: number) => {
      goToLastPage(rowCount);
      requestAnimationFrame(() => {
        tableScrollRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    },
    [goToLastPage]
  );

  const notifyChanged = useCallback(() => {
    onChanged?.();
  }, [onChanged]);

  const startEditingContribution = useCallback((row: EvidenceDetailRow) => {
    setEditingScorecardId(row.scorecardId || null);
    setNarr({
      summary: row.narrative?.summary ?? "",
      correctiveAction: row.narrative?.correctiveAction ?? "",
      timeline: row.narrative?.timeline ?? ""
    });
    clearSelectedFile();
    requestAnimationFrame(() => {
      formSectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, [clearSelectedFile]);

  const cancelEditingContribution = useCallback(() => {
    setEditingScorecardId(null);
    setNarr({ summary: "", correctiveAction: "", timeline: "" });
    clearSelectedFile();
  }, [clearSelectedFile]);

  const uploadArtifact = useCallback(
    async (file: File): Promise<RawUploadedArtifact | null> => {
      if (file.size > MAX_FILE_BYTES) {
        throw new Error("File exceeds the 4 MB limit.");
      }
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? "");
          const comma = result.indexOf(",");
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error("Could not read file"));
        reader.readAsDataURL(file);
      });
      const body = JSON.stringify({
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        dataBase64
      });
      if (uploadDepartmentKpiId) {
        const params = new URLSearchParams({ fiscalYearId });
        return apiJson<RawUploadedArtifact>(
          `/api/kpi-lines/${uploadDepartmentKpiId}/evidence/upload?${params.toString()}`,
          { method: "POST", body }
        );
      }
      if (bundle?.scorecardId) {
        return apiJson<RawUploadedArtifact>(`/api/scorecards/${bundle.scorecardId}/evidence/upload`, {
          method: "POST",
          body
        });
      }
      return null;
    },
    [bundle?.scorecardId, fiscalYearId, uploadDepartmentKpiId]
  );

  const saveContribution = async (e: FormEvent) => {
    e.preventDefault();
    if (!canModify || !hasUploadTarget) return;
    if (editableEvidenceRow && !editingExisting) {
      setError("You already have evidence for this initiative. Use Edit on your existing row.");
      return;
    }
    if (!narr.summary.trim()) {
      setError("Summary is required.");
      return;
    }
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      if (uploadDepartmentKpiId) {
        const params = new URLSearchParams({ fiscalYearId });
        await apiJson(`/api/kpi-lines/${uploadDepartmentKpiId}/narrative?${params.toString()}`, {
          method: "POST",
          body: JSON.stringify({
            summary: narr.summary.trim(),
            correctiveAction: narr.correctiveAction.trim(),
            timeline: narr.timeline.trim()
          })
        });
      } else if (bundle?.scorecardId) {
        await apiJson(`/api/scorecards/${bundle.scorecardId}/narrative`, {
          method: "POST",
          body: JSON.stringify({
            summary: narr.summary.trim(),
            correctiveAction: narr.correctiveAction.trim(),
            timeline: narr.timeline.trim()
          })
        });
      }

      if (selectedFile) {
        await uploadArtifact(selectedFile);
      }

      clearSelectedFile();
      setNarr({ summary: "", correctiveAction: "", timeline: "" });
      setEditingScorecardId(null);
      setMessage(
        editingExisting
          ? selectedFile
            ? "Contribution updated with narrative and attachment."
            : "Contribution updated."
          : selectedFile
            ? "Contribution saved with narrative and attachment."
            : "Contribution saved."
      );
      await loadEvidence({ silent: true });
      if (bundle) {
        focusNewestRows();
      }
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save contribution");
    } finally {
      setSaving(false);
    }
  };

  const deleteEvidence = async (artifactId: string) => {
    setMessage(null);
    try {
      await apiJson(`/api/evidence/${artifactId}`, { method: "DELETE" });
      setMessage("Attachment removed.");
      if (previewArtifactId === artifactId) setPreviewArtifactId(null);
      setBundle((prev) =>
        prev
          ? { ...prev, artifacts: prev.artifacts.filter((artifact) => artifact.id !== artifactId) }
          : prev
      );
      await loadEvidence({ silent: true });
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete evidence");
    }
  };

  const downloadArtifact = async (artifact: EvidenceArtifact) => {
    try {
      const path = artifact.fileUrl.startsWith("http")
        ? artifact.fileUrl.replace(apiUrl(""), "")
        : artifact.fileUrl;
      const blob = await apiBlob(path);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = artifact.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    }
  };

  if (!open) return null;

  const artifactCount = bundle?.artifacts?.length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Evidence for ${kpiTitle}`}
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Evidence</h2>
            <p className="mt-0.5 text-sm text-slate-600">{kpiTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-slate-900">
                  Team evidence
                  {!loading ? (
                    <span className="ml-1.5 font-normal text-slate-500">
                      ({evidenceSheetRows.length} row{evidenceSheetRows.length === 1 ? "" : "s"}
                      {artifactCount > 0 ? ` · ${artifactCount} attachment${artifactCount === 1 ? "" : "s"}` : ""})
                    </span>
                  ) : null}
                </h3>
                <p className="text-xs text-slate-500">Contributions listed oldest first — newest at bottom.</p>
              </div>
              {evidenceSheetRows.length > ROWS_PER_PAGE ? (
                <div className="flex items-center gap-2 text-sm">
                  <button
                    type="button"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="rounded-lg px-2.5 py-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ← Prev
                  </button>
                  <span className="tabular-nums text-xs text-slate-500">
                    {page + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    className="rounded-lg px-2.5 py-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next →
                  </button>
                </div>
              ) : null}
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">Loading evidence…</p>
            ) : (
              <div ref={tableScrollRef} className="overflow-hidden rounded-xl ring-1 ring-slate-200/80">
                <div className="overflow-x-auto overflow-y-auto" style={{ maxHeight: `${ROWS_PER_PAGE * 3.25 + 2.75}rem` }}>
                  <table className="w-full min-w-[44rem] text-left">
                    <thead className="sticky top-0 z-[1]">
                      <tr className="border-b border-slate-200 bg-slate-50/95 text-xs font-medium uppercase tracking-wide text-slate-500 backdrop-blur-sm">
                        <th className="px-3 py-2.5 w-8">#</th>
                        <th className="px-3 py-2.5">{CONTRIBUTOR_LABEL}</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5 min-w-[10rem]">Summary / attachment</th>
                        <th className="px-3 py-2.5 min-w-[8rem]">Corrective action</th>
                        <th className="px-3 py-2.5 min-w-[6rem]">Timeline</th>
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5 min-w-[5rem]">Files</th>
                        <th className="px-3 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!evidenceSheetRows.length ? (
                        <tr>
                          <td colSpan={9} className="px-3 py-8 text-center text-sm text-slate-400">
                            No evidence yet. Add an attachment or narrative below.
                          </td>
                        </tr>
                      ) : (
                        pagedRows.map((row, index) => (
                          <EvidenceRowContent
                            key={row.scorecardId || `${row.owner.id}-${row.sortAt}`}
                            row={row}
                            rowNumber={page * ROWS_PER_PAGE + index + 1}
                            previewArtifactId={previewArtifactId}
                            editable={editable}
                            onTogglePreview={(id) =>
                              setPreviewArtifactId((current) => (current === id ? null : id))
                            }
                            onDownload={(artifact) => void downloadArtifact(artifact)}
                            onDelete={(id) => void deleteEvidence(id)}
                            onEdit={startEditingContribution}
                          />
                        ))
                      )}
                      {evidenceSheetRows.length > 0 && pagedRows.length < ROWS_PER_PAGE
                        ? Array.from({ length: ROWS_PER_PAGE - pagedRows.length }).map((_, i) => (
                            <tr key={`pad-${i}`} className="h-[3.25rem]" aria-hidden="true">
                              <td colSpan={9} />
                            </tr>
                          ))
                        : null}
                    </tbody>
                  </table>
                </div>
                {evidenceSheetRows.length > ROWS_PER_PAGE ? (
                  <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-3 py-2 text-xs text-slate-500">
                    <span>
                      Showing rows {page * ROWS_PER_PAGE + 1}–
                      {Math.min((page + 1) * ROWS_PER_PAGE, evidenceSheetRows.length)} of{" "}
                      {evidenceSheetRows.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage(totalPages - 1)}
                      disabled={page >= totalPages - 1}
                      className="font-medium text-indigo-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                    >
                      Jump to newest
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {canModify ? (
            <div className="border-t border-slate-100 pt-5">
              {!hasUploadTarget ? (
                <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  You are not assigned to this KPI line yet. Complete the Plan phase assignment on your
                  Individual card, then return here to add evidence.
                </p>
              ) : addDisabledByExistingContribution ? (
                <section ref={formSectionRef} className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">Contribution already added</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    You already have evidence for this initiative. Use Edit on your row to update the existing
                    narrative or add another attachment to that contribution.
                  </p>
                  {editableEvidenceRow ? (
                    <button
                      type="button"
                      onClick={() => startEditingContribution(editableEvidenceRow)}
                      className="mt-3 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Edit existing contribution
                    </button>
                  ) : null}
                </section>
              ) : (
                <section ref={formSectionRef} className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {editingExisting ? "Edit contribution" : "Add contribution"}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        {editingExisting
                          ? "Update your existing narrative and optionally attach another file to the same contribution."
                          : "Enter your narrative and optionally attach a file — both are saved together when you submit."}
                      </p>
                    </div>
                    {editingExisting ? (
                      <button
                        type="button"
                        onClick={cancelEditingContribution}
                        className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        Cancel edit
                      </button>
                    ) : null}
                  </div>
                  <form onSubmit={saveContribution} className="mt-4 space-y-4">
                    <label className="block text-sm">
                      <span className="font-medium text-slate-700">Summary</span>
                      <span className="ml-1 text-rose-600">*</span>
                      <textarea
                        required
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        rows={3}
                        placeholder="What was achieved or observed for this KPI line?"
                        value={narr.summary}
                        onChange={(e) => setNarr((n) => ({ ...n, summary: e.target.value }))}
                      />
                    </label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="font-medium text-slate-700">Corrective action</span>
                        <textarea
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          rows={2}
                          placeholder="Optional follow-up actions"
                          value={narr.correctiveAction}
                          onChange={(e) => setNarr((n) => ({ ...n, correctiveAction: e.target.value }))}
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-slate-700">Timeline</span>
                        <textarea
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          rows={2}
                          placeholder="Optional dates or milestones"
                          value={narr.timeline}
                          onChange={(e) => setNarr((n) => ({ ...n, timeline: e.target.value }))}
                        />
                      </label>
                    </div>
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
                      <p className="text-sm font-medium text-slate-800">Attachment</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Optional — PDF, images, Word, Excel, or PowerPoint (max 4 MB). Saved with your
                        narrative above.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={ACCEPTED_FILE_TYPES}
                          disabled={!hasUploadTarget || saving}
                          onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                          className="sr-only"
                          aria-label="Choose evidence file"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={!hasUploadTarget || saving}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {selectedFile ? "Change file" : "Choose file"}
                        </button>
                        {selectedFile ? (
                          <span className="text-sm text-slate-600">
                            <span className="font-medium text-slate-800">{selectedFile.name}</span>
                            <span className="ml-1 text-slate-400">
                              ({(selectedFile.size / 1024).toFixed(1)} KB)
                            </span>
                            <button
                              type="button"
                              onClick={clearSelectedFile}
                              className="ml-2 text-slate-400 hover:text-rose-600"
                              aria-label="Remove selected file"
                            >
                              Remove
                            </button>
                          </span>
                        ) : (
                          <span className="text-sm text-slate-400">No file selected</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={!hasUploadTarget || saving}
                        className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {saving ? "Saving…" : editingExisting ? "Update contribution" : "Save contribution"}
                      </button>
                      <p className="text-xs text-slate-500">{EVIDENCE_CONTRIBUTION_HINT}</p>
                    </div>
                  </form>
                </section>
              )}
            </div>
          ) : (
            <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">
              {locked
                ? EVIDENCE_LOCKED_MESSAGE
                : evidenceViewOnlyMessage(viewingEmployeeName)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
