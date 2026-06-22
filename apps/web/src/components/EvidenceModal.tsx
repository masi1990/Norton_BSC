"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ModalOverlay } from "@/components/ModalOverlay";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";
import { isOptimisticLockError } from "@/lib/optimistic-lock";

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
    updatedAt?: string;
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

function buildEvidenceDetailRows(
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

function hasAnyNarrativeDraft(narr: { summary: string; correctiveAction: string; timeline: string }) {
  return !!(narr.summary.trim() || narr.correctiveAction.trim() || narr.timeline.trim());
}

/** API requires min lengths; pad optional fields when saving together with an upload. */
function normalizeNarrativeForApi(
  narr: { summary: string; correctiveAction: string; timeline: string }
): NarrativeDraft | null {
  const summary = narr.summary.trim();
  if (summary.length < 3) return null;
  return {
    summary,
    correctiveAction: narr.correctiveAction.trim() || "—",
    timeline: narr.timeline.trim() || "—"
  };
}

type NarrativeDraft = { summary: string; correctiveAction: string; timeline: string };

async function readFileAsBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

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
  onDelete
}: {
  row: EvidenceDetailRow;
  rowNumber: number;
  previewArtifactId: string | null;
  editable: boolean;
  onTogglePreview: (id: string) => void;
  onDownload: (artifact: EvidenceArtifact) => void;
  onDelete: (id: string) => void;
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
      </tr>
      {previewArtifact ? (
        <tr>
          <td colSpan={8} className="border-t border-slate-100 bg-slate-50/50 px-3 py-3">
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
    initiativeId
  } = props;

  const [bundle, setBundle] = useState<KpiLineEvidence | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [previewArtifactId, setPreviewArtifactId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [page, setPage] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const narrRef = useRef<NarrativeDraft>({ summary: "", correctiveAction: "", timeline: "" });
  const narrativeUpdatedAtRef = useRef<string | null>(null);
  const narrativeDirtyRef = useRef(false);
  const openInitializedRef = useRef(false);
  const jumpedToNewestRef = useRef(false);
  const tableBodyScrollRef = useRef<HTMLDivElement | null>(null);
  const [narr, setNarr] = useState<NarrativeDraft>({ summary: "", correctiveAction: "", timeline: "" });

  const updateNarr = useCallback((patch: Partial<NarrativeDraft>) => {
    narrativeDirtyRef.current = true;
    setNarr((prev) => {
      const next = { ...prev, ...patch };
      narrRef.current = next;
      return next;
    });
  }, []);

  const syncNarrativeFields = useCallback((draft: NarrativeDraft) => {
    narrRef.current = draft;
    setNarr(draft);
  }, []);

  const resolveSelectedFile = useCallback((): File | null => {
    return fileInputRef.current?.files?.[0] ?? null;
  }, []);

  const clearSelectedFile = useCallback(() => {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const clearNarrativeDraft = useCallback(() => {
    const empty = { summary: "", correctiveAction: "", timeline: "" };
    narrativeDirtyRef.current = false;
    narrRef.current = empty;
    setNarr(empty);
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

  const loadEvidence = useCallback(async (options?: { silent?: boolean; syncNarrativeForm?: boolean }) => {
    if (!evidencePath) return null;
    const syncNarrativeForm = options?.syncNarrativeForm ?? !options?.silent;
    if (!options?.silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await apiJson<KpiLineEvidence>(evidencePath);
      const artifacts = Array.isArray(data.artifacts) ? data.artifacts : [];
      const narratives = Array.isArray(data.narratives) ? data.narratives : [];
      const next = { ...data, artifacts, narratives };
      setBundle(next);
      narrativeUpdatedAtRef.current = data.narrative?.updatedAt ?? null;
      if (syncNarrativeForm && !narrativeDirtyRef.current) {
        const synced = {
          summary: data.narrative?.summary ?? "",
          correctiveAction: data.narrative?.correctiveAction ?? "",
          timeline: data.narrative?.timeline ?? ""
        };
        syncNarrativeFields(synced);
      }
      return next;
    } catch (e) {
      setError((e as Error).message);
      if (!options?.silent) setBundle(null);
      return null;
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, [evidencePath, syncNarrativeFields]);

  useEffect(() => {
    if (!open) {
      openInitializedRef.current = false;
      return;
    }
    if (openInitializedRef.current) return;
    openInitializedRef.current = true;
    setPreviewArtifactId(null);
    clearSelectedFile();
    setSelectedFile(null);
    clearNarrativeDraft();
    setMessage(null);
    setPage(0);
    jumpedToNewestRef.current = false;
    void loadEvidence();
  }, [open, loadEvidence, clearSelectedFile, clearNarrativeDraft]);

  const evidenceSheetRows = useMemo(
    () => (bundle ? buildEvidenceDetailRows(bundle.artifacts ?? [], bundle.narratives ?? []) : []),
    [bundle]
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

  const goToLastPage = useCallback((rowCount?: number) => {
    const count = rowCount ?? evidenceSheetRows.length;
    setPage(Math.max(0, Math.ceil(Math.max(count, 1) / ROWS_PER_PAGE) - 1));
  }, [evidenceSheetRows.length]);

  const focusNewestRows = useCallback(
    (rowCount?: number) => {
      goToLastPage(rowCount);
      requestAnimationFrame(() => {
        const scrollEl = tableBodyScrollRef.current;
        if (scrollEl) {
          scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: "smooth" });
        }
      });
    },
    [goToLastPage]
  );

  const notifyChanged = useCallback(() => {
    onChanged?.();
  }, [onChanged]);

  const persistNarrative = async (
    payload: NarrativeDraft,
    target: { uploadDepartmentKpiId: string | null; scorecardId: string | null }
  ) => {
    const body: NarrativeDraft & { expectedUpdatedAt?: string } = { ...payload };
    if (narrativeUpdatedAtRef.current) {
      body.expectedUpdatedAt = narrativeUpdatedAtRef.current;
    }
    if (target.uploadDepartmentKpiId) {
      const params = new URLSearchParams({ fiscalYearId });
      await apiJson(
        `/api/kpi-lines/${target.uploadDepartmentKpiId}/narrative?${params.toString()}`,
        {
          method: "POST",
          body: JSON.stringify(body)
        }
      );
      return;
    }
    if (target.scorecardId) {
      await apiJson(`/api/scorecards/${target.scorecardId}/narrative`, {
        method: "POST",
        body: JSON.stringify(body)
      });
      return;
    }
    throw new Error("No upload target available");
  };

  const persistUpload = async (
    file: File,
    target: { uploadDepartmentKpiId: string | null; scorecardId: string | null }
  ): Promise<RawUploadedArtifact> => {
    const dataBase64 = await readFileAsBase64(file);
    const body = JSON.stringify({
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      dataBase64
    });
    if (target.uploadDepartmentKpiId) {
      const params = new URLSearchParams({ fiscalYearId });
      return apiJson<RawUploadedArtifact>(
        `/api/kpi-lines/${target.uploadDepartmentKpiId}/evidence/upload?${params.toString()}`,
        { method: "POST", body }
      );
    }
    if (target.scorecardId) {
      return apiJson<RawUploadedArtifact>(`/api/scorecards/${target.scorecardId}/evidence/upload`, {
        method: "POST",
        body
      });
    }
    throw new Error("No upload target available");
  };

  const submitEvidence = async (mode: "upload" | "narrative") => {
    if (!canModify || !hasUploadTarget) return;

    const rawDraft = narrRef.current;
    const normalizedDraft = normalizeNarrativeForApi(rawDraft);
    const file = resolveSelectedFile() ?? selectedFile;
    const target = {
      uploadDepartmentKpiId,
      scorecardId: bundle?.scorecardId ?? null
    };
    const hasDraft = hasAnyNarrativeDraft(rawDraft);
    const willUpload = !!file;
    const willSaveNarrative =
      normalizedDraft !== null && (mode === "narrative" || (willUpload && hasDraft));

    if (mode === "upload" && !willUpload) {
      setError("Choose a file first, then click Upload.");
      return;
    }
    if (mode === "narrative" && !normalizedDraft) {
      setError("Summary must be at least 3 characters. Corrective action and timeline are optional.");
      return;
    }
    if (hasDraft && willUpload && !normalizedDraft) {
      setError("Summary must be at least 3 characters when adding narrative with an upload.");
      return;
    }
    if (willUpload && file.size > MAX_FILE_BYTES) {
      setError("File exceeds the 4 MB limit.");
      return;
    }

    setUploading(true);
    setMessage(null);
    setError(null);
    try {
      if (willSaveNarrative && normalizedDraft) {
        await persistNarrative(normalizedDraft, target);
      }
      if (willUpload) {
        await persistUpload(file, target);
        clearSelectedFile();
        setSelectedFile(null);
      }

      const parts: string[] = [];
      if (willSaveNarrative) parts.push("Narrative saved");
      if (willUpload) parts.push("Attachment uploaded");
      setMessage(parts.join(" · "));

      const refreshed = await loadEvidence({ silent: true, syncNarrativeForm: false });
      if (willSaveNarrative && refreshed?.narrative) {
        narrativeDirtyRef.current = false;
        narrativeUpdatedAtRef.current = refreshed.narrative.updatedAt ?? null;
        syncNarrativeFields({
          summary: refreshed.narrative.summary,
          correctiveAction: refreshed.narrative.correctiveAction,
          timeline: refreshed.narrative.timeline
        });
      } else if (willSaveNarrative && normalizedDraft) {
        narrativeDirtyRef.current = false;
        syncNarrativeFields(normalizedDraft);
      }
      if (refreshed) {
        focusNewestRows(
          buildEvidenceDetailRows(refreshed.artifacts ?? [], refreshed.narratives ?? []).length
        );
      }
      notifyChanged();
    } catch (err) {
      if (isOptimisticLockError(err)) {
        await loadEvidence({ silent: true, syncNarrativeForm: true });
      }
      setError(err instanceof Error ? err.message : "Failed to save evidence");
    } finally {
      setUploading(false);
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
    <ModalOverlay open={open} onClose={onClose} ariaLabel={`Evidence for ${kpiTitle}`}>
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
                <p className="text-xs text-slate-500">Oldest entries at top — newest at bottom.</p>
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
              <div className="overflow-hidden rounded-xl ring-1 ring-slate-200/80">
                <div
                  ref={tableBodyScrollRef}
                  className="overflow-x-auto overflow-y-auto"
                  style={{ maxHeight: `${ROWS_PER_PAGE * 3.25 + 2.75}rem` }}
                >
                  <table className="w-full min-w-[44rem] text-left">
                    <thead className="sticky top-0 z-[1]">
                      <tr className="border-b border-slate-200 bg-slate-50/95 text-xs font-medium uppercase tracking-wide text-slate-500 backdrop-blur-sm">
                        <th className="px-3 py-2.5 w-8">#</th>
                        <th className="px-3 py-2.5">Owner</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5 min-w-[10rem]">Summary / attachment</th>
                        <th className="px-3 py-2.5 min-w-[8rem]">Corrective action</th>
                        <th className="px-3 py-2.5 min-w-[6rem]">Timeline</th>
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5 min-w-[5rem]">Files</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!evidenceSheetRows.length ? (
                        <tr>
                          <td colSpan={8} className="px-3 py-8 text-center text-sm text-slate-400">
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
                          />
                        ))
                      )}
                      {evidenceSheetRows.length > 0 && pagedRows.length < ROWS_PER_PAGE
                        ? Array.from({ length: ROWS_PER_PAGE - pagedRows.length }).map((_, i) => (
                            <tr key={`pad-${i}`} className="h-[3.25rem]" aria-hidden="true">
                              <td colSpan={8} />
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
            <div className="space-y-5 border-t border-slate-100 pt-5">
              {!hasUploadTarget ? (
                <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  You are not assigned to this KPI line yet. Complete the Plan phase assignment on your
                  Individual card, then return here to upload evidence.
                </p>
              ) : null}

              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                }}
              >
              <section>
                <h3 className="text-sm font-medium text-slate-900">Add narrative</h3>
                <div className="mt-2 space-y-3">
                  <label className="block text-sm">
                    <span className="text-slate-600">Summary</span>
                    <textarea
                      name="evidence-summary"
                      minLength={3}
                      className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                      rows={2}
                      value={narr.summary}
                      onChange={(e) => updateNarr({ summary: e.target.value })}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="text-slate-600">Corrective action</span>
                      <textarea
                        name="evidence-corrective"
                        className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                        rows={2}
                        value={narr.correctiveAction}
                        onChange={(e) => updateNarr({ correctiveAction: e.target.value })}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="text-slate-600">Timeline</span>
                      <textarea
                        name="evidence-timeline"
                        className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                        rows={2}
                        value={narr.timeline}
                        onChange={(e) => updateNarr({ timeline: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-sm font-medium text-slate-900">Add attachment</h3>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_FILE_TYPES}
                    disabled={!hasUploadTarget || uploading}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    aria-label="Choose evidence file"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!hasUploadTarget || uploading}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {selectedFile ? "Change file" : "Choose file"}
                  </button>
                  {selectedFile ? (
                    <span className="text-sm text-slate-600">
                      <span className="font-medium text-slate-800">{selectedFile.name}</span>
                      <span className="ml-1 text-slate-400">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                      <button
                        type="button"
                        onClick={() => {
                          clearSelectedFile();
                          setSelectedFile(null);
                        }}
                        className="ml-2 text-slate-400 hover:text-rose-600"
                        aria-label="Remove selected file"
                      >
                        ✕
                      </button>
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  PDF, images, Word, Excel, or PowerPoint — max 4 MB. Fill in narrative above first — both
                  are saved when you click Upload or Save narrative.
                </p>
              </section>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!hasUploadTarget || uploading || !selectedFile}
                  onClick={() => void submitEvidence("upload")}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading ? "Saving…" : "Upload attachment"}
                </button>
                <button
                  type="button"
                  disabled={!hasUploadTarget || uploading}
                  onClick={() => void submitEvidence("narrative")}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading ? "Saving…" : "Save narrative"}
                </button>
              </div>
              </form>
            </div>
          ) : (
            <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">
              {locked
                ? "This scorecard is locked — evidence cannot be changed."
                : "View-only — you can see team evidence but cannot add or edit on this line."}
            </p>
          )}
        </div>
      </div>
    </ModalOverlay>
  );
}
