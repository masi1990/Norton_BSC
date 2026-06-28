import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ScorecardPrintMetadata } from "./scorecardPrintHeader";
import { formatSignatureDate } from "@/components/DigitalSignaturePad";

export type PdfTableRow = {
  cells: string[];
  /** Parent KPI line — rendered bold */
  emphasis?: boolean;
};

export type PdfTableSection = {
  title: string;
  headers: string[];
  rows: PdfTableRow[];
  /** Total weight (%) for this quadrant — shown as a table footer row */
  quadrantWeight?: number;
};

export type PdfWeightSummary = {
  perspectives: Array<{ label: string; weight: number }>;
  totalWeight: number;
};

export type ScorecardPdfOptions = {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  sections: PdfTableSection[];
  weightSummary?: PdfWeightSummary;
};

/** Very light header fill — prints legibly on black-and-white printers. */
const HEAD_FILL: [number, number, number] = [241, 245, 249];
const HEAD_TEXT: [number, number, number] = [51, 65, 85];

const formatPrintedAt = (date: Date) =>
  date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });

const objectiveColumnIndices = (headers: string[]) => {
  const strategicIdx = headers.findIndex((h) => /strategic/i.test(h));
  const specificIdx = headers.findIndex((h) => /specific/i.test(h));
  return { strategicIdx, specificIdx };
};

type FootCell = string | { content: string; colSpan: number };

const weightColumnIndex = (headers: string[]) =>
  headers.findIndex((h) => /^wt%?$/i.test(h.trim()));

/** A4 landscape printable width (page width minus left/right margins). */
const PDF_MARGIN_X = 8;

const pdfTableWidth = (doc: jsPDF) => doc.internal.pageSize.getWidth() - PDF_MARGIN_X * 2;

type ColumnStyle = { cellWidth: number; overflow: "linebreak"; valign: "top" };

/** Base column widths (mm) before scaling to fit the printable area. */
const headerBaseWidth = (header: string): number => {
  const h = header.trim();
  if (/^no\.?$/i.test(h)) return 5;
  if (/^sr$/i.test(h)) return 5;
  if (/strategic/i.test(h)) return 17;
  if (/specific/i.test(h)) return 22;
  if (/^dept$/i.test(h)) return 10;
  if (/^measure$/i.test(h)) return 8;
  if (/^target$/i.test(h)) return 9;
  if (/^wt%?$/i.test(h)) return 7;
  if (/responsibility/i.test(h)) return 14;
  if (/^m\d{1,2}$/i.test(h)) return 9.5;
  if (/^kri$/i.test(h)) return 8;
  if (/%\s*ach/i.test(h)) return 8;
  if (/total/i.test(h)) return 9;
  if (/wtd/i.test(h)) return 8;
  if (/^q\d\s*wtd$/i.test(h)) return 8;
  return 9;
};

const monthColumnIndices = (headers: string[]) =>
  headers.map((header, index) => (/^m\d{1,2}$/i.test(header.trim()) ? index : -1)).filter((index) => index >= 0);

const buildColumnStyles = (headers: string[], tableWidth: number): Record<number, ColumnStyle> => {
  const baseWidths = headers.map(headerBaseWidth);
  const baseTotal = baseWidths.reduce((sum, w) => sum + w, 0);
  const scale = tableWidth / baseTotal;
  const scaled = baseWidths.map((w) => w * scale);
  const rounded = scaled.map((w) => Math.floor(w * 10) / 10);

  let diff = Math.round((tableWidth - rounded.reduce((sum, w) => sum + w, 0)) * 10) / 10;
  const monthIndices = monthColumnIndices(headers);
  if (monthIndices.length > 0 && diff > 0) {
    const perMonth = Math.floor((diff / monthIndices.length) * 10) / 10;
    for (const idx of monthIndices) {
      rounded[idx] = Math.round((rounded[idx] + perMonth) * 10) / 10;
      diff = Math.round((diff - perMonth) * 10) / 10;
    }
    if (diff !== 0) {
      rounded[monthIndices[monthIndices.length - 1]!] =
        Math.round((rounded[monthIndices[monthIndices.length - 1]!] + diff) * 10) / 10;
    }
  } else {
    const specificIdx = headers.findIndex((h) => /specific/i.test(h));
    const adjustIdx = specificIdx >= 0 ? specificIdx : 0;
    rounded[adjustIdx] = Math.round((rounded[adjustIdx] + diff) * 10) / 10;
  }

  const styles: Record<number, ColumnStyle> = {};
  headers.forEach((_, idx) => {
    styles[idx] = { cellWidth: rounded[idx], overflow: "linebreak", valign: "top" };
  });
  return styles;
};

