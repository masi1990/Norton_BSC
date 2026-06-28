import { StandardsKpiKind, StandardsStage } from "#prisma";
import {
  PIPELINE_STAGE_CATALOG,
  PUBLISHED_STAGE_CATALOG,
  STANDARDS_STAGE_CATALOG,
  stageLabel
} from "./standardsStageCatalog.js";
import type { StandardsMonthlyMatrixReport } from "./standardsMonthlyMatrix.js";

export type ManualStageMonthCounts = Partial<Record<StandardsStage, number[]>>;

export type StageMonthCountInput = {
  stage: StandardsStage;
  months: number[];
};

const STAGE_SET = new Set<string>(STANDARDS_STAGE_CATALOG.map((row) => row.stage));

export function parseManualStageMonths(value: unknown): ManualStageMonthCounts | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const parsed: ManualStageMonthCounts = {};
  for (const [stage, months] of Object.entries(value as Record<string, unknown>)) {
    if (!STAGE_SET.has(stage) || !Array.isArray(months) || months.length !== 12) continue;
    parsed[stage as StandardsStage] = months.map((n) =>
      Math.max(0, Math.min(9999, Math.floor(Number(n) || 0)))
    );
  }
  return Object.keys(parsed).length > 0 ? parsed : null;
}

export function manualStageCountsFromInput(
  rows: StageMonthCountInput[],
  kind: StandardsKpiKind
): ManualStageMonthCounts {
  const allowed =
    kind === StandardsKpiKind.SectorDeliverables
      ? new Set<StandardsStage>([StandardsStage.PublishedStandard])
      : new Set<StandardsStage>(
          PIPELINE_STAGE_CATALOG.map((row) => row.stage as StandardsStage)
        );
  const out: ManualStageMonthCounts = {};
  for (const row of rows) {
    if (!allowed.has(row.stage)) continue;
    if (!Array.isArray(row.months) || row.months.length !== 12) continue;
    out[row.stage] = row.months.map((n) =>
      Math.max(0, Math.min(9999, Math.floor(Number(n) || 0)))
    );
  }
  return out;
}

function monthLabels(startMonth: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `M${((startMonth - 1 + i) % 12) + 1}`);
}

function columnTotals(rows: Array<{ months: number[] }>): number[] {
  const totals = Array(12).fill(0);
  for (const row of rows) {
    row.months.forEach((n, i) => {
      totals[i] += n;
    });
  }
  return totals;
}

export function buildMatrixFromManualCounts(
  manual: ManualStageMonthCounts,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): StandardsMonthlyMatrixReport {
  const empty = () => Array(12).fill(0);
  const pipeline = PIPELINE_STAGE_CATALOG.map((row) => {
    const months = manual[row.stage as StandardsStage] ?? empty();
    return {
      stage: row.stage as StandardsStage,
      index: row.index,
      stageLabel: stageLabel(row.index, row.stageName),
      documentName: row.documentName,
      abbreviation: row.abbreviation,
      months: [...months],
      total: months.reduce((sum, n) => sum + n, 0)
    };
  });
  const published = PUBLISHED_STAGE_CATALOG.map((row) => {
    const months = manual[row.stage as StandardsStage] ?? empty();
    return {
      stage: row.stage as StandardsStage,
      index: row.index,
      stageLabel: stageLabel(row.index, row.stageName),
      documentName: row.documentName,
      abbreviation: row.abbreviation,
      months: [...months],
      total: months.reduce((sum, n) => sum + n, 0)
    };
  });
  return {
    fiscalYear,
    monthLabels: monthLabels(fiscalYear.startMonth),
    pipeline,
    published,
    pipelineTotals: columnTotals(pipeline),
    publishedTotals: columnTotals(published)
  };
}

export function scorecardMonthsFromManualMatrix(
  manual: ManualStageMonthCounts,
  kind: StandardsKpiKind,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): number[] {
  const report = buildMatrixFromManualCounts(manual, fiscalYear);
  return kind === StandardsKpiKind.SectorDeliverables
    ? [...report.publishedTotals]
    : [...report.pipelineTotals];
}

export function manualCountsToJson(manual: ManualStageMonthCounts): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [stage, months] of Object.entries(manual)) {
    if (months) out[stage] = months;
  }
  return out;
}
