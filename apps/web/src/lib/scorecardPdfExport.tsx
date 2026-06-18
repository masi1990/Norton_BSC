"use client";

import { useCallback, useState } from "react";

export type { ScorecardPrintMetadata } from "./scorecardPrintHeader";
export { ScorecardPrintHeader } from "./scorecardPrintHeader";

export function ScorecardPdfExportButton({
  onExport,
  documentTitle,
  label = "Export PDF",
  className,
  disabled
}: {
  onExport: () => void | Promise<void>;
  documentTitle?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [exporting, setExporting] = useState(false);

  const handleClick = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await onExport();
    } finally {
      setExporting(false);
    }
  }, [exporting, onExport]);

  return (
    <button
      type="button"
      data-no-print
      onClick={() => void handleClick()}
      disabled={disabled || exporting}
      title={documentTitle}
      className={
        className ??
        "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      }
    >
      {exporting ? "Exporting…" : label}
    </button>
  );
}