const buildWeightFooterRow = (headers: string[], weight: number): FootCell[][] => {
  const weightIdx = weightColumnIndex(headers);
  if (weightIdx < 0) {
    return [headers.map(() => "")];
  }
  const row: FootCell[] = [{ content: "Quadrant weight total", colSpan: weightIdx }, `${weight.toFixed(1)}%`];
  for (let i = weightIdx + 1; i < headers.length; i += 1) {
    row.push("");
  }
  return [row];
};

const drawOrganisationHeader = (doc: jsPDF, startY: number) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text("African Organisation for Standardisation - ARSO", pageWidth / 2, startY, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text("Performance Management System", pageWidth / 2, startY + 6, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text("Balanced Score card", pageWidth / 2, startY + 12, { align: "center" });

  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, startY + 16, pageWidth - marginX, startY + 16);

  return startY + 20;
};

const drawMetadataBlock = (doc: jsPDF, metadata: ScorecardPrintMetadata, startY: number) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;
  const blockWidth = pageWidth - marginX * 2;

  const blockHeight = metadata.subtitle ? 26 : 22;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, startY, blockWidth, blockHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(metadata.title ?? "Scorecard", marginX + 4, startY + 6);

  let metaStartY = startY + 12;
  if (metadata.subtitle) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.setTextColor(79, 70, 229);
    doc.text(metadata.subtitle, marginX + 4, metaStartY);
    metaStartY += 4.5;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);

  const metaLines = [
    `View: ${metadata.quarter ?? "—"}`,
    `User: ${metadata.userName ?? "—"}`,
    `Department: ${metadata.department ?? "—"}`,
    `Strategic period: ${metadata.strategicPeriod ?? "—"}`,
    `Fiscal year: ${metadata.fiscalYear ?? "—"}`,
    `Printed: ${formatPrintedAt(new Date())}`
  ];

  const colWidth = blockWidth / 3;
  metaLines.forEach((line, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    doc.text(line, marginX + 4 + col * colWidth, metaStartY + row * 4.5);
  });

  return startY + blockHeight + 4;
};

const signatureImageFormat = (dataUrl: string): "PNG" | "JPEG" =>
  dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg") ? "JPEG" : "PNG";

const SIGNATURE_BLOCK_HEIGHT_WITH_IMAGE = 62;
const SIGNATURE_BLOCK_HEIGHT_TEXT_ONLY = 34;

const drawSignatureBlock = (doc: jsPDF, metadata: ScorecardPrintMetadata, startY: number) => {
  if (!metadata.employeeSignedAt && !metadata.signatureData) return startY;

  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;
  const blockWidth = pageWidth - marginX * 2;
  const colWidth = blockWidth / 3;
  const bottomMargin = 14;
  const gapAfterTable = 8;
  const blockHeight = metadata.signatureData
    ? SIGNATURE_BLOCK_HEIGHT_WITH_IMAGE
    : SIGNATURE_BLOCK_HEIGHT_TEXT_ONLY;

  let drawY = startY + gapAfterTable;
  if (drawY + blockHeight > pageHeight - bottomMargin) {
    doc.addPage();
    drawY = 14;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("DIGITAL SIGNATURE & ACCEPTANCE", marginX, drawY);

  const bodyY = drawY + 6;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, bodyY, marginX + blockWidth, bodyY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Employee", marginX, bodyY + 6);
  doc.text("Manager approval", marginX + colWidth, bodyY + 6);
  doc.text("CEO approval", marginX + colWidth * 2, bodyY + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(metadata.employeeSignedName ?? metadata.userName ?? "—", marginX, bodyY + 12);
  doc.text(metadata.department ?? "—", marginX, bodyY + 17);
  doc.text(formatSignatureDate(metadata.employeeSignedAt), marginX, bodyY + 22);

  doc.text(metadata.managerApprovedBy ?? "—", marginX + colWidth, bodyY + 12);
  doc.text(formatSignatureDate(metadata.managerApprovedAt), marginX + colWidth, bodyY + 17);

  doc.text(metadata.ceoApprovedBy ?? "—", marginX + colWidth * 2, bodyY + 12);
  doc.text(formatSignatureDate(metadata.ceoApprovedAt), marginX + colWidth * 2, bodyY + 17);

  if (metadata.signatureData) {
    try {
      const imgY = bodyY + 28;
      doc.addImage(
        metadata.signatureData,
        signatureImageFormat(metadata.signatureData),
        marginX,
        imgY,
        70,
        24
      );
    } catch {
      // Skip image if the data URL cannot be embedded.
    }
  }

  return drawY + blockHeight;
};

const drawWeightSummary = (doc: jsPDF, summary: PdfWeightSummary, startY: number) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;
  const blockWidth = pageWidth - marginX * 2;

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, startY, blockWidth, 14, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Weight summary by quadrant", marginX + 4, startY + 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);

  const parts = summary.perspectives.map((p) => `${p.label}: ${p.weight.toFixed(1)}%`);
  parts.push(`Total: ${summary.totalWeight.toFixed(1)}%`);

  doc.text(parts.join("   ·   "), marginX + 4, startY + 10.5, { maxWidth: blockWidth - 8 });

  return startY + 18;
};

const addPageFooter = (doc: jsPDF) => {
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const label = `Page ${page} of ${pageCount}`;
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    doc.text(label, width / 2, height - 6, { align: "center" });
  }
};

