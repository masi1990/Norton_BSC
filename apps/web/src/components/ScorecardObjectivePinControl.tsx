"use client";

import { Pin, PinOff } from "lucide-react";

type ScorecardObjectivePinControlProps = {
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
  freezeTierMessage?: string | null;
  variant?: "panel" | "button";
  className?: string;
};

export function ScorecardObjectivePinControl({
  pinned,
  onPinnedChange,
  freezeTierMessage,
  variant = "panel",
  className = ""
}: ScorecardObjectivePinControlProps) {
  if (variant === "button") {
    return (
      <button
        type="button"
        onClick={() => onPinnedChange(!pinned)}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 ${
          pinned
            ? "border-cyan-300 bg-cyan-50 text-cyan-900 hover:bg-cyan-100"
            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        } ${className}`}
        aria-pressed={pinned}
        title={
          pinned
            ? "Unpin Strategic Objective and Specific objective columns"
            : "Pin Strategic Objective and Specific objective columns when scrolling"
        }
      >
        {pinned ? <Pin className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <PinOff className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        <span className="whitespace-nowrap">{pinned ? "Objectives pinned" : "Pin objectives"}</span>
      </button>
    );
  }

  return (
    <div className={`rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 ${className}`}>
      <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-800">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-cyan-800 focus:ring-cyan-600"
          checked={pinned}
          onChange={(event) => onPinnedChange(event.target.checked)}
        />
        <span>
          <span className="font-medium">Pin Strategic Objective and Specific objective when scrolling</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
            Only those two columns stay fixed. No., SR No., Department, Measure, and month fields scroll using the
            horizontal scrollbar below the table. Uncheck to let every column scroll freely.
          </span>
        </span>
      </label>
      {freezeTierMessage ? (
        <p className="mt-2 text-xs leading-relaxed text-cyan-900" role="status">
          {freezeTierMessage}
        </p>
      ) : null}
    </div>
  );
}
