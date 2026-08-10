import { KpiAggregationMode, Measure, type Prisma } from "#prisma";
import { realInitiativesForCorporate } from "./kpiScope.js";
import { prisma } from "./prisma.js";
import { combineMonthSeries } from "./sharedKpiPerformance.js";

type FinancialKpiClient = Pick<
  Prisma.TransactionClient,
  "corporateKPI" | "corporateKpiInitiative" | "financialKPIValue"
>;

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
  client?: FinancialKpiClient;
}): Promise<number[]> {
  const db = input.client ?? prisma;
  const fvs = await db.financialKPIValue.findMany({
    where: {
      corporateKpiId: input.corporateKpiId,
      corporateKpiInitiativeId: input.corporateKpiInitiativeId ?? null
    },
    select: { month: true, value: true }
  });
  return normalizeFinancialMonthRows(fvs);
}

/** Parent KPI with budget-line initiatives: sum each initiative's canonical months. */
export async function loadCanonicalFinancialMonthsForCorporateKpi(
  corporateKpiId: string,
  client?: FinancialKpiClient
): Promise<number[]> {
  const db = client ?? prisma;
  const corp = await db.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corp) {
    return Array(12).fill(0);
  }
  const initiatives = realInitiativesForCorporate(corp, corp.initiatives);
  if (initiatives.length === 0) {
    return loadCanonicalFinancialMonths({ corporateKpiId, corporateKpiInitiativeId: null, client: db });
  }
  const series = await Promise.all(
    initiatives.map((initiative) =>
      loadCanonicalFinancialMonths({
        corporateKpiId,
        corporateKpiInitiativeId: initiative.id,
        client: db
      })
    )
  );
  return combineMonthSeries(
    series,
    (corp.measure as Measure) ?? Measure.Currency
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
  client?: FinancialKpiClient;
}): Promise<void> {
  const db = input.client ?? prisma;
  const initiativeId = input.corporateKpiInitiativeId ?? null;
  if (initiativeId) {
    const initiative = await db.corporateKpiInitiative.findFirst({
      where: { id: initiativeId, corporateKpiId: input.corporateKpiId }
    });
    if (!initiative) {
      throw new Error("Initiative not found on this corporate KPI");
    }
  }
  for (const { month, value } of input.values) {
    const existing = await db.financialKPIValue.findFirst({
      where: {
        corporateKpiId: input.corporateKpiId,
        corporateKpiInitiativeId: initiativeId,
        month
      }
    });
    if (existing) {
      await db.financialKPIValue.update({ where: { id: existing.id }, data: { value } });
      continue;
    }
    await db.financialKPIValue.create({
      data: {
        corporateKpiId: input.corporateKpiId,
        corporateKpiInitiativeId: initiativeId,
        month,
        value
      }
    });
  }
}
