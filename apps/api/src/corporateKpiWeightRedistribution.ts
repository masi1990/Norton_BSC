import type { BalancedScorecardPerspective } from "#prisma";
import { prisma } from "./prisma.js";
import { syncDepartmentCascadeWeightsFromCorporate } from "./corporateInitiativeCascade.js";
import { computeEvenCorporateKpiWeights } from "./perspectiveWeightDistribution.js";

const WEIGHT_EPS = 0.0001;

export async function redistributeCorporateKpiWeightsEvenly(fiscalYearId: string): Promise<{
  updatedCount: number;
  totalWeight: number;
}> {
  const kpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    select: { id: true, perspective: true, weight: true },
    // Stable order so largest-remainder / last-row rounding is idempotent across runs.
    orderBy: [{ perspective: "asc" }, { id: "asc" }]
  });

  const rows = kpis.map((k) => ({
    id: k.id,
    perspective: k.perspective as BalancedScorecardPerspective,
    weight: Number(k.weight || 0)
  }));

  const byId = computeEvenCorporateKpiWeights(rows);
  let updatedCount = 0;

  for (const kpi of kpis) {
    const next = byId[kpi.id];
    if (next === undefined) continue;
    if (Math.abs(Number(kpi.weight) - next) <= WEIGHT_EPS) continue;
    await prisma.corporateKPI.update({
      where: { id: kpi.id },
      data: { weight: next }
    });
    await syncDepartmentCascadeWeightsFromCorporate(kpi.id);
    updatedCount += 1;
  }

  const totalWeight = Object.values(byId).reduce((sum, w) => sum + w, 0);
  return { updatedCount, totalWeight };
}
