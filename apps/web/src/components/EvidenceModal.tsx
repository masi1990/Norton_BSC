"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";
import {
  attachmentsForScorecard,
  NarrativeEntryView
} from "@/components/EvidenceNarrativeEntry";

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
  fiscalYearId: string;
  viewerUserId: string;
  kpiTitle: string;
  canEdit: boolean;
};

type EvidenceModalProps = EvidenceModalBaseProps &
  (
    | { departmentKpiId: string; corporateKpiId?: never; initiativeId?: never }
    | { departmentKpiId?: never; corporateKpiId: string; initiativeId?: string | null }
  );

const INITIAL_VISIBLE = 3;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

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
          className="mt-2 h-56 w-full rounded border border-slate-200 bg-slate-50"
        />
      );
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element -- blob URL preview from authenticated download
      <img
        src={blobUrl}
        alt={artifact.fileName}
        className="mt-2 max-h-56 w-full rounded border border-slate-200 object-contain bg-slate-50"
      />
    );
  }

  if (isOfficeDoc(artifact.mimeType)) {
    return (
      <p className="mt-2 text-xs text-slate-500">
        Office document attached — use Download to open in Word, Excel, or PowerPoint.
      </p>
    );
  }

  return null;
}

export function EvidenceModal(props: EvidenceModalProps) {
  const {
    open,
    onClose,
    fiscalYearId,
    viewerUserId,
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
  const [expanded, setExpanded] = useState(false);
  const [previewArtifactId, setPreviewArtifactId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [narr, setNarr] = useState({ summary: "", correctiveAction: "", timeline: "" });

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const evidencePath = useMemo(() => {
    if (departmentKpiId) {
      const params = new URLSearchParams({ fiscalYearId, userId: viewerUserId });
      return `/api/kpi-lines/${departmentKpiId}/evidence?${params.toString()}`;
    }
    if (!corporateKpiId) return "";
    const params = new URLSearchParams({ fiscalYearId, userId: viewerUserId });
    if (initiativeId) params.set("initiativeId", initiativeId);
    return `/api/corporate-kpis/${corporateKpiId}/evidence?${params.toString()}`;
  }, [corporateKpiId, departmentKpiId, fiscalYearId, initiativeId, viewerUserId]);

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<KpiLineEvidence>(evidencePath);
      setBundle(data);
      setNarr({
        summary: data.narrative?.summary ?? "",
        correctiveAction: data.narrative?.correctiveAction ?? "",
        timeline: data.narrative?.timeline ?? ""
      });
    } catch (e) {
      setError((e as Error).message);
      setBundle(null);
    } finally {
      setLoading(false);
    }
  }, [evidencePath]);

  useEffect(() => {
    if (!open) return;
    void Promise.resolve().then(() => {
      setExpanded(false);
      setPreviewArtifactId(null);
      setSelectedFile(null);
      setMessage(null);
      void loadEvidence();
    });
  }, [open, loadEvidence]);

  const visibleArtifacts = useMemo(() => {
    if (!bundle) return [];
    return expanded ? bundle.artifacts : bundle.artifacts.slice(0, INITIAL_VISIBLE);
  }, [bundle, expanded]);

  const hiddenCount = (bundle?.artifacts.length ?? 0) - INITIAL_VISIBLE;
  const locked = bundle?.locked === true;
  const uploadDepartmentKpiId =
    departmentKpiId || (bundle?.departmentKpiId ? bundle.departmentKpiId : null);
  const hasUploadTarget = !!uploadDepartmentKpiId || !!bundle?.scorecardId;
  const canModify = canEdit && !locked;
  const editable = canModify && hasUploadTarget;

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
      await loadEvidence();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save narrative");
    }
  };

  const uploadEvidence = async (e: FormEvent) => {
    e.preventDefault();
    if (!canModify || !hasUploadTarget) return;
    if (!selectedFile) {
      setError("Choose a file first, then click Upload evidence.");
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
      if (uploadDepartmentKpiId) {
        const params = new URLSearchParams({ fiscalYearId });
        await apiJson(`/api/kpi-lines/${uploadDepartmentKpiId}/evidence/upload?${params.toString()}`, {
          method: "POST",
          body
        });
      } else if (bundle?.scorecardId) {
        await apiJson(`/api/scorecards/${bundle.scorecardId}/evidence/upload`, {
          method: "POST",
          body
        });
      }
      clearSelectedFile();
      setMessage("Evidence uploaded.");
      await loadEvidence();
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
      setMessage("Evidence removed.");
      if (previewArtifactId === artifactId) setPreviewArtifactId(null);
      await loadEvidence();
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Evidence for ${kpiTitle}`}
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Evidence</h2>
            <p className="mt-0.5 text-sm text-slate-600">{kpiTitle}</p>
            <p className="mt-1 text-xs text-slate-500">
              Team evidence for this KPI line. PDF and images preview in-app; Word, Excel, and PowerPoint can be
              downloaded. Max 4 MB per file.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-600 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="space-y-6 px-5 py-4">
          {loading ? <p className="text-sm text-slate-600">Loading evidence…</p> : null}
          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

          <section>
            <h3 className="text-sm font-semibold text-slate-900">
              Team evidence ({bundle?.artifacts.length ?? 0})
            </h3>
            {!bundle?.artifacts.length ? (
              <p className="mt-2 text-sm text-slate-500">No evidence uploaded yet for this KPI line.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {visibleArtifacts.map((artifact) => (
                  <li key={artifact.id} className="px-3 py-2.5 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewArtifactId((current) =>
                              current === artifact.id ? null : artifact.id
                            )
                          }
                          className="font-medium text-indigo-700 underline"
                        >
                          {artifact.fileName}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {artifact.owner.name}
                          {artifact.canEdit ? " · Yours" : " · View only"}
                          {" · "}
                          {new Date(artifact.createdAt).toLocaleDateString()}
                          {artifact.mimeType ? ` · ${artifact.mimeType}` : ""}
                        </p>
                        {previewArtifactId === artifact.id ? (
                          <EvidencePreview artifact={artifact} />
                        ) : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => void downloadArtifact(artifact)}
                          className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50"
                        >
                          Download
                        </button>
                        {artifact.canEdit && editable ? (
                          <button
                            type="button"
                            onClick={() => void deleteEvidence(artifact.id)}
                            className="rounded border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {hiddenCount > 0 && !expanded ? (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="mt-2 text-sm font-medium text-indigo-700 hover:underline"
              >
                View more ({hiddenCount} more)
              </button>
            ) : null}
            {expanded && hiddenCount > 0 ? (
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="mt-2 text-sm font-medium text-slate-600 hover:underline"
              >
                Show less
              </button>
            ) : null}
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900">
              Team narratives ({bundle?.narratives?.length ?? 0})
            </h3>
            {!bundle?.narratives?.length ? (
              <p className="mt-2 text-sm text-slate-500">No narratives saved yet for this KPI line.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {bundle.narratives.map((entry) => (
                  <li key={entry.scorecardId} className="px-3 py-2.5">
                    <NarrativeEntryView
                      entry={{
                        ...entry,
                        attachments: attachmentsForScorecard(bundle.artifacts, entry.scorecardId)
                      }}
                      onDownloadAttachment={(attachment) => {
                        const artifact = bundle.artifacts.find((row) => row.id === attachment.id);
                        if (artifact) void downloadArtifact(artifact);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canModify ? (
            <>
              {!hasUploadTarget ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  You are not assigned to this KPI line yet. Complete the Plan phase assignment on your
                  Individual card, then return here to upload evidence.
                </p>
              ) : null}
              <section>
                <h3 className="text-sm font-semibold text-slate-900">Add attachment</h3>
                <form onSubmit={uploadEvidence} className="mt-2 space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_FILE_TYPES}
                    disabled={!hasUploadTarget || uploading}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    aria-label="Choose evidence file"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!hasUploadTarget || uploading}
                      className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <svg
                        className="h-4 w-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                      {selectedFile ? "Change file" : "Choose file…"}
                    </button>
                    {selectedFile ? (
                      <span className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">
                        <span className="max-w-[16rem] truncate font-medium">{selectedFile.name}</span>
                        <span className="shrink-0 text-slate-500">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                        <button
                          type="button"
                          onClick={clearSelectedFile}
                          className="shrink-0 font-semibold text-slate-500 hover:text-rose-600"
                          aria-label="Remove selected file"
                        >
                          ✕
                        </button>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">No file selected yet.</span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={!hasUploadTarget || uploading}
                    className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white enabled:hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    {uploading ? "Uploading…" : "Upload evidence"}
                  </button>
                  {!selectedFile ? (
                    <p className="text-xs text-slate-500">
                      Click <span className="font-medium text-indigo-700">Choose file…</span> first (PDF, image, Word,
                      Excel, or PowerPoint, max 4 MB), then upload.
                    </p>
                  ) : null}
                </form>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-slate-900">Your narrative</h3>
                <form onSubmit={saveNarrative} className="mt-2 space-y-2">
                  {(
                    [
                      { key: "summary" as const, label: "Summary", rows: 3 },
                      { key: "correctiveAction" as const, label: "Corrective action", rows: 2 },
                      { key: "timeline" as const, label: "Timeline", rows: 2 }
                    ] as const
                  ).map(({ key, label, rows }) => (
                    <label key={key} className="block text-sm">
                      <span className="text-slate-600">{label}</span>
                      <textarea
                        required={key === "summary"}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                        rows={rows}
                        value={narr[key]}
                        onChange={(e) => setNarr((n) => ({ ...n, [key]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <button
                    type="submit"
                    disabled={!hasUploadTarget}
                    className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white enabled:hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    Save narrative
                  </button>
                </form>
              </section>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              {locked
                ? "This scorecard is locked — evidence cannot be changed."
                : "View-only — you can see team evidence but cannot add or edit on this line."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
