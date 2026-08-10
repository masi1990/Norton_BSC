"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/lib/api";

type SyncResult = {
  fiscalYearId: string;
  syncedAt: string;
  financialLinesSynced: number;
  sharedOutcomeLinesSynced: number;
  standardsLinesRepaired: number;
  scorecardsRecalculated: number;
  moderatedRecalculated: number;
  syncedScorecardIds: string[];
};

type Props = {
  fiscalYearId?: string;
  className?: string;
  onSynced?: () => void;
};

export function GlobalPerformanceSyncButton({ fiscalYearId, className = "", onSynced }: Props) {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runSync = async () => {
    if (!fiscalYearId) {
      setError("Select an active fiscal year first.");
      return;
    }
    setSyncing(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiJson<SyncResult>("/api/admin/performance/sync", {
        method: "POST",
        body: JSON.stringify({ fiscalYearId })
      });
      setResult(data);
      onSynced?.();
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === "GLOBAL_PERFORMANCE_SYNC_RUNNING") {
        setError("A performance sync is already running for this fiscal year. Please wait for it to finish.");
      } else {
        setError(e instanceof Error ? e.message : "Sync failed");
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className={`rounded-lg border border-slate-200 bg-white p-3 shadow-sm ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Global performance sync</p>
          <p className="mt-0.5 max-w-xl text-xs text-slate-600">
            Keeps canonical finance months and scorecard M1–M12 identical everywhere — reconciles financial SSOT,
            shared-outcome co-assignees, standards register, and recalculates achievement metrics.
          </p>
        </div>
        <button
          type="button"
          disabled={syncing || !fiscalYearId}
          onClick={() => void runSync()}
          className="shrink-0 rounded-lg bg-cyan-800 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {syncing ? "Syncing…" : "Sync all performance"}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-rose-700">{error}</p> : null}
      {result ? (
        <div className="mt-3 grid gap-2 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          <p>
            <span className="font-medium">Financial lines:</span> {result.financialLinesSynced}
          </p>
          <p>
            <span className="font-medium">Shared-outcome lines:</span> {result.sharedOutcomeLinesSynced}
          </p>
          <p>
            <span className="font-medium">Standards repaired:</span> {result.standardsLinesRepaired}
          </p>
          <p>
            <span className="font-medium">Scorecards recalculated:</span> {result.scorecardsRecalculated}
          </p>
          <p>
            <span className="font-medium">Moderated refreshed:</span> {result.moderatedRecalculated}
          </p>
          <p>
            <span className="font-medium">Total touched:</span> {result.syncedScorecardIds.length}
          </p>
        </div>
      ) : null}
    </div>
  );
}
