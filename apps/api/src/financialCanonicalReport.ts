import { prisma } from "./prisma.js";
import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "./financialKpi.js";
import { realInitiativesForCorporate } from "./kpiScope.js";

export type FinancialCanonicalLineSummary = {
  corporateKpiId: string;
  title: string;
  measure: string;
  targetOutput: number;
  fiscalYearTotal: number;
  initiativeCount: number;
  initiatives: Array<{
    id: string;
    title: string;
    targetOutput: number;
    fiscalYearTotal: number;
  }>;
};

export type FinancialCanonicalReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number };
  lineCount: number;
  totalTarget: number;
  totalActual: number;
  lines: FinancialCanonicalLineSummary[];
};

export async function buildFinancialCanonicalReport(
  fiscalYearId: string
): Promise<FinancialCanonicalReport | null> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) return null;

  const kpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId, useCanonicalFinancialValues: true },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } },
    orderBy: { no: "asc" }
  });

  const lines: FinancialCanonicalLineSummary[] = [];
  for (const kpi of kpis) {
    const initiatives = realInitiativesForCorporate(kpi, kpi.initiatives);
    const parentMonths = await loadCanonicalFinancialMonthsForCorporateKpi(kpi.id);
    const fiscalYearTotal = parentMonths.reduce((sum, value) => sum + value, 0);
    const initiativeRows = await Promise.all(
      initiatives.map(async (initiative) => {
        const months = await loadCanonicalFinancialMonths({
          corporateKpiId: kpi.id,
          corporateKpiInitiativeId: initiative.id
        });
        return {
          id: initiative.id,
          title: initiative.title,
          targetOutput: initiative.targetOutput,
          fiscalYearTotal: months.reduce((sum, value) => sum + value, 0)
        };
      })
    );
    lines.push({
      corporateKpiId: kpi.id,
      title: kpi.title,
      measure: kpi.measure,
      targetOutput: kpi.targetOutput,
      fiscalYearTotal,
      initiativeCount: initiatives.length,
      initiatives: initiativeRows
    });
  }

  return {
    fiscalYearId,
    fiscalYear: { id: fiscalYear.id, year: fiscalYear.year },
    lineCount: lines.length,
    totalTarget: lines.reduce((sum, row) => sum + row.targetOutput, 0),
    totalActual: lines.reduce((sum, row) => sum + row.fiscalYearTotal, 0),
    lines
  };
}
