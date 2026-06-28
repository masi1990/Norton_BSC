import { prisma } from "./prisma.js";
import { normalizeAppRole, isCeoRole } from "./app-roles.js";
import {
  listDepartmentIdsForAll,
  realInitiativesForCorporate,
  resolveDepartmentsForCascade,
  ensureLineInitiativeForCorporateKpi
} from "./kpiScope.js";
import { designateStandardsProcessOwnerForAssignment } from "./standardsKpi.js";
import { syncProcessOwnerForDepartmentLine } from "./kpiResponsibility.js";
import { redistributePerspectiveWeights } from "./perspectiveWeightDistribution.js";

/**
 * Materializes every corporate KPI line on a CEO's individual card for the fiscal year.
 * Auto-distributes weights 15/15/60/10 by perspective on first create; never overwrites
 * user-saved weights (> 0) on subsequent runs.
 */
export async function ensureCeoIndividualCascades(userId: string, fiscalYearId: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true }
  });
  if (!user || !isCeoRole(normalizeAppRole(user.role.name))) return 0;

  const corporateKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      applicableDepartments: true,
      initiatives: { orderBy: { sortOrder: "asc" } }
    },
    orderBy: { no: "asc" }
  });

  const weightByKpiId = redistributePerspectiveWeights(
    corporateKpis.map((k) => ({ id: k.id, perspective: k.perspective, weight: k.weight }))
  );

  const allDeptIds = await listDepartmentIdsForAll();
  let touched = 0;

  for (const corp of corporateKpis) {
    const deptIdsInScope = resolveDepartmentsForCascade(
      corp.applicabilityScope,
      corp.applicableDepartments.map((d) => d.departmentId),
      allDeptIds
    );
    const departmentId = corp.owningDepartmentId ?? deptIdsInScope[0];
    if (!departmentId) continue;

    const corpWeight = weightByKpiId[corp.id] ?? corp.weight;
    const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
    const initiativeRows: Array<{
      id: string;
      targetOutput: number;
      technicalCommitteeId: string | null;
      ownerUserId: string | null;
    }> = [];

    if (realInitiatives.length > 0) {
      for (const initiative of realInitiatives) {
        initiativeRows.push({
          id: initiative.id,
          targetOutput: Number(initiative.targetOutput ?? 0),
          technicalCommitteeId: initiative.technicalCommitteeId,
          ownerUserId: initiative.ownerUserId ?? corp.ownerUserId
        });
      }
    } else {
      let lineInitiative = corp.initiatives[0];
      if (!lineInitiative) {
        const ensured = await ensureLineInitiativeForCorporateKpi(corp.id);
        if (!ensured) continue;
        lineInitiative = ensured;
      }
      initiativeRows.push({
        id: lineInitiative.id,
        targetOutput: Number(lineInitiative.targetOutput ?? corp.targetOutput ?? 0),
        technicalCommitteeId: lineInitiative.technicalCommitteeId,
        ownerUserId: corp.ownerUserId
      });
    }

    const initiativeCount = initiativeRows.length;
    for (const initiative of initiativeRows) {
      const lineWeight =
        initiativeCount > 0 ? Number((corpWeight / initiativeCount).toFixed(4)) : corpWeight;
      const initiativeTarget = initiative.targetOutput;

      const departmentKpi = await prisma.departmentKPICascaded.upsert({
        where: {
          corporateKpiId_departmentId_corporateKpiInitiativeId: {
            corporateKpiId: corp.id,
            departmentId,
            corporateKpiInitiativeId: initiative.id
          }
        },
        create: {
          corporateKpiId: corp.id,
          departmentId,
          corporateKpiInitiativeId: initiative.id,
          targetOutput: initiativeTarget,
          weight: corp.weight
        },
        update: { targetOutput: initiativeTarget }
      });

      const lineOwnerUserId = initiative.ownerUserId;
      const existing = await prisma.individualKPICascaded.findUnique({
        where: {
          departmentKpiId_userId_fiscalYearId: {
            departmentKpiId: departmentKpi.id,
            userId,
            fiscalYearId
          }
        }
      });

      const assignment = await prisma.individualKPICascaded.upsert({
        where: {
          departmentKpiId_userId_fiscalYearId: {
            departmentKpiId: departmentKpi.id,
            userId,
            fiscalYearId
          }
        },
        create: {
          departmentKpiId: departmentKpi.id,
          userId,
          fiscalYearId,
          targetOutput: initiativeTarget,
          weight: lineWeight,
          isProcessOwner: false
        },
        update: {
          isActive: true,
          isProcessOwner: false,
          ...(existing && existing.weight === 0 ? { weight: lineWeight } : {})
        }
      });

      await syncProcessOwnerForDepartmentLine(departmentKpi.id, fiscalYearId, lineOwnerUserId);

      await prisma.individualScorecardSelfAssessment.upsert({
        where: { individualKpiId: assignment.id },
        create: {
          individualKpiId: assignment.id,
          targetOutput: assignment.targetOutput,
          weight: assignment.weight
        },
        update: {
          targetOutput: assignment.targetOutput,
          ...(existing && existing.weight === 0 ? { weight: lineWeight } : {})
        }
      });

      await designateStandardsProcessOwnerForAssignment({
        departmentKpiId: departmentKpi.id,
        fiscalYearId,
        assignmentId: assignment.id,
        userId,
        technicalCommitteeId: initiative.technicalCommitteeId,
        isStandardsKpi: corp.isStandardsKpi,
        aggregationMode: corp.aggregationMode
      });

      touched += 1;
    }
  }

  return touched;
}
