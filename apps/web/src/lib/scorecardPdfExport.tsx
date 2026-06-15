"use client";

import { useCallback } from "react";

export type { ScorecardPrintMetadata } from "./scorecardPrintHeader";
export { ScorecardPrintHeader } from "./scorecardPrintHeader";

const PRINT_STYLE_ID = "scorecard-print-styles";

const formatPrintedAt = (date: Date) =>
  date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });

const ensurePrintStyles = () => {
  if (typeof document === "undefined") return;
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = PRINT_STYLE_ID;
  style.textContent = `
    @media print {
      @page {
        size: A4 landscape;
        margin: 10mm 6mm 14mm 6mm;

        @bottom-center {
          content: "Page " counter(page) " of " counter(pages);
          font-size: 8px;
          color: #475569;
        }
      }
      html, body {
        width: 100%;
        height: auto;
        background: white !important;
      }
      body * {
        visibility: hidden !important;
      }
      [data-scorecard-print-root],
      [data-scorecard-print-root] * {
        visibility: visible !important;
      }
      [data-scorecard-print-root] {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        width: 100% !important;
        padding: 0 !important;
        margin: 0 !important;
        border: none !important;
        box-shadow: none !important;
        background: white !important;
      }
      [data-scorecard-print-root] button,
      [data-scorecard-print-root] input,
      [data-scorecard-print-root] select,
      [data-scorecard-print-root] textarea,
      [data-scorecard-print-root] [data-no-print] {
        display: none !important;
      }
      [data-scorecard-print-header] {
        margin-bottom: 8px !important;
        padding: 8px 10px !important;
        border: 1px solid #cbd5e1 !important;
        border-radius: 6px !important;
        background: #f8fafc !important;
        page-break-inside: avoid;
      }
      [data-scorecard-print-header] [data-scorecard-print-title] {
        font-size: 13px !important;
        font-weight: 600 !important;
        color: #0f172a !important;
      }
      [data-scorecard-print-header] [data-scorecard-print-meta] {
        margin-top: 6px !important;
        display: grid !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        gap: 4px 12px !important;
        font-size: 9px !important;
        color: #334155 !important;
      }
      [data-scorecard-print-header] [data-scorecard-print-meta] dt {
        font-weight: 600 !important;
        color: #475569 !important;
      }
      [data-scorecard-print-header] [data-scorecard-print-meta] dd {
        margin: 0 !important;
      }
      [data-scorecard-print-root] table {
        font-size: 9px !important;
        page-break-inside: auto;
      }
      [data-scorecard-print-root] th,
      [data-scorecard-print-root] td {
        padding: 2px 4px !important;
      }
      [data-scorecard-print-root] tr {
        page-break-inside: avoid;
      }
    }
  `;
  document.head.appendChild(style);
};

export function useScorecardPdfExport() {
  const exportToPdf = useCallback((rootId: string, documentTitle?: string) => {
    ensurePrintStyles();
    const root = document.getElementById(rootId);
    if (!root) return;
    const printedAt = formatPrintedAt(new Date());
    root.querySelectorAll("[data-scorecard-printed-at]").forEach((node) => {
      node.textContent = printedAt;
    });
    root.setAttribute("data-scorecard-print-root", "true");
    const previousTitle = document.title;
    if (documentTitle) document.title = documentTitle;
    window.print();
    window.setTimeout(() => {
      root.removeAttribute("data-scorecard-print-root");
      if (documentTitle) document.title = previousTitle;
    }, 500);
  }, []);

  return { exportToPdf };
}

export function ScorecardPdfExportButton({
  rootId,
  documentTitle,
  label = "Export PDF",
  className
}: {
  rootId: string;
  documentTitle?: string;
  label?: string;
  className?: string;
}) {
  const { exportToPdf } = useScorecardPdfExport();
  return (
    <button
      type="button"
      data-no-print
      onClick={() => exportToPdf(rootId, documentTitle)}
      className={
        className ??
        "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
      }
    >
      {label}
    </button>
  );
}
