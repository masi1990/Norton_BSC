import { Measure, Prisma, type Prisma as PrismaTypes } from "#prisma";
import { capPercentageMeasureValue, rollupInitiativeTargets } from "./calculation.js";
import { realInitiativesForCorporate } from "./kpiScope.js";
import { prisma } from "./prisma.js";
import { ensureCleanMigrationScorecard } from "./scorecardSnapshotSync.js";

const capPercentageTargetForMeasure = (measure: Measure, targetOutput: number): number =>
  measure === Measure.Percentage ? capPercentageMeasureValue(targetOutput) : targetOutput;

const TARGET_SUM_TOLERANCE = 0.0001;

export type MigrationKpiInitiativeItem = {
  sourceInitiativeId: string;
  title: string;
  sortOrder: number;
  priorTargetOutput: number;
};

export type MigrationKpiTargetInput = {
  sourceCorporateKpiId: string;
  targetOutput: number;
  initiativeTargets?: Array<{ sourceInitiativeId: string; targetOutput: number }>;
};

export type MigrationKpiListItem = {
  sourceCorporateKpiId: string;
  sourceNo: number;
  srNo: string | null;
  title: string;
  perspective: string;
  specificObjective: string;
  measure: string;
  targetOutput: number;
  weight: number;
  hasInitiatives: boolean;
  priorInitiativeTargetSum: number;
  initiatives: MigrationKpiInitiativeItem[];
  initiativeCount: number;
  departmentRowCount: number;
  individualAssignmentCount: number;
  assigneeNames: string[];
  parentCorporateKpiId: string | null;
  status: "available" | "migrated";
  targetCorporateKpiId: string | null;
  targetTargetOutput: number | null;
  targetWeight: number | null;
  needsTargetUpdate: boolean;
};

export type FiscalYearMigrationPreview = {
  sourceFiscalYearId: string;
  targetFiscalYearId: string;
  sourceYear: number;
  targetYear: number;
  sourceStrategicPeriod: MigrationStrategicPeriodInfo;
  targetStrategicPeriod: MigrationStrategicPeriodInfo;
  sameStrategicPeriod: boolean;
  kpis: MigrationKpiListItem[];
  corporateKpis: { toCreate: number; toSkip: number; skipped: Array<{ srNo: string | null; title: string; reason: string }> };
  initiatives: number;
  departmentRows: number;
  individualAssignments: number;
};

export type FiscalYearMigrationResult = FiscalYearMigrationPreview & {
  created: {
    corporateKpis: number;
    initiatives: number;
    departmentRows: number;
    individualAssignments: number;
  };
  migratedSourceIds: string[];
  skippedSourceIds: string[];
};

const corporateInclude = {
  applicableDepartments: true,
  responsibleUsers: { include: { user: { select: { name: true } } } },
  initiatives: {
    orderBy: { sortOrder: "asc" as const },
    include: { responsibleUsers: true }
  },
  risks: true,
  departmentKpis: {
    include: {
      individualKpis: {
        where: { isActive: true },
        include: { user: { select: { name: true } } }
      }
    }
  }
} satisfies Prisma.CorporateKPIInclude;

type SourceCorporateKpi = Prisma.CorporateKPIGetPayload<{ include: typeof corporateInclude }>;

type TargetKpiRow = {
  id: string;
  srNo: string | null;
  title: string;
  perspective: string;
  specificObjective: string;
  targetOutput: number;
  weight: number;
};

export function kpiMatchKey(kpi: { srNo: string | null; title: string; perspective: string; specificObjective: string }) {
  const sr = kpi.srNo?.trim();
  if (sr) return `sr:${sr}`;
  return `t:${kpi.title}|p:${kpi.perspective}|o:${kpi.specificObjective}`;
}

async function loadSourceKpis(sourceFiscalYearId: string): Promise<SourceCorporateKpi[]> {
  return prisma.corporateKPI.findMany({
    where: { fiscalYearId: sourceFiscalYearId },
    include: corporateInclude,
    orderBy: { no: "asc" }
  });
}

async function loadTargetKpisByMatchKey(targetFiscalYearId: string): Promise<Map<string, TargetKpiRow>> {
  const rows = await prisma.corporateKPI.findMany({
    where: { fiscalYearId: targetFiscalYearId },
    select: {
      id: true,
      srNo: true,
      title: true,
      perspective: true,
      specificObjective: true,
      targetOutput: true,
      weight: true
    }
  });
  return new Map(rows.map((row) => [kpiMatchKey(row), row]));
}

