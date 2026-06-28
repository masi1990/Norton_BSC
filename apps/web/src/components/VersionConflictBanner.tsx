"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

type VersionConflictBannerProps = {
  message?: string;
  lineLabels?: string[];
  onDismiss?: () => void;
  onReload?: () => void;
};

export function VersionConflictBanner({
  message = "Someone else updated one or more lines while you were editing. Latest values were loaded — review your changes and save again.",
  lineLabels,
  onDismiss,
  onReload
}: VersionConflictBannerProps) {
  return (
    <div
      className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold">Concurrent edit detected</p>
          <p className="text-sm">{message}</p>
          {lineLabels && lineLabels.length > 0 ? (
            <ul className="text-sm list-disc pl-5 space-y-0.5">
              {lineLabels.slice(0, 5).map((label) => (
                <li key={label}>{label}</li>
              ))}
              {lineLabels.length > 5 ? (
                <li className="text-amber-800/80">+ {lineLabels.length - 5} more</li>
              ) : null}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            {onReload ? (
              <button
                type="button"
                onClick={onReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-900"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reload scorecard
              </button>
            ) : null}
            {onDismiss ? (
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-sm font-medium text-amber-950 hover:bg-amber-100/50"
              >
                Dismiss
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
