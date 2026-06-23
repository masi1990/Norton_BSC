import { KpiAggregationMode } from "#prisma";
import { realInitiativesForCorporate } from "./kpiScope.js";
import { prisma } from "./prisma.js";

export function normalizeFinancialMonthRows(rows: Array<{ month: number; value: number }>): number[] {
  const monthMap = new Map<number, number>();
  for (const row of rows) {
    monthMap.set(row.month, row.value);
  }
  return Array.from({ length: 12 }, (_unused, idx) => monthMap.get(idx + 1) ?? 0);
}

export async function loadCanonicalFinancialMonths(input: {
  corporateKpiId: string;
  corporateKpiInitiativeId?: string | null;
}): Promise<number[]> {
  const fvs = await prisma.financialKPIValue.findMany({
    where: {
      corporateKpiId: input.corporateKpiId,
      corporateKpiInitiativeId: input.corporateKpiInitiativeId ?? null
    },
    select: { month: true, value: true }
  });
  return normalizeFinancialMonthRows(fvs);
}

/** Parent KPI with budget-line initiatives: sum each initiative's canonical months. */
export async function loadCanonicalFinancialMonthsForCorporateKpi(corporateKpiId: string): Promise<number[]> {
  const corp = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corp) {
    return Array(12).fill(0);
  }
  const initiatives = realInitiativesForCorporate(corp, corp.initiatives);
  if (initiatives.length === 0) {
    return loadCanonicalFinancialMonths({ corporateKpiId, corporateKpiInitiativeId: null });
  }
  const series = await Promise.all(
    initiatives.map((initiative) =>
      loadCanonicalFinancialMonths({
        corporateKpiId,
        corporateKpiInitiativeId: initiative.id
      })
    )
  );
  return Array.from({ length: 12 }, (_, idx) =>
    series.reduce((total, months) => total + (months[idx] ?? 0), 0)
  );
}

export async function syncFinancialKpiAggregationMode(corporateKpiId: string): Promise<KpiAggregationMode | null> {
  const corp = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corp?.useCanonicalFinancialValues) {
    return null;
  }
  const initiatives = realInitiativesForCorporate(corp, corp.initiatives);
  const mode =
    initiatives.length > 0 ? KpiAggregationMode.DecomposedSum : KpiAggregationMode.SharedOutcome;
  if (corp.aggregationMode !== mode) {
    await prisma.corporateKPI.update({
      where: { id: corporateKpiId },
      data: { aggregationMode: mode }
    });
  }
  return mode;
}

export async function upsertCanonicalFinancialValues(input: {
  corporateKpiId: string;
  corporateKpiInitiativeId?: string | null;
  values: Array<{ month: number; value: number }>;
}): Promise<void> {
  const initiativeId = input.corporateKpiInitiativeId ?? null;
  if (initiativeId) {
    const initiative = await prisma.corporateKpiInitiative.findFirst({
      where: { id: initiativeId, corporateKpiId: input.corporateKpiId }
    });
    if (!initiative) {
      throw new Error("Initiative not found on this corporate KPI");
    }
  }
  for (const { month, value } of input.values) {
    const existing = await prisma.financialKPIValue.findFirst({
      where: {
        corporateKpiId: input.corporateKpiId,
        corporateKpiInitiativeId: initiativeId,
        month
      }
    });
    if (existing) {
      await prisma.financialKPIValue.update({ where: { id: existing.id }, data: { value } });
      continue;
    }
    await prisma.financialKPIValue.create({
      data: {
        corporateKpiId: input.corporateKpiId,
        corporateKpiInitiativeId: initiativeId,
        month,
        value
      }
    });
  }
}
