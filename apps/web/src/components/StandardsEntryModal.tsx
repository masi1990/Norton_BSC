"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "@/lib/api";

type StandardsStage =
  | "Preliminary"
  | "Proposal"
  | "Preparatory"
  | "Committee"
  | "Enquiry"
  | "Ballot"
  | "Approval"
  | "PublishedStandard";

type StandardsProject = {
  id: string;
  projectRef: string;
  documentType: string;
  proceduralStage: StandardsStage;
  title: string | null;
  publishedAt: string | null;
  updatedAt: string;
};

type StandardsProgressResponse = {
  departmentKpiId: string;
  fiscalYearId: string;
  kpiTitle: string;
  targetOutput: number;
  standardsKpiKind: "SectorDeliverables" | "PipelineStatus";
  aggregationMode: string;
  technicalCommittee: { id: string; code: string; name: string } | null;
  canEdit: boolean;
  assigneeCount: number;
  lastUpdatedAt: string | null;
  lastUpdatedBy: { id: string; name: string } | null;
  projects: StandardsProject[];
};

type DraftProject = {
  key: string;
  projectRef: string;
  documentType: string;
  proceduralStage: StandardsStage;
  title: string;
  delete?: boolean;
};

const PIPELINE_STAGES: StandardsStage[] = [
  "Preliminary",
  "Proposal",
  "Preparatory",
  "Committee",
  "Enquiry",
  "Ballot",
  "Approval"
];

const DOCUMENT_TYPES = ["NWIP", "WD-ARS", "CD-ARS", "DARS", "FDARS", "ARS"];

