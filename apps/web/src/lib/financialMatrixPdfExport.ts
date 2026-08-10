import { downloadScorecardPdf, type PdfTableSection } from "./scorecardPdfGenerator";

const MONTH_LABELS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];

type FinancialLine = {
  title: string;
  measure: string;
  targetOutput: number;
  fiscalYearTotal: number;
  utilizationPercent: number | null;
  months: number[];
  initiatives: Array<{
    title: string;
    targetOutput: number;
    fiscalYearTotal: number;
    utilizationPercent: number | null;
    months: number[];
  }>;
};

type FinancialReport = {
  fiscalYear?: { year: number };
  totalTarget: number;
  totalActual: number;
  utilizationPercent: number | null;
  monthlyTotals: number[];
  lines: FinancialLine[];
};

const fmt = (value: number): string => value.toLocaleString(undefined, { maximumFractionDigits: 0 });
const pct = (value: number | null): string => (value == null ? "-" : `${value}%`);

export function downloadFinancialMatrixPdf(report: FinancialReport) {
  const headers = ["Budget line", ...MONTH_LABELS, "YTD", "Target", "Util %"];
  const rows: PdfTableSection["rows"] = [];

  for (const line of report.lines) {
    rows.push({
      emphasis: true,
      cells: [
        line.title,
        ...MONTH_LABELS.map((_label, idx) => fmt(line.months[idx] ?? 0)),
        fmt(line.fiscalYearTotal),
        fmt(line.targetOutput),
        pct(line.utilizationPercent)
      ]
    });
    for (const initiative of line.initiatives) {
      rows.push({
        cells: [
          `↳ ${initiative.title}`,
          ...MONTH_LABELS.map((_label, idx) => fmt(initiative.months[idx] ?? 0)),
          fmt(initiative.fiscalYearTotal),
          fmt(initiative.targetOutput),
          pct(initiative.utilizationPercent)
        ]
      });
    }
  }

  rows.push({
    emphasis: true,
    cells: [
      "Financial quadrant total",
      ...MONTH_LABELS.map((_label, idx) => fmt(report.monthlyTotals[idx] ?? 0)),
      fmt(report.totalActual),
      fmt(report.totalTarget),
      pct(report.utilizationPercent)
    ]
  });

  downloadScorecardPdf({
    fileName: `financial-utilization-matrix-FY${report.fiscalYear?.year ?? "selected"}`,
    metadata: {
      title: "Financial Utilization Matrix",
      subtitle: "Canonical financial SSOT monthly performance",
      quarter: "Year to date",
      userName: "Dashboard",
      department: "Organisation",
      strategicPeriod: "-",
      fiscalYear: report.fiscalYear ? `FY ${report.fiscalYear.year}` : "-"
    },
    sections: [{ title: "Financial dashboard", headers, rows }]
  });
}
