/**
 * Backfill aggregationMode for existing corporate KPIs (additive; safe to re-run).
 * Financial canonical lines → SharedOutcome; all others stay IndependentWeighted unless already set.
 */
import { KpiAggregationMode } from "@prisma/client";
import { prisma } from "../src/prisma.js";

async function main() {
  const financial = await prisma.corporateKPI.updateMany({
    where: { useCanonicalFinancialValues: true },
    data: { aggregationMode: KpiAggregationMode.SharedOutcome }
  });

  const multiAssigneeNumber = await prisma.$queryRaw<
    Array<{ id: string; title: string; assignee_count: bigint }>
  >`
    SELECT ck.id, ck.title, COUNT(DISTINCT ik."userId") AS assignee_count
    FROM "CorporateKPI" ck
    JOIN "DepartmentKPICascaded" dk ON dk."corporateKpiId" = ck.id
    JOIN "IndividualKPICascaded" ik ON ik."departmentKpiId" = dk.id AND ik."isActive" = true
    WHERE ck.measure = 'Number'
      AND ck."useCanonicalFinancialValues" = false
      AND ck."aggregationMode" = 'IndependentWeighted'
    GROUP BY ck.id, ck.title
    HAVING COUNT(DISTINCT ik."userId") > 1
  `;

  console.log(`Updated ${financial.count} financial KPI(s) to SharedOutcome.`);
  if (multiAssigneeNumber.length > 0) {
    console.log("Multi-assignee Number KPIs still on IndependentWeighted — review manually:");
    for (const row of multiAssigneeNumber) {
      console.log(`  - ${row.title} (${row.id}) assignees=${row.assignee_count}`);
    }
  } else {
    console.log("No multi-assignee Number KPIs flagged for manual review.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