function assigneeNamesForCorp(corp: SourceCorporateKpi, sourceFiscalYearId: string): string[] {
  const names = new Set<string>();
  for (const dept of corp.departmentKpis) {
    for (const row of dept.individualKpis) {
      if (row.fiscalYearId === sourceFiscalYearId && row.isActive && row.user?.name) {
        names.add(row.user.name);
      }
    }
  }
  if (names.size === 0) {
    for (const row of corp.responsibleUsers ?? []) {
      if (row.isAssignee && row.user?.name) {
        names.add(row.user.name);
      }
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function rowCounts(corp: SourceCorporateKpi, sourceFiscalYearId: string) {
  let departmentRows = 0;
  let individualAssignments = 0;
  for (const dept of corp.departmentKpis) {
    departmentRows += 1;
    individualAssignments += dept.individualKpis.filter((row) => row.fiscalYearId === sourceFiscalYearId).length;
  }
  const assigneeNames = assigneeNamesForCorp(corp, sourceFiscalYearId);
  return {
    initiativeCount: corp.initiatives.length,
    departmentRows,
    individualAssignments,
    assigneeNames
  };
}

export function buildMigrationKpiList(
  sourceKpis: SourceCorporateKpi[],
  targetByKey: Map<string, TargetKpiRow>,
  sourceFiscalYearId: string
): MigrationKpiListItem[] {
  return sourceKpis.map((corp) => {
    const key = kpiMatchKey(corp);
    const target = targetByKey.get(key);
    const counts = rowCounts(corp, sourceFiscalYearId);
    const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
    const initiativeItems: MigrationKpiInitiativeItem[] = realInitiatives.map((initiative) => ({
      sourceInitiativeId: initiative.id,
      title: initiative.title,
      sortOrder: initiative.sortOrder,
      priorTargetOutput: initiative.targetOutput
    }));
    const priorInitiativeTargetSum = rollupInitiativeTargets(
      corp.measure,
      initiativeItems.map((row) => row.priorTargetOutput)
    );
    return {
      sourceCorporateKpiId: corp.id,
      sourceNo: corp.no,
      srNo: corp.srNo,
      title: corp.title,
      perspective: corp.perspective,
      specificObjective: corp.specificObjective,
      measure: corp.measure,
      targetOutput: corp.targetOutput,
      weight: corp.weight,
      hasInitiatives: initiativeItems.length > 0,
      priorInitiativeTargetSum,
      initiatives: initiativeItems,
      initiativeCount: initiativeItems.length,
      departmentRowCount: counts.departmentRows,
      individualAssignmentCount: counts.individualAssignments,
      assigneeNames: counts.assigneeNames,
      parentCorporateKpiId: corp.parentCorporateKpiId,
      status: target ? "migrated" : "available",
      targetCorporateKpiId: target?.id ?? null,
      targetTargetOutput: target?.targetOutput ?? null,
      targetWeight: target?.weight ?? null,
      needsTargetUpdate: target ? target.targetOutput === 0 : false
    };
  });
}

function countMigrationRows(kpis: MigrationKpiListItem[], selectedIds?: Set<string>) {
  let toCreate = 0;
  let toSkip = 0;
  const skipped: FiscalYearMigrationPreview["corporateKpis"]["skipped"] = [];
  let initiatives = 0;
  let departmentRows = 0;
  let individualAssignments = 0;

  for (const row of kpis) {
    if (selectedIds && !selectedIds.has(row.sourceCorporateKpiId)) continue;
    if (row.status === "migrated") {
      toSkip += 1;
      skipped.push({
        srNo: row.srNo,
        title: row.title,
        reason: "Already exists in target fiscal year"
      });
      continue;
    }
    toCreate += 1;
    initiatives += row.hasInitiatives ? row.initiatives.length : 0;
    departmentRows += row.departmentRowCount;
    individualAssignments += row.individualAssignmentCount;
  }

  return { toCreate, toSkip, skipped, initiatives, departmentRows, individualAssignments };
}

async function assertFiscalYears(sourceFiscalYearId: string, targetFiscalYearId: string) {
  if (sourceFiscalYearId === targetFiscalYearId) {
    throw new Error("Source and target fiscal years must be different.");
  }
  const [sourceFy, targetFy] = await Promise.all([
    prisma.fiscalYear.findUnique({
      where: { id: sourceFiscalYearId },
      include: { strategicPeriod: true }
    }),
    prisma.fiscalYear.findUnique({
      where: { id: targetFiscalYearId },
      include: { strategicPeriod: true }
    })
  ]);
  if (!sourceFy || !targetFy) {
    throw new Error("Source or target fiscal year not found.");
  }
  if (!sourceFy.strategicPeriod || !targetFy.strategicPeriod) {
    throw new Error("Each fiscal year must belong to a strategic period before migrating KPIs.");
  }
  if (sourceFy.strategicPeriodId !== targetFy.strategicPeriodId) {
    throw new Error(
      "KPI migration is only allowed between fiscal years in the same strategic period. " +
        "Each strategic period has its own corporate scorecard hierarchy — create KPIs on the corporate card for a new period instead."
    );
  }
  return { sourceFy, targetFy };
}

export function assertMigrationKpiTargets(
  sourceKpis: SourceCorporateKpi[],
  selectedSourceIds: string[],
  kpiTargets: MigrationKpiTargetInput[]
) {
  const sourceById = new Map(sourceKpis.map((row) => [row.id, row]));
  const targetBySourceId = new Map(kpiTargets.map((row) => [row.sourceCorporateKpiId, row]));

  for (const id of selectedSourceIds) {
    const corp = sourceById.get(id);
    const payload = targetBySourceId.get(id);
    if (!corp || !payload || !Number.isFinite(payload.targetOutput) || payload.targetOutput <= 0) {
      throw new Error("Enter a target output greater than zero for every selected KPI before migrating.");
    }

    const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
    if (realInitiatives.length === 0) continue;

    const initiativeTargets = payload.initiativeTargets ?? [];
    if (initiativeTargets.length !== realInitiatives.length) {
      throw new Error(
        `Enter a new target for each initiative on "${corp.title}" — initiative targets must roll up to the KPI target.`
      );
    }

    const initiativeValues: number[] = [];
    for (const initiative of realInitiatives) {
      const row = initiativeTargets.find((entry) => entry.sourceInitiativeId === initiative.id);
      if (!row || !Number.isFinite(row.targetOutput) || row.targetOutput <= 0) {
        throw new Error(
          `Enter a new target greater than zero for every initiative on "${corp.title}".`
        );
      }
      initiativeValues.push(row.targetOutput);
    }

    const initiativeRollup = rollupInitiativeTargets(corp.measure, initiativeValues);
    if (Math.abs(initiativeRollup - payload.targetOutput) > TARGET_SUM_TOLERANCE) {
      const rollupVerb = corp.measure === Measure.Percentage ? "average to" : "sum to";
      throw new Error(
        `Initiative targets on "${corp.title}" must ${rollupVerb} the KPI line target (${payload.targetOutput}).`
      );
    }
  }
}

/** Validates standalone KPI targets when initiative metadata is unavailable. */
export function assertMigrationTargetOutputs(
  selectedSourceIds: string[],
  targetOutputBySourceId: Map<string, number>
) {
  for (const id of selectedSourceIds) {
    const value = targetOutputBySourceId.get(id);
    if (value === undefined || !Number.isFinite(value) || value <= 0) {
      throw new Error("Enter a target output greater than zero for every selected KPI before migrating.");
    }
  }
}

function buildInitiativeTargetMap(kpiTargets: MigrationKpiTargetInput[]) {
  const byCorpId = new Map<string, Map<string, number>>();
  for (const row of kpiTargets) {
    if (!row.initiativeTargets?.length) continue;
    byCorpId.set(
      row.sourceCorporateKpiId,
      new Map(row.initiativeTargets.map((entry) => [entry.sourceInitiativeId, entry.targetOutput] as const))
    );
  }
  return byCorpId;
}

function resolveInitiativeMigrationTarget(
  corp: SourceCorporateKpi,
  initiative: SourceCorporateKpi["initiatives"][number],
  corpTargetOutput: number,
  initiativeTargetBySourceId: Map<string, number> | undefined
): number {
  const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
  if (realInitiatives.length === 0) {
    return corpTargetOutput;
  }
  if (!realInitiatives.some((row) => row.id === initiative.id)) {
    return 0;
  }
  return initiativeTargetBySourceId?.get(initiative.id) ?? 0;
}

export type MigrationStrategicPeriodInfo = {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
};

function periodInfo(row: { id: string; name: string; startYear: number; endYear: number }): MigrationStrategicPeriodInfo {
  return { id: row.id, name: row.name, startYear: row.startYear, endYear: row.endYear };
}

export async function previewFiscalYearKpiMigration(
  sourceFiscalYearId: string,
  targetFiscalYearId: string,
  selectedSourceIds?: string[]
): Promise<FiscalYearMigrationPreview> {
  const { sourceFy, targetFy } = await assertFiscalYears(sourceFiscalYearId, targetFiscalYearId);
  const sourceKpis = await loadSourceKpis(sourceFiscalYearId);
  const targetByKey = await loadTargetKpisByMatchKey(targetFiscalYearId);
  const kpis = buildMigrationKpiList(sourceKpis, targetByKey, sourceFiscalYearId);
  const selectedSet =
    selectedSourceIds && selectedSourceIds.length > 0 ? new Set(selectedSourceIds) : undefined;
  const counts = countMigrationRows(kpis, selectedSet);

  return {
    sourceFiscalYearId,
    targetFiscalYearId,
    sourceYear: sourceFy.year,
    targetYear: targetFy.year,
    sourceStrategicPeriod: periodInfo(sourceFy.strategicPeriod),
    targetStrategicPeriod: periodInfo(targetFy.strategicPeriod),
    sameStrategicPeriod: sourceFy.strategicPeriodId === targetFy.strategicPeriodId,
    kpis,
    corporateKpis: {
      toCreate: counts.toCreate,
      toSkip: counts.toSkip,
      skipped: counts.skipped
    },
    initiatives: counts.initiatives,
    departmentRows: counts.departmentRows,
    individualAssignments: counts.individualAssignments
  };
}

/** Resolve selected KPIs plus any programme parents not yet in the target year. */
export function resolveKpisToMigrate(
  sourceKpis: SourceCorporateKpi[],
  selectedSourceIds: string[],
  targetByKey: Map<string, TargetKpiRow>
): { toMigrate: SourceCorporateKpi[]; skippedSourceIds: string[] } {
  const byId = new Map(sourceKpis.map((row) => [row.id, row]));
  const migrateIds = new Set<string>();
  const skippedSourceIds: string[] = [];

  for (const id of selectedSourceIds) {
    const corp = byId.get(id);
    if (!corp) continue;
    if (targetByKey.has(kpiMatchKey(corp))) {
      skippedSourceIds.push(id);
      continue;
    }
    migrateIds.add(id);
    let parentId = corp.parentCorporateKpiId;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent) break;
      if (!targetByKey.has(kpiMatchKey(parent))) {
        migrateIds.add(parentId);
      }
      parentId = parent.parentCorporateKpiId;
    }
  }

  const toMigrate = sourceKpis.filter((row) => migrateIds.has(row.id));
  return { toMigrate, skippedSourceIds };
}

type MigrationCleanupClient = Pick<
  PrismaTypes.TransactionClient,
  | "financialKPIValue"
  | "departmentKPICascaded"
  | "standardsProjectProgress"
  | "standardsPublishedDocument"
  | "standardsStageEvent"
>;

/** Strip operational Do/Check/Act data that must never carry across fiscal years. */
async function ensureCleanMigratedCorporateLine(tx: MigrationCleanupClient, corporateKpiId: string) {
  await tx.financialKPIValue.deleteMany({ where: { corporateKpiId } });
}

async function ensureCleanMigratedDepartmentLine(tx: MigrationCleanupClient, departmentKpiId: string) {
  const projects = await tx.standardsProjectProgress.findMany({
    where: { departmentKpiId },
    select: { id: true }
  });
  if (projects.length > 0) {
    const progressIds = projects.map((row) => row.id);
    await tx.standardsPublishedDocument.deleteMany({ where: { progressId: { in: progressIds } } });
    await tx.standardsStageEvent.deleteMany({ where: { progressId: { in: progressIds } } });
    await tx.standardsProjectProgress.deleteMany({ where: { id: { in: progressIds } } });
  }
  await tx.departmentKPICascaded.update({
    where: { id: departmentKpiId },
    data: { standardsManualStageMonths: Prisma.DbNull }
  });
}

export async function migrateFiscalYearKpis(
  sourceFiscalYearId: string,
  targetFiscalYearId: string,
  sourceCorporateKpiIds: string[],
  kpiTargets: MigrationKpiTargetInput[]
): Promise<FiscalYearMigrationResult> {
  if (sourceCorporateKpiIds.length === 0) {
    throw new Error("Select at least one KPI to migrate.");
  }

  const { sourceFy, targetFy } = await assertFiscalYears(sourceFiscalYearId, targetFiscalYearId);
  const sourceKpis = await loadSourceKpis(sourceFiscalYearId);
  assertMigrationKpiTargets(sourceKpis, sourceCorporateKpiIds, kpiTargets);

  const targetOutputBySourceId = new Map(
    kpiTargets.map((row) => [row.sourceCorporateKpiId, row.targetOutput] as const)
  );
  const initiativeTargetByCorpId = buildInitiativeTargetMap(kpiTargets);
  const targetByKey = await loadTargetKpisByMatchKey(targetFiscalYearId);
  const { toMigrate, skippedSourceIds } = resolveKpisToMigrate(sourceKpis, sourceCorporateKpiIds, targetByKey);

  if (toMigrate.length === 0) {
    throw new Error("All selected KPIs already exist in the target fiscal year.");
  }

  const migrateIdSet = new Set(toMigrate.map((row) => row.id));
  const preview = await previewFiscalYearKpiMigration(
    sourceFiscalYearId,
    targetFiscalYearId,
    [...migrateIdSet]
  );

  let createdCorporate = 0;
  let createdInitiatives = 0;
  let createdDepartmentRows = 0;
  let createdIndividual = 0;
  const migratedSourceIds: string[] = [];

  const corpIdMap = new Map<string, string>();
  const initiativeIdMap = new Map<string, string>();

  await prisma.$transaction(async (tx) => {
    const pendingParentLinks: Array<{ newCorpId: string; oldParentCorpId: string }> = [];
    const existingKeys = new Set(targetByKey.keys());

    for (const corp of toMigrate) {
      const key = kpiMatchKey(corp);
      if (existingKeys.has(key)) {
        skippedSourceIds.push(corp.id);
        continue;
      }

      const corpTargetOutput = capPercentageTargetForMeasure(
        corp.measure,
        targetOutputBySourceId.get(corp.id) ?? 0
      );
      const initiativeTargetsForCorp = initiativeTargetByCorpId.get(corp.id);

      const newCorp = await tx.corporateKPI.create({
        data: {
          title: corp.title,
          srNo: corp.srNo,
          strategicObjective: corp.strategicObjective,
          specificObjective: corp.specificObjective,
          perspective: corp.perspective,
          measure: corp.measure,
          targetOutput: corpTargetOutput,
          weight: corp.weight,
          fiscalYearId: targetFiscalYearId,
          owningDepartmentId: corp.owningDepartmentId,
          applicabilityScope: corp.applicabilityScope,
          useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
          aggregationMode: corp.aggregationMode,
          isStandardsKpi: corp.isStandardsKpi,
          standardsKpiKind: corp.standardsKpiKind,
          technicalCommitteeId: corp.technicalCommitteeId,
          programmeScope: corp.programmeScope,
          ownerUserId: corp.ownerUserId,
          supervisorUserId: corp.supervisorUserId
        }
      });
      corpIdMap.set(corp.id, newCorp.id);
      existingKeys.add(key);
      migratedSourceIds.push(corp.id);
      createdCorporate += 1;

      if (corp.parentCorporateKpiId) {
        pendingParentLinks.push({ newCorpId: newCorp.id, oldParentCorpId: corp.parentCorporateKpiId });
      }

      if (corp.applicableDepartments.length > 0) {
        await tx.corporateKpiApplicableDepartment.createMany({
          data: corp.applicableDepartments.map((row) => ({
            corporateKpiId: newCorp.id,
            departmentId: row.departmentId
          })),
          skipDuplicates: true
        });
      }

      if (corp.responsibleUsers.length > 0) {
        await tx.corporateKpiResponsibleUser.createMany({
          data: corp.responsibleUsers.map((row) => ({
            corporateKpiId: newCorp.id,
            userId: row.userId,
            isAssignee: row.isAssignee
          })),
          skipDuplicates: true
        });
      }

      if (corp.risks.length > 0) {
        await tx.corporateKpiRisk.createMany({
          data: corp.risks.map((risk) => ({
            corporateKpiId: newCorp.id,
            title: risk.title,
            details: risk.details,
            sortOrder: risk.sortOrder
          }))
        });
      }

      for (const initiative of corp.initiatives) {
        const initiativeTarget = capPercentageTargetForMeasure(
          corp.measure,
          resolveInitiativeMigrationTarget(corp, initiative, corpTargetOutput, initiativeTargetsForCorp)
        );
        const newInitiative = await tx.corporateKpiInitiative.create({
          data: {
            corporateKpiId: newCorp.id,
            title: initiative.title,
            details: initiative.details,
            targetOutput: initiativeTarget,
            departmentId: initiative.departmentId,
            technicalCommitteeId: initiative.technicalCommitteeId,
            sortOrder: initiative.sortOrder,
            ownerUserId: initiative.ownerUserId,
            supervisorUserId: initiative.supervisorUserId
          }
        });
        initiativeIdMap.set(initiative.id, newInitiative.id);
        createdInitiatives += 1;

        if (initiative.responsibleUsers.length > 0) {
          await tx.corporateKpiInitiativeResponsibleUser.createMany({
            data: initiative.responsibleUsers.map((row) => ({
              corporateKpiInitiativeId: newInitiative.id,
              userId: row.userId,
              isAssignee: row.isAssignee
            })),
            skipDuplicates: true
          });
        }
      }

      await ensureCleanMigratedCorporateLine(tx, newCorp.id);
    }

    for (const link of pendingParentLinks) {
      const newParentId = corpIdMap.get(link.oldParentCorpId);
      if (!newParentId) {
        const parentInTarget = sourceKpis.find((row) => row.id === link.oldParentCorpId);
        if (parentInTarget) {
          const existingParent = targetByKey.get(kpiMatchKey(parentInTarget));
          if (existingParent) {
            await tx.corporateKPI.update({
              where: { id: link.newCorpId },
              data: { parentCorporateKpiId: existingParent.id }
            });
          }
        }
        continue;
      }
      await tx.corporateKPI.update({
        where: { id: link.newCorpId },
        data: { parentCorporateKpiId: newParentId }
      });
    }

    for (const corp of toMigrate) {
      const newCorpId = corpIdMap.get(corp.id);
      if (!newCorpId) continue;

      const corpTargetOutput = capPercentageTargetForMeasure(
        corp.measure,
        targetOutputBySourceId.get(corp.id) ?? 0
      );
      const initiativeTargetsForCorp = initiativeTargetByCorpId.get(corp.id);

      for (const dept of corp.departmentKpis) {
        const newInitiativeId = initiativeIdMap.get(dept.corporateKpiInitiativeId);
        if (!newInitiativeId) continue;

        const sourceInitiative = corp.initiatives.find((row) => row.id === dept.corporateKpiInitiativeId);
        const deptTargetOutput = sourceInitiative
          ? capPercentageTargetForMeasure(
              corp.measure,
              resolveInitiativeMigrationTarget(
                corp,
                sourceInitiative,
                corpTargetOutput,
                initiativeTargetsForCorp
              )
            )
          : 0;

        const newDept = await tx.departmentKPICascaded.create({
          data: {
            corporateKpiId: newCorpId,
            departmentId: dept.departmentId,
            corporateKpiInitiativeId: newInitiativeId,
            targetOutput: deptTargetOutput,
            weight: dept.weight
          }
        });
        createdDepartmentRows += 1;
        await ensureCleanMigratedDepartmentLine(tx, newDept.id);

        for (const assignment of dept.individualKpis) {
          if (assignment.fiscalYearId !== sourceFiscalYearId) continue;

          const existingAssignment = await tx.individualKPICascaded.findUnique({
            where: {
              departmentKpiId_userId_fiscalYearId: {
                departmentKpiId: newDept.id,
                userId: assignment.userId,
                fiscalYearId: targetFiscalYearId
              }
            }
          });
          if (existingAssignment) continue;

          const newAssignment = await tx.individualKPICascaded.create({
            data: {
              departmentKpiId: newDept.id,
              userId: assignment.userId,
              fiscalYearId: targetFiscalYearId,
              targetOutput: deptTargetOutput,
              weight: assignment.weight,
              isProcessOwner: assignment.isProcessOwner,
              reviewingManagerUserId: assignment.reviewingManagerUserId,
              isActive: true
            }
          });
          createdIndividual += 1;

          await ensureCleanMigrationScorecard(tx, {
            individualKpiId: newAssignment.id,
            targetOutput: newAssignment.targetOutput,
            weight: newAssignment.weight
          });
        }
      }
    }
  });

  const refreshed = await previewFiscalYearKpiMigration(sourceFiscalYearId, targetFiscalYearId);

  return {
    ...refreshed,
    sourceYear: sourceFy.year,
    targetYear: targetFy.year,
    created: {
      corporateKpis: createdCorporate,
      initiatives: createdInitiatives,
      departmentRows: createdDepartmentRows,
      individualAssignments: createdIndividual
    },
    migratedSourceIds,
    skippedSourceIds: [...new Set(skippedSourceIds)]
  };
}
