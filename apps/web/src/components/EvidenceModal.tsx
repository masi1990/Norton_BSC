"use client";

import { FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";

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

function resolveEvidenceOwner(bundle: KpiLineEvidence, scorecardId: string) {
  return (
    bundle.narratives?.find((entry) => entry.scorecardId === scorecardId)?.owner ??
    bundle.artifacts.find((artifact) => artifact.scorecardId === scorecardId)?.owner ?? {
      id: "",
      name: "You"
    }
  );
}

function normalizeUploadedArtifact(bundle: KpiLineEvidence, raw: RawUploadedArtifact): EvidenceArtifact {
  return {
    id: raw.id,
    scorecardId: raw.scorecardId,
    fileName: raw.fileName,
    fileUrl: raw.fileUrl,
    mimeType: raw.mimeType,
    confidence: raw.confidence ?? 0.85,
    createdAt: raw.createdAt,
    owner: resolveEvidenceOwner(bundle, raw.scorecardId),
    canEdit: true
  };
}

function resolveActingOwner(bundle: KpiLineEvidence): { id: string; name: string } {
  const scorecardId = bundle.scorecardId;
  if (scorecardId) {
    const fromNarrative = bundle.narratives?.find((entry) => entry.scorecardId === scorecardId)?.owner;
    const fromArtifact = bundle.artifacts.find((artifact) => artifact.scorecardId === scorecardId)?.owner;
    if (fromNarrative) return fromNarrative;
    if (fromArtifact) return fromArtifact;
  }
  return bundle.narratives?.[0]?.owner ?? bundle.artifacts[0]?.owner ?? { id: scorecardId ?? "acting", name: "You" };
}

function applyNarrativeToBundle(
  bundle: KpiLineEvidence,
  narrative: { summary: string; correctiveAction: string; timeline: string }
): KpiLineEvidence {
  if (!bundle.scorecardId) return bundle;
  const owner = resolveActingOwner(bundle);
  const updatedAt = new Date().toISOString();
  const entry: NarrativeEntry = {
    scorecardId: bundle.scorecardId,
    summary: narrative.summary,
    correctiveAction: narrative.correctiveAction,
    timeline: narrative.timeline,
    updatedAt,
    owner,
    canEdit: true
  };
  const narratives = [...(bundle.narratives ?? [])];
  const index = narratives.findIndex((row) => row.scorecardId === bundle.scorecardId);
  if (index >= 0) narratives[index] = entry;
  else narratives.push(entry);
  return {
    ...bundle,
    narrative: {
      summary: narrative.summary,
      correctiveAction: narrative.correctiveAction,
      timeline: narrative.timeline
    },
    narratives
  };
}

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
  const jumpedToNewestRef = useRef(false);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const [narr, setNarr] = useState({ summary: "", correctiveAction: "", timeline: "" });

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
      setNarr({
        summary: data.narrative?.summary ?? "",
        correctiveAction: data.narrative?.correctiveAction ?? "",
        timeline: data.narrative?.timeline ?? ""
      });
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
      jumpedToNewestRef.current = false;
      void loadEvidence();
    });
  }, [open, loadEvidence]);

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
        tableScrollRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    },
    [goToLastPage]
  );

  const notifyChanged = useCallback(() => {
    onChanged?.();
  }, [onChanged]);

  const saveNarrative = async (e: FormEvent) => {
    e.preventDefault();
    if (!canModify || !hasUploadTarget) return;
    setMessage(null);
    try {
      if (uploadDepartmentKpiId) {
        const params = new URLSearchParams({ fiscalYearId });
        await apiJson(`/api/kpi-lines/${uploadDepartmentKpiId}/narrative?${params.toString()}`, {
          method: "POST",
          body: JSON.stringify(narr)
        });
      } else if (bundle?.scorecardId) {
        await apiJson(`/api/scorecards/${bundle.scorecardId}/narrative`, {
          method: "POST",
          body: JSON.stringify(narr)
        });
      }
      setMessage("Narrative saved.");
      if (bundle) {
        const next = applyNarrativeToBundle(bundle, narr);
        setBundle(next);
        focusNewestRows(
          buildEvidenceDetailRows(next.artifacts ?? [], next.narratives ?? []).length
        );
      }
      await loadEvidence({ silent: true });
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save narrative");
    }
  };

  const uploadEvidence = async (e: FormEvent) => {
    e.preventDefault();
    if (!canModify || !hasUploadTarget) return;
    if (!selectedFile) {
      setError("Choose a file first, then click Upload.");
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setError("File exceeds the 4 MB limit.");
      return;
    }
    setUploading(true);
    setMessage(null);
    setError(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? "");
          const comma = result.indexOf(",");
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error("Could not read file"));
        reader.readAsDataURL(selectedFile);
      });
      const body = JSON.stringify({
        fileName: selectedFile.name,
        mimeType: selectedFile.type || "application/octet-stream",
        dataBase64
      });
      let created: RawUploadedArtifact;
      if (uploadDepartmentKpiId) {
        const params = new URLSearchParams({ fiscalYearId });
        created = await apiJson<RawUploadedArtifact>(
          `/api/kpi-lines/${uploadDepartmentKpiId}/evidence/upload?${params.toString()}`,
          {
            method: "POST",
            body
          }
        );
      } else if (bundle?.scorecardId) {
        created = await apiJson<RawUploadedArtifact>(
          `/api/scorecards/${bundle.scorecardId}/evidence/upload`,
          {
            method: "POST",
            body
          }
        );
      } else {
        return;
      }
      clearSelectedFile();
      setMessage("Attachment uploaded.");
      if (bundle) {
        const artifact = normalizeUploadedArtifact(bundle, created);
        const nextArtifacts = bundle.artifacts.some((row) => row.id === artifact.id)
          ? bundle.artifacts
          : [...bundle.artifacts, artifact];
        const next = { ...bundle, artifacts: nextArtifacts };
        setBundle(next);
        focusNewestRows(
          buildEvidenceDetailRows(next.artifacts, next.narratives ?? []).length
        );
      }
      await loadEvidence({ silent: true });
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload evidence");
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
              <div ref={tableScrollRef} className="overflow-hidden rounded-xl ring-1 ring-slate-200/80">
                <div className="overflow-x-auto overflow-y-auto" style={{ maxHeight: `${ROWS_PER_PAGE * 3.25 + 2.75}rem` }}>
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

              <section>
                <h3 className="text-sm font-medium text-slate-900">Add attachment</h3>
                <form onSubmit={uploadEvidence} className="mt-2 flex flex-wrap items-center gap-3">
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
                        onClick={clearSelectedFile}
                        className="ml-2 text-slate-400 hover:text-rose-600"
                        aria-label="Remove selected file"
                      >
                        ✕
                      </button>
                    </span>
                  ) : null}
                  <button
                    type="submit"
                    disabled={!hasUploadTarget || uploading || !selectedFile}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploading ? "Uploading…" : "Upload"}
                  </button>
                </form>
                <p className="mt-1.5 text-xs text-slate-400">PDF, images, Word, Excel, or PowerPoint — max 4 MB.</p>
              </section>

              <section>
                <h3 className="text-sm font-medium text-slate-900">Add narrative</h3>
                <form onSubmit={saveNarrative} className="mt-2 space-y-3">
                  <label className="block text-sm">
                    <span className="text-slate-600">Summary</span>
                    <textarea
                      required
                      className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                      rows={2}
                      value={narr.summary}
                      onChange={(e) => setNarr((n) => ({ ...n, summary: e.target.value }))}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="text-slate-600">Corrective action</span>
                      <textarea
                        className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                        rows={2}
                        value={narr.correctiveAction}
                        onChange={(e) => setNarr((n) => ({ ...n, correctiveAction: e.target.value }))}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="text-slate-600">Timeline</span>
                      <textarea
                        className="mt-1 w-full rounded-lg border-0 bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500"
                        rows={2}
                        value={narr.timeline}
                        onChange={(e) => setNarr((n) => ({ ...n, timeline: e.target.value }))}
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={!hasUploadTarget}
                    className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Save narrative
                  </button>
                </form>
              </section>
            </div>
          ) : (
            <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">
              {locked
                ? "This scorecard is locked — evidence cannot be changed. On shared-outcome or standards lines, contribution narratives still document your role while official months remain SSOT."
                : "View-only — you can see team evidence but cannot add or edit on this line."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