const stageLabel: Record<StandardsStage, string> = {
  Preliminary: "0 — Preliminary",
  Proposal: "1 — Proposal",
  Preparatory: "2 — Preparatory",
  Committee: "3 — Committee",
  Enquiry: "4 — Enquiry",
  Ballot: "5 — Ballot",
  Approval: "6 — Approval",
  PublishedStandard: "7 — Published"
};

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
    title: project.title ?? ""
  };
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
  const saveInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StandardsProgressResponse | null>(null);
  const [drafts, setDrafts] = useState<DraftProject[]>([]);

  const allowedStages = useMemo(() => {
    if (meta?.standardsKpiKind === "SectorDeliverables") {
      return ["PublishedStandard"] as StandardsStage[];
    }
    return PIPELINE_STAGES;
  }, [meta?.standardsKpiKind]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<StandardsProgressResponse>(
        `/api/standards/tc-lines/${departmentKpiId}/progress?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setMeta(data);
      setDrafts(data.projects.map(toDraft));
    } catch (e) {
      setError((e as Error).message);
      setMeta(null);
      setDrafts([]);
    } finally {
      setLoading(false);
    }
  }, [departmentKpiId, fiscalYearId]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  const addRow = () => {
    const defaultStage = allowedStages[0] ?? "Preliminary";
    setDrafts((rows) => [
      ...rows,
      {
        key: `new-${Date.now()}`,
        projectRef: "",
        documentType: DOCUMENT_TYPES[0],
        proceduralStage: defaultStage,
        title: ""
      }
    ]);
  };

  const updateRow = (key: string, patch: Partial<DraftProject>) => {
    setDrafts((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const removeRow = (key: string) => {
    setDrafts((rows) =>
      rows.map((row) => (row.key === key ? { ...row, delete: !row.delete } : row))
    );
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!meta?.canEdit || saving || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const active = drafts.filter((row) => row.projectRef.trim());
      for (const row of active) {
        if (!row.projectRef.trim()) {
          throw new Error("Every project needs a reference code.");
        }
      }
      await apiJson(`/api/standards/tc-lines/${departmentKpiId}/progress`, {
        method: "PUT",
        body: JSON.stringify({
          fiscalYearId,
          projects: drafts.map((row) => ({
            projectRef: row.projectRef.trim(),
            documentType: row.documentType,
            proceduralStage: row.proceduralStage,
            title: row.title.trim() || null,
            delete: row.delete === true
          }))
        })
      });
      onSaved?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="standards-entry-title"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="standards-entry-title" className="text-lg font-semibold text-slate-900">
                Manage standards
              </h2>
              <p className="mt-1 text-sm text-slate-600">{kpiTitle || meta?.kpiTitle}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-violet-100 px-2 py-0.5 font-medium text-violet-900">
                  Shared outcome · SSOT
                </span>
                {meta?.technicalCommittee ? (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    {meta.technicalCommittee.code} — {meta.technicalCommittee.name}
                  </span>
                ) : null}
                {meta?.standardsKpiKind === "PipelineStatus" ? (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">Pipeline (stages 0–6)</span>
                ) : (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900">Published deliverables</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Close
            </button>
          </div>
          {meta?.lastUpdatedBy ? (
            <p className="mt-2 text-xs text-slate-500">
              Last updated by {meta.lastUpdatedBy.name}
              {meta.lastUpdatedAt
                ? ` · ${new Date(meta.lastUpdatedAt).toLocaleString()}`
                : null}
              {meta.assigneeCount > 1 ? ` · syncs to ${meta.assigneeCount} assignees` : null}
            </p>
          ) : null}
        </div>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
            {loading ? (
              <p className="text-sm text-slate-600">Loading standards register…</p>
            ) : error && !meta ? (
              <p className="text-sm text-rose-700">{error}</p>
            ) : (
              <>
                {!meta?.canEdit ? (
                  <p className="mb-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                    Read-only view — only the TC process owner may edit this register. Months on your
                    scorecard update automatically when the owner saves.
                  </p>
                ) : null}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="p-2">Ref</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">Stage</th>
                        <th className="p-2">Title</th>
                        {meta?.canEdit ? <th className="p-2 w-16" /> : null}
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
                                  className="w-full rounded border border-slate-300 px-2 py-1 disabled:cursor-not-allowed disabled:bg-slate-100"
                                  value={row.projectRef}
                                  disabled={saving}
                                  onChange={(e) => updateRow(row.key, { projectRef: e.target.value })}
                                  placeholder="NWIP-001"
                                  required={!row.delete}
                                />
                              ) : (
                                row.projectRef
                              )}
                            </td>
                            <td className="p-2">
                              {meta?.canEdit ? (
                                <select
                                  className="w-full rounded border border-slate-300 px-2 py-1 disabled:cursor-not-allowed disabled:bg-slate-100"
                                  value={row.documentType}
                                  disabled={saving}
                                  onChange={(e) => updateRow(row.key, { documentType: e.target.value })}
                                >
                                  {DOCUMENT_TYPES.map((type) => (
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
                                  className="w-full rounded border border-slate-300 px-2 py-1 disabled:cursor-not-allowed disabled:bg-slate-100"
                                  value={row.proceduralStage}
                                  disabled={saving}
                                  onChange={(e) =>
                                    updateRow(row.key, {
                                      proceduralStage: e.target.value as StandardsStage
                                    })
                                  }
                                >
                                  {allowedStages.map((stage) => (
                                    <option key={stage} value={stage}>
                                      {stageLabel[stage]}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                stageLabel[row.proceduralStage]
                              )}
                            </td>
                            <td className="p-2">
                              {meta?.canEdit ? (
                                <input
                                  className="w-full rounded border border-slate-300 px-2 py-1 disabled:cursor-not-allowed disabled:bg-slate-100"
                                  value={row.title}
                                  disabled={saving}
                                  onChange={(e) => updateRow(row.key, { title: e.target.value })}
                                  placeholder="Optional title"
                                />
                              ) : (
                                row.title || "—"
                              )}
                            </td>
                            {meta?.canEdit ? (
                              <td className="p-2">
                                <button
                                  type="button"
                                  disabled={saving}
                                  className="text-xs text-rose-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                  onClick={() => removeRow(row.key)}
                                >
                                  {row.delete ? "Undo" : "Remove"}
                                </button>
                              </td>
                            ) : null}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {meta?.canEdit ? (
                  <button
                    type="button"
                    onClick={addRow}
                    disabled={saving}
                    className="mt-3 text-sm font-medium text-indigo-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    + Add project
                  </button>
                ) : null}
              </>
            )}
            {error && meta ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            {meta?.canEdit ? (
              <button
                type="submit"
                disabled={saving || loading}
                className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save & sync scorecards"}
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
