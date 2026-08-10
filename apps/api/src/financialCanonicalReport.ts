import { Measure } from "#prisma";
import { prisma } from "./prisma.js";
import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "./financialKpi.js";
import { realInitiativesForCorporate } from "./kpiScope.js";
import {
  combineMonthSeries,
  monthsHaveEntries,
  rollupIndividualMonths
} from "./sharedKpiPerformance.js";

const fiscalYearTotalForMeasure = (measure: Measure | string, months: number[]): number => {
  if (months.length === 0) return 0;
  if (measure === Measure.Percentage || measure === "Percentage") {
    return months.reduce((sum, value) => sum + value, 0) / months.length;
  }
  return months.reduce((sum, value) => sum + value, 0);
};

export type FinancialMonthSource = "canonical" | "scorecard";

export type FinancialCanonicalInitiativeSummary = {
  id: string;
  title: string;
  targetOutput: number;
  fiscalYearTotal: number;
  months: number[];
  utilizationPercent: number | null;
  monthSource: FinancialMonthSource;
};

export type FinancialCanonicalLineSummary = {
  corporateKpiId: string;
  title: string;
  measure: string;
  targetOutput: number;
  fiscalYearTotal: number;
  utilizationPercent: number | null;
  months: number[];
  monthSource: FinancialMonthSource;
  initiativeCount: number;
  initiatives: FinancialCanonicalInitiativeSummary[];
};

export type FinancialCanonicalReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number; startMonth?: number; endMonth?: number };
  lineCount: number;
  totalTarget: number;
  totalActual: number;
  utilizationPercent: number | null;
  monthlyTotals: number[];
  monthlyUtilization: Array<number | null>;
  lines: FinancialCanonicalLineSummary[];
};

export function utilizationPercent(actual: number, target: number): number | null {
  if (target <= 0) return null;
  return Math.round((actual / target) * 1000) / 10;
}

/** Same month resolution as the staff/corporate scorecard grid: canonical SSOT when populated, else scorecard rollup. */
export async function resolveFinancialReportMonths(input: {
  fiscalYearId: string;
  corporateKpiId: string;
  corporateKpiInitiativeId?: string | null;
  measure: Measure;
  useCanonicalFinancialValues: boolean;
}): Promise<{ months: number[]; source: FinancialMonthSource }> {
  if (input.useCanonicalFinancialValues) {
    const canonical = input.corporateKpiInitiativeId
      ? await loadCanonicalFinancialMonths({
          corporateKpiId: input.corporateKpiId,
          corporateKpiInitiativeId: input.corporateKpiInitiativeId
        })
      : await loadCanonicalFinancialMonthsForCorporateKpi(input.corporateKpiId);
    if (monthsHaveEntries(canonical)) {
      return { months: canonical, source: "canonical" };
    }
  }

  const departmentKpiWhere = input.corporateKpiInitiativeId
    ? { corporateKpiId: input.corporateKpiId, corporateKpiInitiativeId: input.corporateKpiInitiativeId }
    : { corporateKpiId: input.corporateKpiId };

  const months = await rollupIndividualMonths(
    input.fiscalYearId,
    departmentKpiWhere,
    input.measure,
    "self"
  );
  return { months, source: "scorecard" };
}

export async function buildFinancialCanonicalReport(
  fiscalYearId: string
): Promise<FinancialCanonicalReport | null> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) return null;

  const kpis = await prisma.corporateKPI.findMany({
    where: {
      fiscalYearId,
      perspective: "Financial",
      OR: [{ useCanonicalFinancialValues: true }, { measure: Measure.Currency }]
    },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } },
    orderBy: { no: "asc" }
  });

  const lines: FinancialCanonicalLineSummary[] = [];
  for (const kpi of kpis) {
    const initiatives = realInitiativesForCorporate(kpi, kpi.initiatives);
    const initiativeRows = await Promise.all(
      initiatives.map(async (initiative) => {
        const resolved = await resolveFinancialReportMonths({
          fiscalYearId,
          corporateKpiId: kpi.id,
          corporateKpiInitiativeId: initiative.id,
          measure: kpi.measure,
          useCanonicalFinancialValues: kpi.useCanonicalFinancialValues
        });
        const fiscalYearTotal = fiscalYearTotalForMeasure(kpi.measure, resolved.months);
        return {
          id: initiative.id,
          title: initiative.title,
          targetOutput: initiative.targetOutput,
          fiscalYearTotal,
          months: resolved.months,
          utilizationPercent: utilizationPercent(fiscalYearTotal, initiative.targetOutput),
          monthSource: resolved.source
        };
      })
    );

    const standaloneResolved =
      initiativeRows.length === 0
        ? await resolveFinancialReportMonths({
            fiscalYearId,
            corporateKpiId: kpi.id,
            measure: kpi.measure,
            useCanonicalFinancialValues: kpi.useCanonicalFinancialValues
          })
        : null;

    const parentMonths =
      initiativeRows.length > 0
        ? combineMonthSeries(
            initiativeRows.map((row) => row.months),
            kpi.measure
          )
        : standaloneResolved!.months;

    const parentSource: FinancialMonthSource =
      initiativeRows.length > 0
        ? initiativeRows.some((row) => row.monthSource === "scorecard")
          ? "scorecard"
          : "canonical"
        : standaloneResolved!.source;

    const fiscalYearTotal = fiscalYearTotalForMeasure(kpi.measure, parentMonths);
    lines.push({
      corporateKpiId: kpi.id,
      title: kpi.title,
      measure: kpi.measure,
      targetOutput: kpi.targetOutput,
      fiscalYearTotal,
      utilizationPercent: utilizationPercent(fiscalYearTotal, kpi.targetOutput),
      months: parentMonths,
      monthSource: parentSource,
      initiativeCount: initiatives.length,
      initiatives: initiativeRows
    });
  }

  const totalTarget = lines.reduce((sum, row) => sum + row.targetOutput, 0);
  const totalActual = lines.reduce((sum, row) => sum + row.fiscalYearTotal, 0);
  const monthlyTotals = Array.from({ length: 12 }, (_, idx) =>
    lines.reduce((sum, row) => sum + (row.months[idx] ?? 0), 0)
  );
  const monthlyUtilization = monthlyTotals.map((actual, idx) => {
    const monthTarget = totalTarget > 0 ? totalTarget / 12 : 0;
    return utilizationPercent(actual, monthTarget);
  });

  return {
    fiscalYearId,
    fiscalYear: {
      id: fiscalYear.id,
      year: fiscalYear.year,
      startMonth: fiscalYear.startMonth,
      endMonth: fiscalYear.endMonth
    },
    lineCount: lines.length,
    totalTarget,
    totalActual,
    utilizationPercent: utilizationPercent(totalActual, totalTarget),
    monthlyTotals,
    monthlyUtilization,
    lines
  };
}