export function downloadScorecardPdf({ fileName, metadata, sections, weightSummary }: ScorecardPdfOptions) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const tableWidth = pdfTableWidth(doc);
  let cursorY = 8;

  cursorY = drawOrganisationHeader(doc, cursorY);
  cursorY = drawMetadataBlock(doc, metadata, cursorY);
  if (weightSummary) {
    cursorY = drawWeightSummary(doc, weightSummary, cursorY);
  }

  for (const section of sections) {
    if (section.rows.length === 0) continue;

    const pageHeight = doc.internal.pageSize.getHeight();
    if (cursorY > pageHeight - 24) {
      doc.addPage();
      cursorY = 12;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(section.title, PDF_MARGIN_X, cursorY);
    cursorY += 4;

    const colCount = section.headers.length;
    const tableFontSize = colCount > 18 ? 6 : colCount > 14 ? 6.5 : 7;
    const { strategicIdx, specificIdx } = objectiveColumnIndices(section.headers);
    const monthIdxs = monthColumnIndices(section.headers);
    const noIdx = section.headers.findIndex((h) => /^no\.?$/i.test(h.trim()));
    const srIdx = section.headers.findIndex((h) => /^sr$/i.test(h.trim()));
    const columnStyles = buildColumnStyles(section.headers, tableWidth);
    const weightIdx = weightColumnIndex(section.headers);
    const foot =
      section.quadrantWeight != null
        ? buildWeightFooterRow(section.headers, section.quadrantWeight)
        : undefined;

    autoTable(doc, {
      startY: cursorY,
      tableWidth,
      head: [section.headers],
      body: section.rows.map((row) => row.cells.map((cell) => cell.trim() || "—")),
      foot,
      theme: "grid",
      columnStyles,
      styles: {
        font: "helvetica",
        fontSize: tableFontSize,
        cellPadding: colCount > 14 ? 0.8 : 1.2,
        overflow: "linebreak",
        valign: "top",
        lineColor: [226, 232, 240],
        lineWidth: 0.1
      },
      headStyles: {
        fillColor: HEAD_FILL,
        textColor: HEAD_TEXT,
        fontStyle: "bold",
        fontSize: tableFontSize,
        halign: "left",
        overflow: "linebreak",
        valign: "middle"
      },
      footStyles: {
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42],
        fontStyle: "bold",
        fontSize: tableFontSize,
        overflow: "linebreak",
        valign: "top"
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: PDF_MARGIN_X, right: PDF_MARGIN_X, bottom: 12 },
      showHead: "everyPage",
      rowPageBreak: "auto",
      didParseCell: (data) => {
        data.cell.styles.overflow = "linebreak";
        data.cell.styles.valign = "top";

        const row = section.rows[data.row.index];
        if (data.section === "body" && row?.emphasis) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [241, 245, 249];
        }
        if (data.section === "foot") {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [226, 232, 240];
          if (data.column.index === 0 && data.cell.colSpan && data.cell.colSpan > 1) {
            data.cell.styles.halign = "right";
          }
          if (data.column.index === weightIdx) {
            data.cell.styles.halign = "left";
          }
        }
        if (data.column.index === strategicIdx || data.column.index === specificIdx) {
          data.cell.styles.cellPadding = colCount > 14 ? 0.8 : 1;
          data.cell.styles.fontSize = tableFontSize;
        }
        if (monthIdxs.includes(data.column.index)) {
          data.cell.styles.halign = "right";
        }
        if (data.column.index === noIdx || data.column.index === srIdx) {
          data.cell.styles.halign = "center";
        }
      }
    });

    cursorY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY;
    cursorY += 6;
  }

  cursorY = drawSignatureBlock(doc, metadata, cursorY);
  addPageFooter(doc);
  doc.save(fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`);
}
