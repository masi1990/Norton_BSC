declare module "jspdf-autotable" {
  import type { jsPDF } from "jspdf";

  export type AutoTableCell = string | { content: string; colSpan?: number; rowSpan?: number };

  export interface UserOptions {
    startY?: number;
    head?: AutoTableCell[][];
    body?: AutoTableCell[][];
    foot?: AutoTableCell[][];
    theme?: "striped" | "grid" | "plain";
    styles?: Record<string, unknown>;
    headStyles?: Record<string, unknown>;
    footStyles?: Record<string, unknown>;
    alternateRowStyles?: Record<string, unknown>;
    margin?: { top?: number; right?: number; bottom?: number; left?: number };
    showHead?: "everyPage" | "firstPage" | "never";
    rowPageBreak?: "auto" | "avoid";
    didParseCell?: (data: {
      section: "head" | "body" | "foot";
      row: { index: number };
      column: { index: number };
      cell: { styles: Record<string, unknown>; colSpan?: number; rowSpan?: number };
    }) => void;
    columnStyles?: Record<number, Record<string, unknown>>;
    tableWidth?: number;
  }

  export default function autoTable(doc: jsPDF, options: UserOptions): void;
}

declare module "jspdf" {
  interface jsPDF {
    lastAutoTable?: { finalY: number };
  }
}
