import { Measure, PrismaClient } from "@prisma/client";
import { rollupInitiativeTargetOutputs } from "../src/calculation.js";

const prisma = new PrismaClient();

async function main() {
  const kpis = await prisma.corporateKPI.findMany({
    where: { measure: Measure.Percentage },
    include: { initiatives: true }
  });

  let fixed = 0;
  for (const kpi of kpis) {
    if (kpi.initiatives.length === 0) continue;
    const correctTarget = rollupInitiativeTargetOutputs(
      kpi.measure,
      kpi.initiatives.map((row) => Number(row.targetOutput ?? 0))
    );
    if (kpi.targetOutput === correctTarget) continue;
    await prisma.corporateKPI.update({
      where: { id: kpi.id },
      data: { targetOutput: correctTarget }
    });
    console.log(
      `Fixed KPI #${kpi.no} (${kpi.srNo ?? "—"}): ${kpi.targetOutput} -> ${correctTarget} | ${kpi.specificObjective ?? kpi.title}`
    );
    fixed += 1;
  }
  console.log(`Done. Fixed ${fixed} percentage KPI(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
