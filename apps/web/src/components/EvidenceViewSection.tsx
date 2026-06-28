"use client";

import { useState } from "react";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";
import { EvidencePreview, type EvidenceArtifact, type NarrativeEntry } from "@/components/EvidenceModal";
import { attachmentsForScorecard, NarrativeEntryView } from "@/components/EvidenceNarrativeEntry";

type EvidenceBundle = {
  kpiTitle: string;
  artifacts: EvidenceArtifact[];
  narratives?: NarrativeEntry[];
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Read-only team evidence for a scorecard line — visible to all signed-in roles; only owners edit on staff. */
export function EvidenceViewSection({ scorecardId }: { scorecardId: string }) {
  const [open, setOpen] = useState(false);
  const [bundle, setBundle] = useState<EvidenceBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewArtifactId, setPreviewArtifactId] = useState<string | null>(null);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || bundle || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<EvidenceBundle>(`/api/scorecards/${scorecardId}/evidence`);
      setBundle(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load evidence");
    } finally {
      setLoading(false);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed");
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => void toggle()}
        className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-slate-700"
        aria-expanded={open}
      >
        <Chevron open={open} />
        Evidence
        {bundle ? (
          <span className="text-xs font-normal text-slate-500">
            ({bundle.artifacts.length} attachment{bundle.artifacts.length === 1 ? "" : "s"} ·{" "}
            {bundle.narratives?.length ?? 0} narrative{(bundle.narratives?.length ?? 0) === 1 ? "" : "s"})
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="mt-2 space-y-4">
          <p className="text-xs text-slate-500">
            All team contributions on this KPI line. Only each contributor can add or edit their own evidence on the
            staff workspace.
          </p>
          {loading ? <p className="text-xs text-slate-500">Loading evidence…</p> : null}
          {error ? <p className="text-xs text-rose-600">{error}</p> : null}

          {bundle ? (
            <>
              <section>
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Attachments ({bundle.artifacts.length})
                </h5>
                {bundle.artifacts.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No evidence uploaded yet on this KPI line.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {bundle.artifacts.map((artifact) => (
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
                              {" · "}
                              {new Date(artifact.createdAt).toLocaleDateString()}
                              {artifact.mimeType ? ` · ${artifact.mimeType}` : ""}
                              {Number.isFinite(artifact.confidence) && artifact.confidence > 0
                                ? ` · confidence ${(artifact.confidence * 100).toFixed(0)}%`
                                : ""}
                            </p>
                            {previewArtifactId === artifact.id ? (
                              <EvidencePreview artifact={artifact} />
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => void downloadArtifact(artifact)}
                            className="shrink-0 rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50"
                          >
                            Download
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Narratives ({bundle.narratives?.length ?? 0})
                </h5>
                {!bundle.narratives?.length ? (
                  <p className="mt-1 text-xs text-slate-500">No narratives saved yet on this KPI line.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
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
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
