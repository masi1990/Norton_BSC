import { prisma } from "./prisma.js";
import { rollupInitiativeTargets } from "./calculation.js";
import { syncFinancialKpiAggregationMode } from "./financialKpi.js";
import { materializeDepartmentKpiCascades } from "./kpiScope.js";
import type { Measure } from "#prisma";

/** Corporate KPI weight entered by admin; default 1 when missing, invalid, or legacy-inflated. */
export function resolveCorporateKpiWeight(input: number | undefined | null): number {
  const n = Number(input);
  if (!Number.isFinite(n) || n <= 0) return 1;
  // Legacy bug summed initiative sortOrder values into weight (often 100+).
  if (n > 100) return 1;
  return n;
}

/** Copy parent KPI weight to department cascade rows (initiatives do not roll up weight). */
export async function syncDepartmentCascadeWeightsFromCorporate(corporateKpiId: string): Promise<number | null> {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    select: { weight: true }
  });
  if (!corporate) return null;
  const weight = resolveCorporateKpiWeight(corporate.weight);
  if (weight !== corporate.weight) {
    await prisma.corporateKPI.update({
      where: { id: corporateKpiId },
      data: { weight }
    });
  }
  await prisma.departmentKPICascaded.updateMany({
    where: { corporateKpiId },
    data: { weight }
  });
  return weight;
}

export async function rollupCorporateKpiTargetOutputFromInitiatives(
  corporateKpiId: string
): Promise<number | null> {
  const [corporate, initiatives] = await Promise.all([
    prisma.corporateKPI.findUnique({
      where: { id: corporateKpiId },
      select: { measure: true }
    }),
    prisma.corporateKpiInitiative.findMany({
      where: { corporateKpiId },
      select: { targetOutput: true }
    })
  ]);
  if (!corporate || initiatives.length === 0) {
    return null;
  }
  const initiativeTargets = initiatives.map((row) => Math.max(0, Number(row.targetOutput || 0)));
  const rolledUpTargetOutput = rollupInitiativeTargets(corporate.measure as Measure, initiativeTargets);
  const roundedTargetOutput = Number(rolledUpTargetOutput.toFixed(4));
  await prisma.corporateKPI.update({
    where: { id: corporateKpiId },
    data: { targetOutput: roundedTargetOutput }
  });
  return roundedTargetOutput;
}

/** Run once after one or more initiative mutations (not once per initiative). */
export async function finalizeCorporateInitiativeCascades(corporateKpiId: string): Promise<{
  corporateWeight: number | null;
  rolledUpTargetOutput: number | null;
}> {
  const rolledUpTargetOutput = await rollupCorporateKpiTargetOutputFromInitiatives(corporateKpiId);
  await syncFinancialKpiAggregationMode(corporateKpiId);
  const corporateWeight = await syncDepartmentCascadeWeightsFromCorporate(corporateKpiId);
  await materializeDepartmentKpiCascades(corporateKpiId);
  return { corporateWeight, rolledUpTargetOutput };
}
