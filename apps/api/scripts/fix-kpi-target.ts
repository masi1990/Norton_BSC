import { PrismaClient } from "@prisma/client";
import { rollupInitiativeTargetOutputs } from "../src/calculation.js";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.corporateKPI.findMany({
    where: {
      OR: [
        { specificObjective: { contains: "Compliance to Service Delivery", mode: "insensitive" } },
        { title: { contains: "Compliance to Service Delivery", mode: "insensitive" } },
        { srNo: "CP1" }
      ]
    },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });

  if (rows.length === 0) {
    console.log("No matching KPI found.");
    return;
  }

  for (const kpi of rows) {
    const initiativeTargets = kpi.initiatives.map((row) => Number(row.targetOutput ?? 0));
    const correctTarget = rollupInitiativeTargetOutputs(kpi.measure, initiativeTargets);
    console.log({
      id: kpi.id,
      no: kpi.no,
      srNo: kpi.srNo,
      measure: kpi.measure,
      before: kpi.targetOutput,
      after: correctTarget,
      initiatives: kpi.initiatives.map((row) => ({ title: row.title, targetOutput: row.targetOutput }))
    });

    if (kpi.targetOutput !== correctTarget) {
      await prisma.corporateKPI.update({
        where: { id: kpi.id },
        data: { targetOutput: correctTarget }
      });
      console.log(`Updated KPI ${kpi.id}: ${kpi.targetOutput} -> ${correctTarget}`);
    } else {
      console.log(`KPI ${kpi.id} already correct.`);
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
