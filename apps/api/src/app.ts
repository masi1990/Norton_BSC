import "express-async-errors";
import path from "node:path";
import express, { type Request } from "express";
import cors from "cors";
import { KpiApplicabilityScope, KpiAggregationMode, Measure, Prisma, ScorecardStatus, StaffScorecardTier, StandardsKpiKind, StandardsStage, StandardsStudyStatus, FundingPartner, type IndividualScorecardSelfAssessment } from "#prisma";
import { ZodError, z } from "zod";
import { prisma } from "./prisma.js";
import {
  ADMIN_ONLY_ROLES,
  CREATOR_ROLES,
  EMPLOYEE_OR_ADMIN_ROLES,
  CEO_OR_MANAGER_ROLES,
  MANAGER_PLUS_ROLES,
  STANDARD_APP_ROLES,
  isCeoRole,
  normalizeAppRole
} from "./app-roles.js";
import { withUserContext, requireRole, requireUser, normalizeRoleName, findUserByEmail, blockWritesForInactiveUsers, serializeAuthUserPublic } from "./auth.js";
import {
  assertScorecardOwnerActiveForProcessing,
  assertUserActiveForProcessing,
  activeStatusByUserIds,
  findAuthMeUser,
  findRefUserById,
  listActiveUserOptions,
  listRefUsers,
  serializeAuthMeUser,
  serializeRefUser,
  serializeUserOption,
  type RefUserRow
} from "./userAccount.js";
import {
  resolveCorporateAggregationMode,
  validateReportingManagerAssignment,
  validateReviewingManagerAssignment
} from "./kpiAggregationMode.js";
import {
  loadCanonicalFinancialMonths,
  normalizeFinancialMonthRows,
  syncFinancialKpiAggregationMode
} from "./financialKpi.js";
import { mirrorOfficialMonthsToFinancialSsot } from "./financialMonthsSync.js";
import {
  designateStandardsProcessOwnerForAssignment,
  enrichInitiativeResponsibleUserIds,
  ensureStandardsProcessOwnerForUserAssignments,
  resolveStandardsLineTcManagerUserId,
  validateStandardsInitiativeConfig,
  validateStandardsKpiConfig,
  validateTechnicalCommitteeManager
} from "./standardsKpi.js";
import {
  findTechnicalCommitteeCodeConflict,
  normalizeTechnicalCommitteeCode
} from "./technicalCommitteeRef.js";
import {
  assertStandardsLineEditor,
  loadStandardsTcLineContext,
  buildTcLineMonthlyMatrices,
  canUserEditStandardsRegister,
  resolveStandardsLineTechnicalCommittee,
  saveStandardsTcLineProgress,
  syncDepartmentLineScorecardsFromStandardsRegister,
  type StandardsTcLineProject
} from "./standardsSync.js";
import {
  corporateKpiInclude,
  corporateKpiInitiativeInclude
} from "./prismaIncludes.js";
import {
  deleteStandardsPublishedDocument,
  loadStandardsProjectForEditor,
  upsertStandardsPublishedDocument
} from "./standardsDocuments.js";
import { buildStandardsPipelineReport } from "./standardsPipelineReport.js";
import { buildFinancialCanonicalReport } from "./financialCanonicalReport.js";
import {
  repairStandardsSsotDrift,
  runScorecardSsotReconciliation
} from "./scorecardReconciliation.js";
import { runGlobalPerformanceSync } from "./performanceGlobalSync.js";
import { GlobalPerformanceSyncAlreadyRunningError, lockScorecardForUpdate } from "./scorecardLock.js";
import { syncAssignmentSnapshotsToScorecards, ensureScorecardSnapshotForAssignment, applyPlanWeightToScorecards } from "./scorecardSnapshotSync.js";
import {
  migrateFiscalYearKpis,
  previewFiscalYearKpiMigration
} from "./fiscalYearKpiMigration.js";
import {
  buildModeratedMonthsFromPatch,
  patchModeratedScorecardMonths,
  patchSelfScorecardMonths
} from "./scorecardPatch.js";
import {
  alignAssigneeToProcessOwnerMonths,
  scorecardMonthsReadOnly,
  isSharedOutcomeLine,
  resolveLineOwnerUserId,
  rollupDepartmentKpiMonths,
  shouldSyncMonthsToCoAssignees,
  validateTargetPartition
} from "./sharedKpiPerformance.js";
import {
  assigneeUserIdsFromCorp,
  assigneeUserIdsFromInitiative,
  corporateKpiTeamMembershipWhere,
  listManagerSupervisedKpiLines,
  lineResponsibilityDto,
  type LineResponsibilityDto,
  materializeUserIdsForCorporate,
  materializeUserIdsForInitiative,
  normalizeKpiTeamInput,
  resolveEffectiveSupervisorUserId,
  resolveLineSupervisorUserId,
  syncCorporateKpiAssignees,
  syncInitiativeAssignees,
  syncProcessOwnerForDepartmentLine,
  teamUserIdsForCascade,
  teamWithPersistedSupervisor,
  userIsOnInitiativeTeam,
  userIsOnStandaloneCorpTeam,
  validateKpiTeam,
  type NormalizedKpiTeam
} from "./kpiResponsibility.js";
import { writeAudit } from "./audit.js";
import { signAccessToken, signPasswordResetToken, verifyPasswordResetToken } from "./token.js";
import { normalizeEmail, buildPasswordResetUrl, sendPasswordResetEmail, sendActPerformanceDecisionEmail } from "./email.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  calculateScorecard,
  capPercentageMeasureValue,
  deriveKriBand,
  deriveTargetProximityWarning,
  MAX_PERCENTAGE_MEASURE_VALUE,
  rollupInitiativeTargets
} from "./calculation.js";
import {
  loadScorecardWithOwner,
  staffMayAccessScorecard,
  staffMayEditScorecardEvidence
} from "./scorecard-access.js";
import { TIER_PERSPECTIVE_WEIGHTS, validatePerspectiveAssignmentWeights, activePerspectivesFromRows, validateWeightDistributionHardLimits } from "./staffTierPolicy.js";
import { balanceIndividualAssignmentWeights, maybeBalanceIndividualAssignmentWeights } from "./individualAssignmentWeightBalance.js";
import { syncIndividualTargetsFromCorporateKpi } from "./corporateTargetCascade.js";
import {
  finalizeCorporateInitiativeCascades,
  rollupCorporateKpiTargetOutputFromInitiatives
} from "./corporateInitiativeCascade.js";
import { redistributeCorporateKpiWeightsEvenly } from "./corporateKpiWeightRedistribution.js";
import { sumWeightsByPerspective, totalLineWeight, effectiveSelfWeight } from "./scorecardWeights.js";
import {
  corporateKpiAppliesToDepartment,
  corporateKpiHasRecordedPerformance,
  deleteCorporateKpiCascadeRecords,
  deleteInitiativeCascadeRecords,
  ensureLineInitiativeForCorporateKpi,
  dedupeCorporateKpiLineInitiatives,
  listDepartmentIdsForAll,
  materializeDepartmentKpiCascades,
  resolveDepartmentsForCascade
} from "./kpiScope.js";
import {
  assertEvidenceOwner,
  loadCorporateInitiativeEvidence,
  loadKpiLineEvidence,
  resolveDepartmentKpiId,
  userMayAccessKpiLine
} from "./kpiLineEvidence.js";
import { loadCorporateScorecardGrid, loadDepartmentScorecardGrid, loadIndividualScorecardGrid } from "./scorecardGrid.js";
import { reconcileDraftPlanWeights } from "./planWeightSync.js";
import { ensureCeoIndividualCascades } from "./ceoCascade.js";
import {
  achievementTargetFromAssignment,
  computeScorecardMetrics,
  effectiveModeratedWeight,
  monthsToUpdateData,
  officialScorecardSnapshot,
  recalculateScorecardRow,
  ScorecardLockedError,
  ScorecardVersionConflictError,
  scorecardToModeratedMonths,
  scorecardToMonths,
  type PerformanceSignal
} from "./sharedKpiPerformance.js";
import {
  deleteEvidenceFileFromUrl,
  readEvidenceFile,
  saveEvidenceFile
} from "./evidenceStorage.js";
import { ensureViewerScorecardForKpiLine } from "./scorecardEnsure.js";
import {
  BSC_PERSPECTIVES,
  buildQuadrantTotalsReport,
  type BscPerspective,
  type QuadrantViewKey
} from "./quadrantTotalsReport.js";
import {
  isManagerPlusRole,
  listPreliminaryReviews,
  loadReviewWithRelations,
  serializePreliminaryReview,
  viewerMaySeeReview
} from "./preliminaryReviews.js";
import {
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  notificationSummaryForUser,
  notifyIndividualCardCeoApproved,
  notifyIndividualCardManagerApproved,
  notifyIndividualCardReturnedForAmendments,
  notifyIndividualCardSigned,
  notifyCorporateCardSigned,
  notifyCorporateCardReturnedForAmendments,
  notifyCorporateCardManagerApproved,
  notifyCorporateCardCeoApproved,
  notifyActPerformanceCeoApproved,
  notifyActPerformanceManagerSubmitted,
  notifyActPerformanceReturnedForAmendments,
  notifyReviewComment,
  notifyReviewCreated,
  notifyReviewStatusChanged,
  notifyReviewUpdated,
  notifyScorecardStatusTransition,
  notifyStandardsProgressUpdated
} from "./notifications.js";
import {
  listIndividualCardSignaturesForReview,
  loadIndividualCardSignature,
  loadIndividualCardSignatureById,
  clearAmendmentCycleFields,
  resetIndividualCardSignatureForResubmit,
  returnIndividualCardForAmendments,
  employeeSignWasReturned,
  amendmentRequesterUserId,
  hasAmendmentCycleBeenAddressed,
  individualCardSignatureInclude,
  isSignableCardStatus,
  resolveStatusAfterEmployeeSign,
  serializeIndividualCardSignature,
  viewerMayAccessSignature
} from "./individualCardSignatures.js";
import {
  corporateAmendmentRequesterUserId,
  corporateCardSignatureInclude,
  corporateSignWasReturned,
  clearAmendmentCycleFields as clearCorporateAmendmentCycleFields,
  listCorporateCardSignaturesForReview,
  loadCorporateCardSignature,
  loadCorporateCardSignatureById,
  resetCorporateCardSignatureForResubmit,
  resolveStatusAfterCorporateSign,
  returnCorporateCardForAmendments,
  serializeCorporateCardSignature,
  viewerMayAccessCorporateSignature
} from "./corporateCardSignatures.js";
import { signatureScopeFromReviewPhase } from "./signatureScope.js";
import {
  ceoAdoptActDecisions,
  ceoReturnActDecisionsForAmendments,
  decisionTypeLabel,
  isHiddenFromActPerformanceDecisions,
  listActPerformanceDecisions,
  loadAdoptedActScorecard,
  serializeActPerformanceDecision,
  submitManagerActDecision
} from "./actPerformanceDecisions.js";

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "6mb" }));
app.use(withUserContext);
app.use(blockWritesForInactiveUsers);

const requireAdmin = requireRole([...ADMIN_ONLY_ROLES]);
const requireManagerPlus = requireRole([...MANAGER_PLUS_ROLES]);
const requireCeoOrManager = requireRole([...CEO_OR_MANAGER_ROLES]);
const requireEmployeeOrAdmin = requireRole([...EMPLOYEE_OR_ADMIN_ROLES]);

const strategicPeriodSchema = z
  .object({
    name: z.string().min(1),
    startYear: z.number().int().positive(),
    endYear: z.number().int().positive(),
    startMonth: z.number().int().min(1).max(12).default(7),
    endMonth: z.number().int().min(1).max(12).default(6),
    isActive: z.boolean().optional()
  })
  .refine((value) => value.endYear >= value.startYear, {
    message: "End year must be greater than or equal to start year",
    path: ["endYear"]
  });

const strategicPeriodPatchSchema = z
  .object({
    name: z.string().min(1).optional(),
    startYear: z.number().int().positive().optional(),
    endYear: z.number().int().positive().optional(),
    startMonth: z.number().int().min(1).max(12).optional(),
    endMonth: z.number().int().min(1).max(12).optional(),
    isActive: z.boolean().optional()
  })
  .refine(
    (v) => {
      if (v.startYear === undefined || v.endYear === undefined) return true;
      return v.endYear >= v.startYear;
    },
    { message: "End year must be greater than or equal to start year", path: ["endYear"] }
  );

const fiscalYearSchema = z.object({
  year: z.number().int().positive(),
  startMonth: z.number().int().min(1).max(12).optional(),
  endMonth: z.number().int().min(1).max(12).optional(),
  strategicPeriodId: z.string().min(1).optional(),
  goal: z.string().min(1).optional(),
  strategicObjective: z.string().min(1).optional(),
  strategicOutcome: z.string().min(1).optional(),
  keyStrategicAction: z.string().min(1).optional(),
  kpi: z.string().min(1).optional(),
  isActive: z.boolean().optional()
});

const goalSchema = z.object({
  title: z.string().min(1),
  strategicPeriodId: z.string().min(1),
  fiscalYearId: z.string().min(1)
});

const strategicObjectiveSchema = z.object({
  title: z.string().min(1),
  goalId: z.string().min(1)
});

const strategicOutcomeSchema = z.object({
  title: z.string().min(1),
  strategicObjectiveId: z.string().min(1)
});

const keyStrategicActionSchema = z.object({
  title: z.string().min(1),
  strategicOutcomeId: z.string().min(1)
});

const strategicKpiSchema = z.object({
  title: z.string().min(1),
  timeframe: z.string().min(1).optional(),
  keyStrategicActionId: z.string().min(1),
  fiscalYearId: z.string().min(1),
  /** When set, nests this KPI under another StrategicKPI (i.e. a child KPI under a "Specific activity"). */
  parentStrategicKpiId: z.string().min(1).optional()
});

const STRATEGIC_PERIOD_LENGTH_YEARS = 5;
const HIERARCHY_ROLES_SEE_INACTIVE = new Set<string>([...CREATOR_ROLES]);

const includeAllHierarchyRows = (req: Request, userRole: string | undefined) => {
  const all = (Array.isArray(req.query.all) ? req.query.all[0] : req.query.all) as string | undefined;
  const inc = (Array.isArray(req.query.includeInactive) ? req.query.includeInactive[0] : req.query.includeInactive) as
    | string
    | undefined;
  const want = all === "1" || inc === "1";
  return want && HIERARCHY_ROLES_SEE_INACTIVE.has(normalizeRoleName(userRole ?? ""));
};

const activeFiscalYearLineWhere: Prisma.FiscalYearWhereInput = {
  isActive: true,
  strategicPeriod: { isActive: true }
};

const activeStrategyGoalWhere: Prisma.GoalWhereInput = { fiscalYear: activeFiscalYearLineWhere };

const enforceSingleActiveFiscalYear = async (activeId: string) => {
  await prisma.fiscalYear.updateMany({
    where: { id: { not: activeId }, isActive: true },
    data: { isActive: false }
  });
};

const enforceSingleActiveStrategicPeriod = async (activeId: string) => {
  await prisma.strategicPeriod.updateMany({
    where: { id: { not: activeId }, isActive: true },
    data: { isActive: false }
  });
};

const pad2 = (value: number) => String(value).padStart(2, "0");

const toFiscalYearWindow = (year: number, startMonth: number, endMonth: number) => {
  const endYear = endMonth >= startMonth ? year : year + 1;
  const endDate = new Date(Date.UTC(endYear, endMonth, 0));
  return {
    startDate: `${year}-${pad2(startMonth)}-01`,
    endDate: `${endYear}-${pad2(endMonth)}-${pad2(endDate.getUTCDate())}`
  };
};

const enrichFiscalYear = <T extends { year: number; startMonth: number; endMonth: number }>(fiscalYear: T) => ({
  ...fiscalYear,
  ...toFiscalYearWindow(fiscalYear.year, fiscalYear.startMonth, fiscalYear.endMonth)
});

const requireFiscalYearActiveForKpis = async (fiscalYearId: string) => {
  const row = await prisma.fiscalYear.findUnique({
    where: { id: fiscalYearId },
    include: { strategicPeriod: true }
  });
  if (!row) {
    return { ok: false as const, status: 404, error: "Fiscal year not found" as const };
  }
  if (!row.isActive || !row.strategicPeriod.isActive) {
    return {
      ok: false as const,
      status: 400,
      error: "Fiscal year is inactive or its strategic period is inactive" as const
    };
  }
  return { ok: true as const, row };
};

const validateGoalStrategicPeriodAndFiscalYear = async (strategicPeriodId: string, fiscalYearId: string) => {
  const fiscalYear = await prisma.fiscalYear.findUnique({
    where: { id: fiscalYearId },
    include: { strategicPeriod: true }
  });
  if (!fiscalYear) {
    return { ok: false as const, status: 404, error: "Fiscal year not found" };
  }
  if (fiscalYear.strategicPeriodId !== strategicPeriodId) {
    return {
      ok: false as const,
      status: 400,
      error: "Fiscal year must belong to the selected strategic period"
    };
  }
  if (!fiscalYear.isActive || !fiscalYear.strategicPeriod.isActive) {
    return {
      ok: false as const,
      status: 400,
      error: "Fiscal year is inactive or its strategic period is inactive"
    };
  }
  return { ok: true as const };
};

const validateStrategicKpiFiscalAlignment = async (keyStrategicActionId: string, fiscalYearId: string) => {
  const [keyAction, fiscalYear] = await Promise.all([
    prisma.keyStrategicAction.findUnique({
      where: { id: keyStrategicActionId },
      include: {
        strategicOutcome: {
          include: {
            strategicObjective: {
              include: {
                goal: true
              }
            }
          }
        }
      }
    }),
    prisma.fiscalYear.findUnique({
      where: { id: fiscalYearId },
      include: { strategicPeriod: true }
    })
  ]);

  if (!keyAction) {
    return { ok: false as const, status: 404, error: "Key strategic action not found" };
  }
  if (!fiscalYear) {
    return { ok: false as const, status: 404, error: "Fiscal year not found" };
  }
  if (!fiscalYear.isActive || !fiscalYear.strategicPeriod.isActive) {
    return {
      ok: false as const,
      status: 400,
      error: "Fiscal year is inactive or its strategic period is inactive"
    };
  }
  const parentGoal = keyAction.strategicOutcome.strategicObjective.goal;
  if (parentGoal.fiscalYearId !== fiscalYear.id) {
    return {
      ok: false as const,
      status: 400,
      error: "Strategic KPI and corporate KPI must use the same fiscal year as the parent goal for this key action"
    };
  }
  if (parentGoal.strategicPeriodId !== fiscalYear.strategicPeriodId) {
    return {
      ok: false as const,
      status: 400,
      error: "Strategic KPI fiscal year must belong to the same strategic period as the parent goal"
    };
  }

  return { ok: true as const };
};

const departmentSchema = z.object({
  name: z.string().min(1),
  parentDepartmentId: z.string().min(1).optional()
});

const kpiSchema = z.object({
  title: z.string().min(1),
  srNo: z.string().trim().min(1).optional(),
  strategicObjective: z.string().min(1),
  specificObjective: z.string().min(1),
  perspective: z
    .enum(["Financial", "Customer", "InternalProcess", "LearningAndGrowth"])
    .default("Financial"),
  measure: z.nativeEnum(Measure),
  targetOutput: z.number().nonnegative(),
  weight: z.number().positive().max(100),
  fiscalYearId: z.string().min(1)
});

const capPercentageTargetForMeasure = (measure: Measure, targetOutput: number): number =>
  measure === Measure.Percentage ? capPercentageMeasureValue(targetOutput) : targetOutput;

const corporateKpiInputSchema = kpiSchema.extend({
  weight: z.number().positive().max(100).optional().default(1),
  owningDepartmentId: z.union([z.string().min(1), z.null()]).optional(),
  applicabilityScope: z.nativeEnum(KpiApplicabilityScope).optional(),
  applicableDepartmentIds: z.array(z.string().min(1)).optional().default([]),
  ownerUserId: z.union([z.string().min(1), z.null()]).optional(),
  supervisorUserId: z.union([z.string().min(1), z.null()]).optional(),
  assigneeUserIds: z.array(z.string().min(1)).optional().default([]),
  responsibleUserIds: z.array(z.string().min(1)).optional().default([]),
  useCanonicalFinancialValues: z.boolean().optional(),
  aggregationMode: z.nativeEnum(KpiAggregationMode).optional(),
  isStandardsKpi: z.boolean().optional(),
  standardsKpiKind: z.union([z.nativeEnum(StandardsKpiKind), z.null()]).optional(),
  technicalCommitteeId: z.union([z.string().min(1), z.null()]).optional(),
  parentCorporateKpiId: z.union([z.string().min(1), z.null()]).optional(),
  programmeScope: z.union([z.string().min(1), z.null()]).optional(),
  /** When true (default), create/update department scorecard rows for all departments in scope */
  autoExpandDepartments: z.boolean().optional().default(true),
  /** If set, also create a strategy-hierarchy strategic KPI row linked to this corporate line */
  keyStrategicActionId: z.string().min(1).optional()
});

const corporateKpiInitiativeSchema = z.object({
  title: z.string().min(1),
  details: z.union([z.string(), z.null()]).optional(),
  ownerUserId: z.union([z.string().min(1), z.null()]).optional(),
  supervisorUserId: z.union([z.string().min(1), z.null()]).optional(),
  assigneeUserIds: z.array(z.string().min(1)).optional().default([]),
  responsibleUserIds: z.array(z.string().min(1)).optional().default([]),
  targetOutput: z.number().nonnegative().optional().default(0),
  departmentId: z.union([z.string().min(1), z.null()]).optional(),
  technicalCommitteeId: z.union([z.string().min(1), z.null()]).optional(),
  /**
   * Display / creation order for initiatives (not rolled up into parent KPI weight).
   */
  sortOrder: z.number().int().optional()
});

const corporateKpiInitiativeBatchSchema = z.object({
  initiatives: z
    .array(
      z
        .object({
          id: z.string().min(1)
        })
        .merge(corporateKpiInitiativeSchema.partial())
    )
    .min(1)
});

const corporateKpiRiskSchema = z.object({
  title: z.string().min(1),
  details: z.union([z.string(), z.null()]).optional(),
  sortOrder: z.number().int().optional()
});

const technicalCommitteeSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  tcManagerUserId: z.union([z.string().min(1), z.null()]).optional()
});

const technicalCommitteePatchSchema = technicalCommitteeSchema.partial();

const standardsProgressProjectSchema = z.object({
  projectRef: z.string(),
  documentType: z.string().min(1),
  proceduralStage: z.nativeEnum(StandardsStage),
  title: z.string().optional().nullable(),
  titleEn: z.string().optional().nullable(),
  titleFr: z.string().optional().nullable(),
  technicalCommitteeId: z.union([z.string().min(1), z.null()]).optional(),
  sectorId: z.union([z.string().min(1), z.null()]).optional(),
  fundingPartner: z.nativeEnum(FundingPartner).optional().nullable(),
  studyStatus: z.nativeEnum(StandardsStudyStatus).optional().nullable(),
  publishedAt: z.string().datetime().optional().nullable(),
  delete: z.boolean().optional()
}).refine((row) => row.delete === true || row.projectRef.trim().length > 0, {
  message: "Reference code is required",
  path: ["projectRef"]
});

const standardsStageMonthCountSchema = z.object({
  stage: z.nativeEnum(StandardsStage),
  months: z.array(z.number().int().min(0).max(9999)).length(12)
});

/** Contribution narrative — corrective action and timeline are optional in the UI. */
const evidenceNarrativeInputSchema = z.object({
  summary: z.string().trim().min(3),
  correctiveAction: z.string().trim().optional().default(""),
  timeline: z.string().trim().optional().default("")
});

const standardsProgressPutSchema = z.object({
  fiscalYearId: z.string().min(1),
  projects: z.array(standardsProgressProjectSchema).default([]),
  stageMonthCounts: z.array(standardsStageMonthCountSchema).optional()
});

const syncCorporateKpiApplicableDepartments = async (
  corporateKpiId: string,
  scope: KpiApplicabilityScope,
  applicableDepartmentIds: string[]
) => {
  await prisma.corporateKpiApplicableDepartment.deleteMany({ where: { corporateKpiId } });
  if (scope === "SelectedDepartments" && applicableDepartmentIds.length > 0) {
    await prisma.corporateKpiApplicableDepartment.createMany({
      data: applicableDepartmentIds.map((departmentId) => ({ corporateKpiId, departmentId })),
      skipDuplicates: true
    });
  }
};

const cascadeResponsibleUsers = async (userIds: string[], fiscalYearId: string | null | undefined) => {
  if (!fiscalYearId || userIds.length === 0) return;
  const unique = [...new Set(userIds)];
  for (const userId of unique) {
    await ensureUserIndividualCascades(userId, fiscalYearId);
  }
};

async function loadCorporateResponsibleUserIds(corporateKpiId: string): Promise<string[]> {
  const rows = await prisma.corporateKpiResponsibleUser.findMany({
    where: { corporateKpiId },
    select: { userId: true }
  });
  return rows.map((row) => row.userId);
}

/** Standalone KPI lines mirror corporate team on the line initiative. */
async function syncLineInitiativeTeamFromCorporate(
  corporateKpiId: string,
  team: NormalizedKpiTeam,
  fiscalYearId?: string | null
) {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corporate) return;

  const realInitiatives = realInitiativesForCorporate(corporate, corporate.initiatives);
  if (realInitiatives.length > 0) return;

  const lineInitiative = corporate.initiatives[0];
  if (lineInitiative) {
    await syncInitiativeKpiTeam(lineInitiative.id, team, fiscalYearId);
  }
}

function realInitiativesForCorporate<
  T extends { id: string; title: string }
>(corporate: { title: string; specificObjective: string }, initiatives: T[]): T[] {
  const real = initiatives.filter((row) => !isLineInitiativeTitle(corporate, row.title));
  return real.length > 0 ? real : [];
}

/** True when the initiative is the auto-created placeholder row for a standalone KPI line. */
const isLineInitiativeTitle = (
  corporate: { title: string; specificObjective: string },
  initiativeTitle: string
) => initiativeTitle === corporate.specificObjective || initiativeTitle === corporate.title;

/**
 * Whether a user should still have an individual cascade row for a corporate KPI initiative.
 * Standalone lines use corporate responsibility; KPIs with child initiatives use per-initiative lists.
 */
async function userShouldHaveInitiativeAssignment(
  userId: string,
  corp: {
    title: string;
    specificObjective: string;
    ownerUserId: string | null;
    supervisorUserId: string | null;
    responsibleUsers: Array<{ userId: string; isAssignee: boolean }>;
    initiatives: Array<{
      id: string;
      title: string;
      ownerUserId: string | null;
      supervisorUserId: string | null;
      responsibleUsers: Array<{ userId: string; isAssignee: boolean }>;
    }>;
  },
  initiativeId: string
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true }
  });
  if (user && isCeoRole(normalizeAppRole(user.role.name))) {
    return true;
  }

  const initiative = corp.initiatives.find((row) => row.id === initiativeId);
  if (!initiative) return false;

  const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
  if (realInitiatives.length === 0) {
    const corpSupervisor = await resolveEffectiveSupervisorUserId(
      corp.ownerUserId,
      corp.supervisorUserId
    );
    return userIsOnStandaloneCorpTeam(userId, corp, corpSupervisor);
  }
  const initiativeSupervisor = await resolveEffectiveSupervisorUserId(
    initiative.ownerUserId,
    initiative.supervisorUserId
  );
  return userIsOnInitiativeTeam(userId, initiative, initiativeSupervisor);
}

/**
 * Deactivates individual cascade rows that no longer match current KPI responsibility.
 * Scorecard grids and weight budgets filter on `isActive: true`.
 */
async function pruneStaleUserIndividualCascades(userId: string, fiscalYearId: string): Promise<number> {
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { userId, fiscalYearId, isActive: true },
    include: {
      departmentKpi: {
        select: { corporateKpiId: true, corporateKpiInitiativeId: true }
      }
    }
  });
  if (assignments.length === 0) return 0;

  const corporateKpiIds = [...new Set(assignments.map((a) => a.departmentKpi.corporateKpiId))];
  const corporateKpis = await prisma.corporateKPI.findMany({
    where: { id: { in: corporateKpiIds }, fiscalYearId },
    include: {
      responsibleUsers: { select: { userId: true, isAssignee: true } },
      initiatives: {
        include: {
          responsibleUsers: { select: { userId: true, isAssignee: true } }
        }
      }
    }
  });
  const corpById = new Map(corporateKpis.map((c) => [c.id, c]));

  const staleIds: string[] = [];
  for (const assignment of assignments) {
    const corp = corpById.get(assignment.departmentKpi.corporateKpiId);
    if (
      !corp ||
      !(await userShouldHaveInitiativeAssignment(
        userId,
        corp,
        assignment.departmentKpi.corporateKpiInitiativeId
      ))
    ) {
      staleIds.push(assignment.id);
    }
  }

  if (staleIds.length > 0) {
    await prisma.individualKPICascaded.updateMany({
      where: { id: { in: staleIds } },
      data: { isActive: false }
    });
  }
  return staleIds.length;
}

const syncCorporateKpiTeam = async (
  corporateKpiId: string,
  team: NormalizedKpiTeam,
  fiscalYearId?: string | null
) => {
  const resolvedTeam = await teamWithPersistedSupervisor(team);
  const validation = validateKpiTeam(resolvedTeam);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const previousAssignees = await prisma.corporateKpiResponsibleUser.findMany({
    where: { corporateKpiId, isAssignee: true },
    select: { userId: true }
  });
  const previousTeamIds = await loadCorporateTeamUserIds(corporateKpiId);

  await prisma.corporateKPI.update({
    where: { id: corporateKpiId },
    data: {
      ownerUserId: resolvedTeam.ownerUserId,
      supervisorUserId: resolvedTeam.supervisorUserId
    }
  });
  await syncCorporateKpiAssignees(
    corporateKpiId,
    resolvedTeam.assigneeUserIds,
    resolvedTeam.ownerUserId,
    resolvedTeam.supervisorUserId
  );

  const effectiveSupervisor = resolvedTeam.supervisorUserId;
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corporate) return;

  const cascadeIds = teamUserIdsForCascade(
    resolvedTeam.ownerUserId,
    effectiveSupervisor,
    resolvedTeam.assigneeUserIds,
    corporate.aggregationMode
  );

  if (cascadeIds.length > 0) {
    const realInitiatives = realInitiativesForCorporate(corporate, corporate.initiatives);
    if (realInitiatives.length === 0) {
      await ensureLineInitiativeForCorporateKpi(corporateKpiId);
      await dedupeCorporateKpiLineInitiatives(corporateKpiId);
    }
    await cascadeResponsibleUsers(cascadeIds, fiscalYearId);
  }

  await syncLineInitiativeTeamFromCorporate(corporateKpiId, resolvedTeam, fiscalYearId);

  const nextTeamIds = new Set(cascadeIds);
  const removedUserIds = previousTeamIds.filter((id) => !nextTeamIds.has(id));
  if (fiscalYearId && removedUserIds.length > 0) {
    await Promise.all(
      removedUserIds.map((userId) => pruneStaleUserIndividualCascades(userId, fiscalYearId))
    );
  }
  void previousAssignees;
};

const syncInitiativeKpiTeam = async (
  initiativeId: string,
  team: NormalizedKpiTeam,
  fiscalYearId?: string | null,
  options?: { deferUserCascade?: boolean }
): Promise<string[]> => {
  const resolvedTeam = await teamWithPersistedSupervisor(team);
  const validation = validateKpiTeam(resolvedTeam);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const initiative = await prisma.corporateKpiInitiative.findUnique({
    where: { id: initiativeId },
    select: {
      corporateKpiId: true,
      corporateKpi: { select: { aggregationMode: true } }
    }
  });
  if (!initiative) return [];

  const previousRows = await prisma.corporateKpiInitiativeResponsibleUser.findMany({
    where: { corporateKpiInitiativeId: initiativeId, isAssignee: true },
    select: { userId: true }
  });
  const previousUserIds = previousRows.map((row) => row.userId);

  await prisma.corporateKpiInitiative.update({
    where: { id: initiativeId },
    data: {
      ownerUserId: resolvedTeam.ownerUserId,
      supervisorUserId: resolvedTeam.supervisorUserId
    }
  });
  await syncInitiativeAssignees(
    initiativeId,
    resolvedTeam.assigneeUserIds,
    resolvedTeam.ownerUserId,
    resolvedTeam.supervisorUserId
  );

  const effectiveSupervisor = resolvedTeam.supervisorUserId;
  const cascadeIds = teamUserIdsForCascade(
    resolvedTeam.ownerUserId,
    effectiveSupervisor,
    resolvedTeam.assigneeUserIds,
    initiative.corporateKpi.aggregationMode
  );
  if (cascadeIds.length > 0 && !options?.deferUserCascade) {
    await cascadeResponsibleUsers(cascadeIds, fiscalYearId);
  }

  const removedUserIds = previousUserIds.filter((id) => !cascadeIds.includes(id));
  if (fiscalYearId && removedUserIds.length > 0) {
    await Promise.all(
      removedUserIds.map((userId) => pruneStaleUserIndividualCascades(userId, fiscalYearId))
    );
  }
  return cascadeIds;
};

type InitiativePatchPayload = Partial<z.infer<typeof corporateKpiInitiativeSchema>>;

async function patchCorporateKpiInitiative(
  corporateKpiId: string,
  initiativeId: string,
  payload: InitiativePatchPayload,
  options?: { deferUserCascade?: boolean; actor?: { id?: string; role?: string }; source?: string }
): Promise<{ cascadeUserIds: string[]; updated: { id: string } }> {
  const corporate = await prisma.corporateKPI.findUnique({ where: { id: corporateKpiId } });
  if (!corporate) {
    throw new Error("Corporate KPI not found");
  }
  const before = await prisma.corporateKpiInitiative.findFirst({
    where: { id: initiativeId, corporateKpiId }
  });
  if (!before) {
    throw new Error("Initiative not found");
  }
  const nextTechnicalCommitteeId =
    payload.technicalCommitteeId !== undefined
      ? payload.technicalCommitteeId
      : before.technicalCommitteeId;
  const initiativeCheck = await validateStandardsInitiativeConfig({
    corporateKpiId,
    technicalCommitteeId: nextTechnicalCommitteeId,
    excludeInitiativeId: before.id
  });
  if (!initiativeCheck.ok) {
    throw new Error(initiativeCheck.error);
  }
  const updated = await prisma.corporateKpiInitiative.update({
    where: { id: before.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.details !== undefined ? { details: payload.details?.trim() || null } : {}),
      ...(payload.targetOutput !== undefined
        ? {
            targetOutput: capPercentageTargetForMeasure(
              corporate.measure,
              Number(payload.targetOutput || 0)
            )
          }
        : {}),
      departmentId: corporate.owningDepartmentId ?? null,
      ...(payload.technicalCommitteeId !== undefined
        ? { technicalCommitteeId: payload.technicalCommitteeId }
        : {}),
      ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {})
    }
  });

  let cascadeUserIds: string[] = [];
  const teamFieldsTouched =
    payload.responsibleUserIds !== undefined ||
    payload.ownerUserId !== undefined ||
    payload.supervisorUserId !== undefined ||
    payload.assigneeUserIds !== undefined;
  if (teamFieldsTouched) {
    const currentAssignees = await prisma.corporateKpiInitiativeResponsibleUser.findMany({
      where: { corporateKpiInitiativeId: updated.id, isAssignee: true },
      select: { userId: true }
    });
    const team = normalizeKpiTeamInput({
      ownerUserId: payload.ownerUserId !== undefined ? payload.ownerUserId : before.ownerUserId,
      supervisorUserId:
        payload.supervisorUserId !== undefined ? payload.supervisorUserId : before.supervisorUserId,
      assigneeUserIds:
        payload.assigneeUserIds ??
        (payload.responsibleUserIds
          ? payload.responsibleUserIds.slice(1)
          : currentAssignees.map((row) => row.userId)),
      responsibleUserIds: payload.responsibleUserIds
    });
    cascadeUserIds = await syncInitiativeKpiTeam(updated.id, team, corporate.fiscalYearId, {
      deferUserCascade: options?.deferUserCascade
    });
  } else if (
    payload.technicalCommitteeId !== undefined &&
    payload.technicalCommitteeId !== before.technicalCommitteeId
  ) {
    const currentAssignees = await prisma.corporateKpiInitiativeResponsibleUser.findMany({
      where: { corporateKpiInitiativeId: updated.id, isAssignee: true },
      select: { userId: true }
    });
    const team = normalizeKpiTeamInput({
      ownerUserId: before.ownerUserId,
      supervisorUserId: before.supervisorUserId,
      assigneeUserIds: currentAssignees.map((row) => row.userId)
    });
    cascadeUserIds = await syncInitiativeKpiTeam(updated.id, team, corporate.fiscalYearId, {
      deferUserCascade: options?.deferUserCascade
    });
  }

  await writeAudit({
    prisma,
    actorId: options?.actor?.id,
    actorRole: options?.actor?.role,
    action: "update",
    entityType: "CorporateKpiInitiative",
    entityId: updated.id,
    before,
    after: updated,
    source: options?.source ?? `/api/kpis/corporate/${corporateKpiId}/initiatives/${initiativeId}`
  });

  return { cascadeUserIds, updated };
}

/** @deprecated Use syncCorporateKpiTeam */
const syncCorporateKpiResponsibleUsers = async (
  corporateKpiId: string,
  userIds: string[],
  fiscalYearId?: string | null
) => {
  await syncCorporateKpiTeam(
    corporateKpiId,
    normalizeKpiTeamInput({ responsibleUserIds: userIds }),
    fiscalYearId
  );
};

/** @deprecated Use syncInitiativeKpiTeam */
const syncCorporateKpiInitiativeResponsibleUsers = async (
  initiativeId: string,
  userIds: string[],
  fiscalYearId?: string | null
) => {
  const enrichedUserIds = await enrichInitiativeResponsibleUserIds(initiativeId, userIds);
  await syncInitiativeKpiTeam(
    initiativeId,
    normalizeKpiTeamInput({ responsibleUserIds: enrichedUserIds }),
    fiscalYearId
  );
};

async function loadCorporateTeamUserIds(corporateKpiId: string): Promise<string[]> {
  const corp = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: {
      responsibleUsers: { where: { isAssignee: true }, select: { userId: true, isAssignee: true } },
      initiatives: { select: { id: true } }
    }
  });
  if (!corp) return [];
  const supervisor = await resolveEffectiveSupervisorUserId(
    corp.ownerUserId,
    corp.supervisorUserId
  );
  return teamUserIdsForCascade(
    corp.ownerUserId,
    supervisor,
    assigneeUserIdsFromCorp({
      ownerUserId: corp.ownerUserId,
      supervisorUserId: corp.supervisorUserId,
      responsibleUsers: corp.responsibleUsers
    }),
    corp.aggregationMode
  );
}

const normalizeFinancialMonths = (rows: Array<{ month: number; value: number }>) => {
  const monthMap = new Map<number, number>();
  for (const row of rows) {
    monthMap.set(row.month, row.value);
  }
  return Array.from({ length: 12 }, (_unused, idx) => ({
    month: idx + 1,
    value: monthMap.get(idx + 1) ?? 0
  }));
};

const lineTitle = (corporateTitle: string, initiativeTitle?: string | null) =>
  initiativeTitle ? `${corporateTitle} — ${initiativeTitle}` : corporateTitle;

/**
 * Picks the department row to use when materializing cascades for a responsible user.
 * Prefer the user's home department when it is in scope; otherwise fall back to the
 * initiative or corporate owning department (common when users lack departmentId).
 */
function resolveDepartmentIdForUserCascade(
  userDepartmentId: string | null | undefined,
  deptIdsInScope: string[],
  initiativeDepartmentId: string | null | undefined,
  owningDepartmentId: string | null | undefined
): string | null {
  if (userDepartmentId && deptIdsInScope.includes(userDepartmentId)) {
    return userDepartmentId;
  }
  const fallback = initiativeDepartmentId ?? owningDepartmentId ?? null;
  if (fallback && deptIdsInScope.includes(fallback)) {
    return fallback;
  }
  return null;
}

/**
 * Ensures that every corporate KPI line for which the given user is a responsible owner
 * (at the corporate level, or on one of the initiatives) has a materialized
 * `IndividualKPICascaded` row for the requested fiscal year.
 *
 * Idempotent: existing assignments keep their weights and targets unchanged. Missing
 * `DepartmentKPICascaded` rows (within the corporate KPI's department scope) are
 * created on demand, mirroring the bulk auto-cascade logic but scoped to a single user.
 * Returns the number of individual rows touched.
 */
async function ensureUserIndividualCascades(userId: string, fiscalYearId: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, departmentId: true, role: { select: { name: true } } }
  });
  if (!user) return 0;

  let touched = 0;
  if (isCeoRole(normalizeAppRole(user.role.name))) {
    touched += await ensureCeoIndividualCascades(userId, fiscalYearId);
  }

  const corporateKpis = await prisma.corporateKPI.findMany({
    where: {
      fiscalYearId,
      ...corporateKpiTeamMembershipWhere(userId)
    },
    include: {
      applicableDepartments: true,
      responsibleUsers: { where: { isAssignee: true }, select: { userId: true } },
      initiatives: {
        orderBy: { sortOrder: "asc" },
        include: {
          responsibleUsers: { where: { isAssignee: true }, select: { userId: true } }
        }
      }
    }
  });

  const allDeptIds = await listDepartmentIdsForAll();
  if (corporateKpis.length > 0) {
  for (const corp of corporateKpis) {
    const deptIdsInScope = resolveDepartmentsForCascade(
      corp.applicabilityScope,
      corp.applicableDepartments.map((a) => a.departmentId),
      allDeptIds
    );

    const realInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
    let targetInitiatives: Array<{
      id: string;
      departmentId: string | null;
      targetOutput: number;
      technicalCommitteeId: string | null;
      ownerUserId?: string | null;
      supervisorUserId?: string | null;
    }> = [];

    if (realInitiatives.length === 0) {
      const corpSupervisor = await resolveEffectiveSupervisorUserId(
        corp.ownerUserId,
        corp.supervisorUserId
      );
      if (!userIsOnStandaloneCorpTeam(userId, corp, corpSupervisor)) continue;

      let lineInitiative = corp.initiatives[0];
      if (!lineInitiative) {
        const ensured = await ensureLineInitiativeForCorporateKpi(corp.id);
        if (!ensured) continue;
        targetInitiatives = [
          {
            id: ensured.id,
            departmentId: ensured.departmentId,
            targetOutput: Number(ensured.targetOutput ?? 0),
            technicalCommitteeId: ensured.technicalCommitteeId,
            ownerUserId: corp.ownerUserId,
            supervisorUserId: corpSupervisor
          }
        ];
      } else {
        targetInitiatives = [
          {
            id: lineInitiative.id,
            departmentId: lineInitiative.departmentId,
            targetOutput: Number(lineInitiative.targetOutput ?? 0),
            technicalCommitteeId: lineInitiative.technicalCommitteeId,
            ownerUserId: corp.ownerUserId,
            supervisorUserId: corpSupervisor
          }
        ];
      }
    } else {
      const corpSupervisor = await resolveEffectiveSupervisorUserId(
        corp.ownerUserId,
        corp.supervisorUserId
      );
      targetInitiatives = [];
      for (const initiative of realInitiatives) {
        const initiativeSupervisor = await resolveEffectiveSupervisorUserId(
          initiative.ownerUserId,
          initiative.supervisorUserId
        );
        if (userIsOnInitiativeTeam(userId, initiative, initiativeSupervisor)) {
          targetInitiatives.push({
            id: initiative.id,
            departmentId: initiative.departmentId,
            targetOutput: Number(initiative.targetOutput ?? 0),
            technicalCommitteeId: initiative.technicalCommitteeId,
            ownerUserId: initiative.ownerUserId ?? corp.ownerUserId,
            supervisorUserId: initiativeSupervisor ?? corpSupervisor
          });
        }
      }
      if (targetInitiatives.length === 0) continue;
    }

    for (const initiative of targetInitiatives) {
      const departmentId = resolveDepartmentIdForUserCascade(
        user.departmentId,
        deptIdsInScope,
        initiative.departmentId,
        corp.owningDepartmentId
      );
      if (!departmentId) continue;

      // Initiative target is the source of truth for the cascade row's targetOutput.
      // It can change when admin edits the initiative — force-sync on every call so the
      // individual scorecard always reflects the canonical value.
      const initiativeTarget = Number(initiative.targetOutput ?? 0);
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

      const lineOwnerUserId = initiative.ownerUserId ?? corp.ownerUserId;
      const existingAssignment = await prisma.individualKPICascaded.findUnique({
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
          weight: 0,
          isProcessOwner: false,
          reviewingManagerUserId: initiative.supervisorUserId ?? null
        },
        // Keep assignee targets aligned with initiative/department lines (except DecomposedSum partitions).
        update: {
          isActive: true,
          ...(corp.aggregationMode !== KpiAggregationMode.DecomposedSum
            ? { targetOutput: initiativeTarget }
            : {}),
          ...(initiative.supervisorUserId
            ? { reviewingManagerUserId: initiative.supervisorUserId }
            : {})
        }
      });

      const targetOutputChanged =
        corp.aggregationMode !== KpiAggregationMode.DecomposedSum &&
        existingAssignment != null &&
        existingAssignment.targetOutput !== initiativeTarget;

      await syncProcessOwnerForDepartmentLine(departmentKpi.id, fiscalYearId, lineOwnerUserId);

      await ensureScorecardSnapshotForAssignment(prisma, {
        individualKpiId: assignment.id,
        targetOutput: assignment.targetOutput,
        weight: assignment.weight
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

      const scorecardRow = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
        where: { individualKpiId: assignment.id }
      });
      if (
        targetOutputChanged &&
        scorecardRow.status !== ScorecardStatus.Locked
      ) {
        await recalculateScorecardRow(
          scorecardRow.id,
          scorecardToMonths(scorecardRow),
          corp.measure,
          scorecardRow.status
        );
      }
      const refreshedAssignment = await prisma.individualKPICascaded.findUniqueOrThrow({
        where: { id: assignment.id }
      });
      // Only seed months from SSOT when the assignment is first materialized — not on every
      // scorecard grid load, which would wipe user-entered monthly performance.
      if (!existingAssignment) {
        if (corp.isStandardsKpi) {
          await syncDepartmentLineScorecardsFromStandardsRegister(departmentKpi.id, fiscalYearId);
        } else if (
          !refreshedAssignment.isProcessOwner &&
          refreshedAssignment.userId !== lineOwnerUserId
        ) {
          await alignAssigneeToProcessOwnerMonths({
            departmentKpiId: departmentKpi.id,
            fiscalYearId,
            assigneeScorecardId: scorecardRow.id,
            measure: corp.measure,
            corp
          });
        }
      }

      touched += 1;
    }
  }
  }

  await pruneStaleUserIndividualCascades(userId, fiscalYearId);
  if (touched > 0) {
    await maybeBalanceIndividualAssignmentWeights(userId, fiscalYearId);
  }
  return touched;
}

const validTransitions: Record<ScorecardStatus, ScorecardStatus[]> = {
  Draft: ["Submitted"],
  Submitted: ["Moderated", "Approved"],
  Moderated: ["Approved", "Locked"],
  Approved: ["Locked"],
  Locked: []
};

const assertTransitionAllowed = (
  from: ScorecardStatus,
  to: ScorecardStatus
): { allowed: boolean; reason?: string } => {
  if (from === to) {
    return { allowed: true };
  }
  if (!validTransitions[from].includes(to)) {
    return {
      allowed: false,
      reason: `Invalid status transition from ${from} to ${to}`
    };
  }
  return { allowed: true };
};

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = z
    .object({
      email: z.string().email(),
      password: z.string().min(8)
    })
    .parse(req.body);
  const user = await findUserByEmail(email);
  if (!user?.passwordHash) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const role = normalizeRoleName(user.role.name);
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role
  });
  res.json({
    accessToken,
    user: serializeAuthUserPublic(user)
  });
});

app.get("/api/auth/me", requireUser, async (req, res) => {
  const user = await findAuthMeUser(req.user!.id);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(serializeAuthMeUser(user));
});

const PASSWORD_RESET_REQUEST_MESSAGE =
  "If an account exists for that email, a reset link has been sent. Check your inbox and spam folder.";

app.post("/api/auth/forgot-password", async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body);
  const user = await findUserByEmail(email);
  if (user) {
    const token = signPasswordResetToken({ sub: user.id });
    const resetUrl = buildPasswordResetUrl(token);
    await sendPasswordResetEmail(user.email, resetUrl);
  }
  res.json({ message: PASSWORD_RESET_REQUEST_MESSAGE });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const { token, password } = z
    .object({
      token: z.string().min(1),
      password: z.string().min(8)
    })
    .parse(req.body);
  let payload: { sub: string };
  try {
    payload = verifyPasswordResetToken(token);
  } catch {
    res.status(400).json({ error: "Invalid or expired reset link. Request a new link from your administrator." });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    res.status(400).json({ error: "Invalid or expired reset link. Request a new link from your administrator." });
    return;
  }
  const passwordHash = await hashPassword(password);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash }
  });
  await writeAudit({
    prisma,
    actorId: user.id,
    actorRole: "self-service",
    action: "password_reset",
    entityType: "User",
    entityId: user.id,
    after: { id: user.id, email: user.email },
    source: req.path
  });
  res.json({ message: "Password updated. You can sign in with your new password." });
});

app.post("/api/ref/roles", requireAdmin, async (req, res) => {
  const data = z.object({ name: z.string().min(1) }).parse(req.body);
  if (data.name === "Staff" || data.name === "PMChampion") {
    res.status(400).json({
      error: `Role "${data.name}" is retired. Use "${data.name === "Staff" ? "Employee" : "Manager"}" instead.`
    });
    return;
  }
  const created = await prisma.role.create({ data });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "Role",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/roles/:id", requireAdmin, async (req, res) => {
  const payload = z.object({ name: z.string().min(1) }).parse(req.body);
  if (payload.name === "Staff" || payload.name === "PMChampion") {
    res.status(400).json({
      error: `Role "${payload.name}" is retired. Use "${payload.name === "Staff" ? "Employee" : "Manager"}" instead.`
    });
    return;
  }
  const before = await prisma.role.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Role not found" });
    return;
  }
  const updated = await prisma.role.update({
    where: { id: req.params.id },
    data: payload
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "Role",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/roles/:id", requireAdmin, async (req, res) => {
  const before = await prisma.role.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Role not found" });
    return;
  }
  try {
    await prisma.role.delete({ where: { id: req.params.id } });
  } catch (_error) {
    res.status(409).json({ error: "Role cannot be deleted because users are assigned to it" });
    return;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "Role",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.post("/api/ref/users", requireAdmin, async (req, res) => {
  const payload = z
    .object({
      email: z.string().email(),
      name: z.string().min(1),
      roleId: z.string().min(1),
      password: z.string().min(8).optional(),
      staffScorecardTier: z.nativeEnum(StaffScorecardTier).optional(),
      departmentId: z.union([z.string().min(1), z.null()]).optional(),
      reportingManagerUserId: z.union([z.string().min(1), z.null()]).optional(),
      isActive: z.boolean().optional()
    })
    .parse(req.body);
  if (payload.departmentId) {
    const d = await prisma.department.findUnique({ where: { id: payload.departmentId } });
    if (!d) {
      res.status(404).json({ error: "Department not found" });
      return;
    }
  }
  if (payload.reportingManagerUserId) {
    const managerCheck = await validateReportingManagerAssignment("", payload.reportingManagerUserId);
    if (!managerCheck.ok) {
      res.status(400).json({ error: managerCheck.error });
      return;
    }
    const manager = await prisma.user.findUnique({ where: { id: payload.reportingManagerUserId } });
    if (!manager) {
      res.status(404).json({ error: "Reporting manager not found" });
      return;
    }
  }
  const passwordHash = payload.password ? await hashPassword(payload.password) : undefined;
  const email = normalizeEmail(payload.email);
  const existing = await findUserByEmail(email);
  if (existing) {
    res.status(409).json({ error: "A user with this email already exists" });
    return;
  }
  const created = await prisma.user.create({
    data: {
      email,
      name: payload.name,
      roleId: payload.roleId,
      passwordHash,
      ...(payload.staffScorecardTier != null
        ? { staffScorecardTier: payload.staffScorecardTier }
        : {}),
      ...(payload.departmentId !== undefined
        ? { departmentId: payload.departmentId }
        : {}),
      ...(payload.reportingManagerUserId !== undefined
        ? { reportingManagerUserId: payload.reportingManagerUserId }
        : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {})
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "User",
    entityId: created.id,
    after: { ...created, passwordHash: created.passwordHash ? "[redacted]" : null },
    source: req.path
  });
  const withDept = await findRefUserById(created.id);
  res.status(201).json(serializeRefUser(withDept!));
});

app.patch("/api/ref/users/:id", requireAdmin, async (req, res) => {
  const payload = z
    .object({
      email: z.string().email().optional(),
      name: z.string().min(1).optional(),
      roleId: z.string().min(1).optional(),
      password: z.string().min(8).optional(),
      staffScorecardTier: z.nativeEnum(StaffScorecardTier).optional(),
      departmentId: z.union([z.string().min(1), z.null()]).optional(),
      reportingManagerUserId: z.union([z.string().min(1), z.null()]).optional(),
      isActive: z.boolean().optional()
    })
    .parse(req.body);
  const before = await findRefUserById(req.params.id);
  if (!before) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  if (payload.roleId) {
    const role = await prisma.role.findUnique({ where: { id: payload.roleId } });
    if (!role) {
      res.status(404).json({ error: "Role not found" });
      return;
    }
  }
  if (payload.departmentId) {
    const d = await prisma.department.findUnique({ where: { id: payload.departmentId } });
    if (!d) {
      res.status(404).json({ error: "Department not found" });
      return;
    }
  }
  if (payload.reportingManagerUserId !== undefined) {
    const managerCheck = await validateReportingManagerAssignment(
      req.params.id,
      payload.reportingManagerUserId
    );
    if (!managerCheck.ok) {
      res.status(400).json({ error: managerCheck.error });
      return;
    }
  }
  const passwordHash = payload.password ? await hashPassword(payload.password) : undefined;
  const normalizedEmail = payload.email ? normalizeEmail(payload.email) : undefined;
  if (normalizedEmail && normalizedEmail !== before.email.toLowerCase()) {
    const conflict = await findUserByEmail(normalizedEmail);
    if (conflict && conflict.id !== before.id) {
      res.status(409).json({ error: "A user with this email already exists" });
      return;
    }
  }
  await prisma.user.update({
    where: { id: req.params.id },
    data: {
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      ...(payload.name ? { name: payload.name } : {}),
      ...(payload.roleId ? { roleId: payload.roleId } : {}),
      ...(passwordHash ? { passwordHash } : {}),
      ...(payload.staffScorecardTier != null
        ? { staffScorecardTier: payload.staffScorecardTier }
        : {}),
      ...(payload.departmentId !== undefined
        ? { departmentId: payload.departmentId }
        : {}),
      ...(payload.reportingManagerUserId !== undefined
        ? { reportingManagerUserId: payload.reportingManagerUserId }
        : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {})
    }
  });
  const updated = (await findRefUserById(req.params.id)) as RefUserRow;
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "User",
    entityId: updated.id,
    before: {
      id: before.id,
      email: before.email,
      name: before.name,
      role: before.role.name,
      isActive: before.isActive
    },
    after: {
      id: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role.name,
      isActive: updated.isActive
    },
    source: req.path
  });
  res.json(serializeRefUser(updated));
});

app.post("/api/ref/users/:id/password-reset-link", requireAdmin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const token = signPasswordResetToken({ sub: user.id });
  const resetUrl = buildPasswordResetUrl(token);
  res.json({ resetUrl, expiresIn: "1h", email: user.email });
});

app.get("/api/ref/users/:id/deletion-impact", requireAdmin, async (req, res) => {
  const user = await findRefUserById(req.params.id);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const [
    individualAssignments,
    scorecards,
    corporateResponsibilities,
    initiativeResponsibilities,
    cardSignatures,
    notifications
  ] = await Promise.all([
    prisma.individualKPICascaded.count({ where: { userId: user.id } }),
    prisma.individualScorecardSelfAssessment.count({
      where: { individualKpi: { userId: user.id } }
    }),
    prisma.corporateKpiResponsibleUser.count({ where: { userId: user.id } }),
    prisma.corporateKpiInitiativeResponsibleUser.count({ where: { userId: user.id } }),
    prisma.individualCardSignature.count({ where: { userId: user.id } }),
    prisma.appNotification.count({ where: { userId: user.id } })
  ]);
  res.json({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role.name,
    isActive: user.isActive,
    recommendation:
      "When someone leaves the organisation, deactivate their account instead of deleting it. They can still sign in to view historical scorecards in read-only mode.",
    counts: {
      individualAssignments,
      scorecards,
      corporateResponsibilities,
      initiativeResponsibilities,
      cardSignatures,
      notifications
    },
    permanentDeleteWillRemove: [
      individualAssignments > 0
        ? `${individualAssignments} individual KPI assignment${individualAssignments === 1 ? "" : "s"} and linked scorecard rows`
        : null,
      corporateResponsibilities > 0
        ? `${corporateResponsibilities} corporate KPI responsibility link${corporateResponsibilities === 1 ? "" : "s"}`
        : null,
      initiativeResponsibilities > 0
        ? `${initiativeResponsibilities} initiative responsibility link${initiativeResponsibilities === 1 ? "" : "s"}`
        : null,
      cardSignatures > 0
        ? `${cardSignatures} individual card signature record${cardSignatures === 1 ? "" : "s"}`
        : null,
      notifications > 0 ? `${notifications} in-app notification${notifications === 1 ? "" : "s"}` : null,
      "The user account and login credentials"
    ].filter((line): line is string => line != null)
  });
});

app.delete("/api/ref/users/:id", requireAdmin, async (req, res) => {
  const before = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  await prisma.$transaction(async (tx) => {
    const assignments = await tx.individualKPICascaded.findMany({
      where: { userId: req.params.id },
      select: { id: true, scorecards: { select: { id: true } } }
    });
    const scorecardIds = assignments.flatMap((row) => row.scorecards.map((scorecard) => scorecard.id));
    if (scorecardIds.length > 0) {
      await tx.individualScorecardSelfAssessment.deleteMany({
        where: { id: { in: scorecardIds } }
      });
    }
    if (assignments.length > 0) {
      await tx.individualKPICascaded.deleteMany({ where: { userId: req.params.id } });
    }
    await tx.user.delete({ where: { id: req.params.id } });
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "User",
    entityId: before.id,
    before: { ...before, passwordHash: before.passwordHash ? "[redacted]" : null },
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/roles", requireAdmin, async (_req, res) => {
  const rows = await prisma.role.findMany({ orderBy: { name: "asc" } });
  res.json(rows);
});

app.get("/api/ref/users", requireAdmin, async (_req, res) => {
  const rows = await listRefUsers();
  res.json(rows.map(serializeRefUser));
});

app.get("/api/ref/user-options", requireUser, requireRole([...STANDARD_APP_ROLES]), async (_req, res) => {
  const rows = await listActiveUserOptions();
  res.json(rows.map(serializeUserOption));
});

app.get(
  "/api/users/:id/scorecard-weight-budget",
  requireUser,
  async (req, res) => {
    const query = z
      .object({ fiscalYearId: z.string().min(1) })
      .parse(req.query);
    const targetUser = await prisma.user.findUnique({
      where: { id: req.params.id },
      include: { reportingManager: { select: { id: true, name: true } } }
    });
    if (!targetUser) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    const targetUserRole = await prisma.role.findUnique({ where: { id: targetUser.roleId } });
    // Ensure any KPI lines this user is responsible for (at the corporate or initiative
    // level) have a materialized IndividualKPICascaded row for this fiscal year. This is
    // idempotent: it never overwrites weights/targets the user has already redistributed.
    await ensureUserIndividualCascades(targetUser.id, query.fiscalYearId);
    await maybeBalanceIndividualAssignmentWeights(targetUser.id, query.fiscalYearId);
    await reconcileDraftPlanWeights(targetUser.id, query.fiscalYearId);
    const rows = await prisma.individualKPICascaded.findMany({
      where: { userId: targetUser.id, fiscalYearId: query.fiscalYearId, isActive: true },
      include: {
        scorecards: { select: { weight: true, status: true } },
        reviewingManager: { select: { id: true, name: true } },
        departmentKpi: {
          include: {
            corporateKpi: {
              include: {
                owner: { select: { id: true, name: true, email: true } },
                supervisor: { select: { id: true, name: true, email: true } },
                technicalCommittee: { select: { id: true, code: true, name: true } },
                owningDepartment: true,
                responsibleUsers: {
                  where: { isAssignee: true },
                  include: { user: { select: { id: true, name: true, email: true } } }
                },
                initiatives: {
                  orderBy: { sortOrder: "asc" },
                  include: corporateKpiInitiativeInclude
                },
                risks: { orderBy: { sortOrder: "asc" } }
              }
            },
            initiative: {
              include: corporateKpiInitiativeInclude
            },
            department: true
          }
        }
      }
    });
    const lineRows = rows.map((r) => ({
      perspective: r.departmentKpi.corporateKpi.perspective,
      weight: effectiveSelfWeight(r.scorecards[0] ?? null, r.weight)
    }));
    const sums = sumWeightsByPerspective(lineRows);
    const total = totalLineWeight(rows);
    const targetMap = TIER_PERSPECTIVE_WEIGHTS[targetUser.staffScorecardTier];
    const activePerspectives = activePerspectivesFromRows(lineRows);
    const byPerspective: Record<string, { sum: number; target: number; delta: number; active: boolean }> = {};
    for (const p of ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"] as const) {
      const sum = sums[p];
      const t = targetMap[p];
      const active = activePerspectives.has(p);
      byPerspective[p] = { sum, target: t, delta: active ? t - sum : 0, active };
    }
    const validation = validatePerspectiveAssignmentWeights(
      sums,
      total,
      targetUser.staffScorecardTier,
      activePerspectives
    );
    res.json({
      userId: targetUser.id,
      targetUser: {
        id: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        role: targetUserRole ? normalizeRoleName(targetUserRole.name) : null,
        staffScorecardTier: targetUser.staffScorecardTier,
        reportingManagerUserId: targetUser.reportingManagerUserId,
        reportingManager: targetUser.reportingManager
          ? { id: targetUser.reportingManager.id, name: targetUser.reportingManager.name }
          : null
      },
      staffScorecardTier: targetUser.staffScorecardTier,
      targetPerspectiveWeights: targetMap,
      currentPerspectiveSums: sums,
      byPerspective,
      totalLineWeight: total,
      expectedTotalWeight: validation.expectedTotalWeight,
      activePerspectives: validation.activePerspectives,
      validation,
      assignments: await Promise.all(
        rows.map(async (r) => {
        const corp = r.departmentKpi.corporateKpi;
        const initiative = r.departmentKpi.initiative;
        const lineOwnerUserId = initiative?.ownerUserId ?? corp.ownerUserId;
        const lineSupervisorUserId = await resolveLineSupervisorUserId(r.departmentKpiId);
        const isKpiSupervisor = lineSupervisorUserId === targetUser.id && lineOwnerUserId !== targetUser.id;
        const displayMode = r.isProcessOwner
          ? "owner"
          : isKpiSupervisor
            ? "supervisorRollup"
            : "assignee";
        let rollupMonths: number[] | null = null;
        if (displayMode === "supervisorRollup") {
          const rollup = await rollupDepartmentKpiMonths(
            r.departmentKpiId,
            query.fiscalYearId,
            {
              aggregationMode: corp.aggregationMode,
              measure: corp.measure,
              targetOutput: r.targetOutput,
              useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
              corporateKpiId: corp.id,
              corporateKpiInitiativeId: r.departmentKpi.corporateKpiInitiativeId
            },
            "moderated"
          );
          rollupMonths = rollup.months;
        }
        return {
          id: r.id,
          departmentKpiId: r.departmentKpiId,
          weight: effectiveSelfWeight(r.scorecards[0] ?? null, r.weight),
          targetOutput: r.targetOutput,
          isProcessOwner: r.isProcessOwner,
          isKpiSupervisor,
          displayMode,
          rollupMonths,
          reviewingManagerUserId: r.reviewingManagerUserId,
          reviewingManager: r.reviewingManager
            ? { id: r.reviewingManager.id, name: r.reviewingManager.name }
            : null,
          aggregationMode: corp.aggregationMode,
          isStandardsKpi: corp.isStandardsKpi,
          standardsKpiKind: corp.standardsKpiKind,
          technicalCommittee: corp.technicalCommittee
            ? { id: corp.technicalCommittee.id, code: corp.technicalCommittee.code, name: corp.technicalCommittee.name }
            : null,
          perspective: corp.perspective,
          measure: corp.measure,
          department: r.departmentKpi.department.name,
          no: corp.no,
          srNo: corp.srNo,
          corporateKpiId: corp.id,
          corporateTitle: corp.title,
          corporateTargetOutput: corp.targetOutput,
          strategicObjective: corp.strategicObjective,
          specificObjective: corp.specificObjective,
          kpiTitle: lineTitle(corp.title, r.departmentKpi.initiative?.title),
          initiativeId: r.departmentKpi.corporateKpiInitiativeId,
          initiativeTitle: r.departmentKpi.initiative?.title ?? null,
          initiativeTargetOutput: r.departmentKpi.initiative?.targetOutput ?? null,
          ownerUserId: lineOwnerUserId,
          supervisorUserId: lineSupervisorUserId,
          owningDepartment: corp.owningDepartment
            ? { id: corp.owningDepartment.id, name: corp.owningDepartment.name }
            : null,
          owner: corp.owner ? { id: corp.owner.id, name: corp.owner.name, email: corp.owner.email } : null,
          supervisor: corp.supervisor
            ? { id: corp.supervisor.id, name: corp.supervisor.name, email: corp.supervisor.email }
            : null,
          assignees: corp.responsibleUsers.map((join) => ({ user: join.user })),
          responsibleUsers: corp.responsibleUsers.map((join) => ({ user: join.user })),
          initiative: r.departmentKpi.initiative
            ? {
                id: r.departmentKpi.initiative.id,
                title: r.departmentKpi.initiative.title,
                targetOutput: r.departmentKpi.initiative.targetOutput,
                ownerUserId: r.departmentKpi.initiative.ownerUserId,
                supervisorUserId: r.departmentKpi.initiative.supervisorUserId,
                owner: r.departmentKpi.initiative.owner
                  ? {
                      id: r.departmentKpi.initiative.owner.id,
                      name: r.departmentKpi.initiative.owner.name,
                      email: r.departmentKpi.initiative.owner.email
                    }
                  : null,
                supervisor: r.departmentKpi.initiative.supervisor
                  ? {
                      id: r.departmentKpi.initiative.supervisor.id,
                      name: r.departmentKpi.initiative.supervisor.name,
                      email: r.departmentKpi.initiative.supervisor.email
                    }
                  : null,
                department: r.departmentKpi.initiative.department
                  ? { id: r.departmentKpi.initiative.department.id, name: r.departmentKpi.initiative.department.name }
                  : null,
                assignees: r.departmentKpi.initiative.responsibleUsers.map((join) => ({ user: join.user })),
                responsibleUsers: r.departmentKpi.initiative.responsibleUsers.map((join) => ({ user: join.user }))
              }
            : null,
          initiatives: corp.initiatives.map((initRow) => ({
            id: initRow.id,
            title: initRow.title,
            targetOutput: initRow.targetOutput,
            ownerUserId: initRow.ownerUserId,
            supervisorUserId: initRow.supervisorUserId,
            department: initRow.department
              ? { id: initRow.department.id, name: initRow.department.name }
              : null,
            assignees: initRow.responsibleUsers.map((join) => ({ user: join.user })),
            responsibleUsers: initRow.responsibleUsers.map((join) => ({ user: join.user }))
          })),
          risks: corp.risks.map((risk) => ({ id: risk.id, title: risk.title }))
        };
      })
      )
    });
  }
);

app.put(
  "/api/users/:id/scorecard-assignments/redistribute",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    if (req.user!.id !== req.params.id) {
      res.status(403).json({ error: "You can only edit your own individual card assignments" });
      return;
    }

    const body = z
      .object({
        fiscalYearId: z.string().min(1),
        assignments: z
          .array(
            z.object({
              id: z.string().min(1),
              weight: z.number().min(0).max(100),
              targetOutput: z.number().nonnegative().optional()
            })
          )
          .min(1)
      })
      .parse(req.body);

    const requestedIds = [...new Set(body.assignments.map((item) => item.id))];
    const targetUser = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!targetUser) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const allActive = await prisma.individualKPICascaded.findMany({
      where: {
        userId: req.params.id,
        fiscalYearId: body.fiscalYearId,
        isActive: true
      },
      include: { departmentKpi: { include: { corporateKpi: true } } }
    });

    const existing = allActive.filter((row) => requestedIds.includes(row.id));
    if (existing.length !== requestedIds.length) {
      res.status(400).json({ error: "Some assignments do not belong to this user/year." });
      return;
    }

    const updatedWeightById = new Map(body.assignments.map((item) => [item.id, item.weight]));
    const updatedTargetById = new Map(
      body.assignments.map((item) => [item.id, item.targetOutput] as const).filter(([, v]) => v != null)
    );

    const lineRows = allActive.map((row) => ({
      perspective: row.departmentKpi.corporateKpi.perspective,
      weight: updatedWeightById.get(row.id) ?? row.weight
    }));
    const sums = sumWeightsByPerspective(lineRows);
    const totalWeight = totalLineWeight(
      allActive.map((row) => ({
        weight: updatedWeightById.get(row.id) ?? row.weight
      }))
    );
    const activePerspectives = activePerspectivesFromRows(lineRows);
    const hardLimitValidation = validateWeightDistributionHardLimits(
      sums,
      totalWeight,
      targetUser.staffScorecardTier,
      activePerspectives
    );
    if (!hardLimitValidation.ok) {
      res.status(400).json({ error: hardLimitValidation.errors.join(" ") });
      return;
    }

    const percentageErrors: string[] = [];
    for (const item of body.assignments) {
      const current = existing.find((row) => row.id === item.id);
      if (!current) continue;
      if (current.departmentKpi.corporateKpi.measure !== Measure.Percentage) continue;
      const nextTarget = item.targetOutput ?? current.targetOutput;
      if (nextTarget > MAX_PERCENTAGE_MEASURE_VALUE) {
        percentageErrors.push(
          `Percentage KPI target output cannot exceed ${MAX_PERCENTAGE_MEASURE_VALUE}% (got ${nextTarget}%).`
        );
      }
    }
    if (percentageErrors.length > 0) {
      res.status(400).json({ error: percentageErrors.join(" ") });
      return;
    }

    // Partial saves are allowed when under tier targets; hard limits are enforced above.

    await prisma.$transaction(async (tx) => {
      for (const item of body.assignments) {
        const current = existing.find((row) => row.id === item.id);
        if (!current) continue;
        const nextTarget = capPercentageTargetForMeasure(
          current.departmentKpi.corporateKpi.measure,
          item.targetOutput ?? current.targetOutput
        );
        await tx.individualKPICascaded.update({
          where: { id: item.id },
          data: {
            weight: item.weight,
            targetOutput: nextTarget
          }
        });
        const existingScorecard = await tx.individualScorecardSelfAssessment.findUnique({
          where: { individualKpiId: item.id }
        });
        if (!existingScorecard) {
          await tx.individualScorecardSelfAssessment.create({
            data: {
              individualKpiId: item.id,
              weight: item.weight,
              targetOutput: nextTarget
            }
          });
        } else {
          await applyPlanWeightToScorecards(tx, {
            individualKpiIds: [item.id],
            weight: item.weight,
            targetOutput: nextTarget
          });
        }
      }
    });

    for (const item of body.assignments) {
      const current = existing.find((row) => row.id === item.id);
      if (!current) continue;
      const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
        where: { individualKpiId: item.id }
      });
      if (!scorecard || scorecard.status === "Locked") continue;
      await recalculateScorecardRow(
        scorecard.id,
        scorecardToMonths(scorecard),
        current.departmentKpi.corporateKpi.measure,
        scorecard.status
      );
    }

    const refreshed = await prisma.individualKPICascaded.findMany({
      where: { userId: req.params.id, fiscalYearId: body.fiscalYearId, isActive: true },
      include: { departmentKpi: { include: { corporateKpi: true, initiative: true, department: true } } }
    });

    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update",
      entityType: "IndividualKPICascaded",
      entityId: req.params.id,
      after: {
        fiscalYearId: body.fiscalYearId,
        assignmentCount: body.assignments.length,
        totalWeight
      },
      source: req.path
    });

    res.json({
      count: refreshed.length,
      totalWeight: refreshed.reduce((sum, row) => sum + row.weight, 0),
      items: refreshed.map((row) => ({
        id: row.id,
        kpiTitle: lineTitle(row.departmentKpi.corporateKpi.title, row.departmentKpi.initiative?.title),
        perspective: row.departmentKpi.corporateKpi.perspective,
        weight: row.weight,
        targetOutput: row.targetOutput,
        measure: row.departmentKpi.corporateKpi.measure,
        department: row.departmentKpi.department.name
      }))
    });
  }
);

app.post(
  "/api/users/:id/scorecard-assignments/auto-balance",
  requireUser,
  async (req, res) => {
    if (req.user!.id !== req.params.id) {
      res.status(403).json({ error: "You can only auto-balance your own individual card assignments" });
      return;
    }

    const body = z.object({ fiscalYearId: z.string().min(1) }).parse(req.body);

    const targetUser = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!targetUser) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const result = await balanceIndividualAssignmentWeights(
      req.params.id,
      body.fiscalYearId,
      targetUser.staffScorecardTier,
      { force: true }
    );
    if (!result.balanced) {
      if (result.reason === "no_assignments") {
        res.status(400).json({ error: "No assignments to balance for this fiscal year." });
        return;
      }
      res.status(400).json({
        error:
          result.reason === "non_draft_scorecards"
            ? "Assignments cannot be auto-balanced after the plan has been submitted."
            : "No assignments to balance for this fiscal year."
      });
      return;
    }

    const refreshed = await prisma.individualKPICascaded.findMany({
      where: { userId: req.params.id, fiscalYearId: body.fiscalYearId, isActive: true },
      include: { departmentKpi: { include: { corporateKpi: true } } }
    });

    const lineRows = refreshed.map((r) => ({
      perspective: r.departmentKpi.corporateKpi.perspective,
      weight: r.weight
    }));
    const sums = sumWeightsByPerspective(lineRows);
    const total = totalLineWeight(refreshed);
    const activePerspectives = activePerspectivesFromRows(lineRows);
    const validation = validatePerspectiveAssignmentWeights(
      sums,
      total,
      targetUser.staffScorecardTier,
      activePerspectives
    );

    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update",
      entityType: "IndividualKPICascaded",
      entityId: req.params.id,
      after: {
        fiscalYearId: body.fiscalYearId,
        autoBalance: true,
        assignmentCount: refreshed.length,
        totalWeight: total
      },
      source: req.path
    });

    res.json({
      count: refreshed.length,
      totalWeight: total,
      expectedTotalWeight: validation.expectedTotalWeight,
      currentPerspectiveSums: sums,
      validation,
      items: refreshed.map((row) => ({
        id: row.id,
        perspective: row.departmentKpi.corporateKpi.perspective,
        weight: row.weight
      }))
    });
  }
);

app.get("/api/individual-card-signatures", requireUser, async (req, res) => {
  const query = z
    .object({
      userId: z.string().min(1),
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["Plan", "MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.query);

  const signatureScope =
    query.signatureScope ??
    (query.reviewPhase ? signatureScopeFromReviewPhase(query.reviewPhase) : "Plan");

  const row = await loadIndividualCardSignature(query.userId, query.fiscalYearId, signatureScope);
  if (!row) {
    res.json(null);
    return;
  }
  res.json(serializeIndividualCardSignature(row, req.user!));
});

app.get(
  "/api/individual-card-signatures/review",
  requireUser,
  requireRole([...CEO_OR_MANAGER_ROLES, "SystemAdmin"]),
  async (req, res) => {
    const query = z
      .object({
        fiscalYearId: z.string().min(1).optional(),
        reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
        signatureScope: z.enum(["Plan", "MidYearModerated", "YearEndModerated"]).optional()
      })
      .parse(req.query);

    let fiscalYearId = query.fiscalYearId;
    if (!fiscalYearId) {
      const active = await prisma.fiscalYear.findFirst({ where: { isActive: true }, orderBy: { year: "desc" } });
      fiscalYearId = active?.id;
    }
    if (!fiscalYearId) {
      res.status(400).json({ error: "No fiscal year configured" });
      return;
    }

    const signatureScope =
      query.signatureScope ??
      (query.reviewPhase ? signatureScopeFromReviewPhase(query.reviewPhase) : undefined);

    const rows = await listIndividualCardSignaturesForReview(
      fiscalYearId,
      req.user!.role,
      signatureScope
    );
    res.json({
      fiscalYearId,
      count: rows.length,
      items: rows.map((row) => serializeIndividualCardSignature(row, req.user!))
    });
  }
);

app.post("/api/individual-card-signatures/sign", requireUser, async (req, res) => {
  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      signatureData: z.string().min(1).max(2_000_000),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["Plan", "MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.body);

  const signatureScope =
    body.signatureScope ??
    (body.reviewPhase ? signatureScopeFromReviewPhase(body.reviewPhase) : "Plan");

  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: { department: true }
  });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const existing = await loadIndividualCardSignature(user.id, body.fiscalYearId, signatureScope);
  if (existing && !isSignableCardStatus(existing.status)) {
    res.status(409).json({ error: "This individual card has already been signed." });
    return;
  }

  const wasReturned = employeeSignWasReturned(existing);
  const nextStatus = resolveStatusAfterEmployeeSign(existing);
  const amendmentRequesterId = amendmentRequesterUserId(existing);

  const assignments = await prisma.individualKPICascaded.findMany({
    where: { userId: user.id, fiscalYearId: body.fiscalYearId, isActive: true },
    include: { departmentKpi: { include: { corporateKpi: true } } }
  });
  if (assignments.length === 0) {
    res.status(400).json({ error: "No KPI assignments to sign for this fiscal year." });
    return;
  }

  if (signatureScope === "Plan") {
    const lineRows = assignments.map((row) => ({
      perspective: row.departmentKpi.corporateKpi.perspective,
      weight: row.weight
    }));
    const sums = sumWeightsByPerspective(lineRows);
    const totalWeight = totalLineWeight(assignments);
    const activePerspectives = activePerspectivesFromRows(lineRows);
    const hardLimitValidation = validateWeightDistributionHardLimits(
      sums,
      totalWeight,
      user.staffScorecardTier,
      activePerspectives
    );
    if (!hardLimitValidation.ok) {
      res.status(400).json({ error: hardLimitValidation.errors.join(" ") });
      return;
    }
  }

  const departmentName =
    user.department?.name ??
    (
      await prisma.individualKPICascaded.findFirst({
        where: { userId: user.id, fiscalYearId: body.fiscalYearId, isActive: true },
        include: { departmentKpi: { include: { department: true } } }
      })
    )?.departmentKpi.department.name ??
    "—";

  const signedAt = new Date();
  const row = await prisma.individualCardSignature.upsert({
    where: {
      userId_fiscalYearId_signatureScope: {
        userId: user.id,
        fiscalYearId: body.fiscalYearId,
        signatureScope
      }
    },
    create: {
      userId: user.id,
      fiscalYearId: body.fiscalYearId,
      signatureScope,
      status: "EmployeeSigned",
      employeeSignedAt: signedAt,
      employeeSignedName: user.name,
      departmentName,
      signatureData: body.signatureData
    },
    update: {
      status: nextStatus,
      employeeSignedAt: signedAt,
      employeeSignedName: user.name,
      departmentName,
      signatureData: body.signatureData,
      ...(wasReturned ? { amendmentAddressedAt: signedAt } : {})
    },
    include: individualCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "sign",
    entityType: "IndividualCardSignature",
    entityId: row.id,
    after: { fiscalYearId: body.fiscalYearId, status: "EmployeeSigned" },
    source: req.path
  });

  await notifyIndividualCardSigned(row.id, req.user!.id, {
    wasAmendmentResign: wasReturned,
    amendmentRequestedById: amendmentRequesterId
  });

  res.status(201).json(serializeIndividualCardSignature(row, req.user!));
});

app.post("/api/individual-card-signatures/resubmit", requireUser, async (req, res) => {
  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["Plan", "MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.body);
  const signatureScope =
    body.signatureScope ??
    (body.reviewPhase ? signatureScopeFromReviewPhase(body.reviewPhase) : "Plan");

  const existing = await loadIndividualCardSignature(req.user!.id, body.fiscalYearId, signatureScope);
  if (!existing) {
    res.status(404).json({ error: "No signature record found for this fiscal year." });
    return;
  }
  if (existing.status === "PendingEmployee") {
    res.json(serializeIndividualCardSignature(existing, req.user!));
    return;
  }

  const row = await resetIndividualCardSignatureForResubmit(
    req.user!.id,
    body.fiscalYearId,
    signatureScope
  );
  if (!row) {
    res.status(404).json({ error: "No signature record found for this fiscal year." });
    return;
  }

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "resubmit",
    entityType: "IndividualCardSignature",
    entityId: row.id,
    after: { fiscalYearId: body.fiscalYearId, status: "PendingEmployee" },
    source: req.path
  });

  res.json(serializeIndividualCardSignature(row, req.user!));
});

app.post("/api/individual-card-signatures/:id/return-for-amendments", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  if (!["Manager", "CEO", "SystemAdmin"].includes(role)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const body = z.object({ comments: z.string().trim().min(1).max(5000) }).parse(req.body);
  const result = await returnIndividualCardForAmendments(req.params.id, req.user!.id, body.comments);

  if ("error" in result) {
    switch (result.error) {
      case "not_found":
        res.status(404).json({ error: "Signature record not found" });
        return;
      case "invalid_status":
        res.status(400).json({
          error: "This card cannot be returned for amendments at its current status."
        });
        return;
      case "self_review":
        res.status(403).json({ error: "You cannot return your own card for amendments." });
        return;
      case "already_addressed":
        res.status(400).json({
          error: "Amendments have already been addressed for this review cycle."
        });
        return;
      case "inactive_employee":
        res.status(403).json({
          error:
            "This employee's account is inactive. Their individual card is frozen and cannot be processed further."
        });
        return;
      default:
        res.status(403).json({ error: "Forbidden" });
        return;
    }
  }

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "return_for_amendments",
    entityType: "IndividualCardSignature",
    entityId: result.row.id,
    after: { status: "ReturnedForAmendments", comments: body.comments },
    source: req.path
  });

  await notifyIndividualCardReturnedForAmendments(
    result.row.id,
    req.user!.id,
    body.comments
  );

  res.json(serializeIndividualCardSignature(result.row, req.user!));
});

app.post("/api/individual-card-signatures/:id/approve", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (!isManager && !isCeo) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const existing = await loadIndividualCardSignatureById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Signature record not found" });
    return;
  }
  const ownerActiveCheck = await assertUserActiveForProcessing(existing.userId);
  if (!ownerActiveCheck.ok) {
    res.status(ownerActiveCheck.status).json({ error: ownerActiveCheck.error });
    return;
  }
  if (existing.userId === req.user!.id) {
    res.status(403).json({ error: "You cannot approve your own card." });
    return;
  }
  if (hasAmendmentCycleBeenAddressed(existing)) {
    res.status(400).json({
      error: "Use close and approve after the employee has addressed your amendment request."
    });
    return;
  }

  const approvedAt = new Date();
  let updateData: {
    status: "ManagerApproved" | "CeoApproved";
    managerApprovedAt?: Date;
    managerApprovedById?: string;
    ceoApprovedAt?: Date;
    ceoApprovedById?: string;
  } | null = null;

  if (existing.status === "EmployeeSigned" && isManager) {
    updateData = {
      status: "ManagerApproved",
      managerApprovedAt: approvedAt,
      managerApprovedById: req.user!.id
    };
  } else if (existing.status === "ManagerApproved" && isCeo) {
    updateData = {
      status: "CeoApproved",
      ceoApprovedAt: approvedAt,
      ceoApprovedById: req.user!.id
    };
  } else {
    res.status(400).json({
      error:
        role === "CEO"
          ? "CEO approval is only available after manager approval."
          : "Manager approval is only available after the employee has signed."
    });
    return;
  }

  const row = await prisma.individualCardSignature.update({
    where: { id: existing.id },
    data: updateData,
    include: individualCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "approve",
    entityType: "IndividualCardSignature",
    entityId: row.id,
    after: { status: row.status },
    source: req.path
  });

  if (row.status === "ManagerApproved") {
    await notifyIndividualCardManagerApproved(row.id, req.user!.id);
  } else if (row.status === "CeoApproved") {
    await notifyIndividualCardCeoApproved(row.id, req.user!.id);
  }

  res.json(serializeIndividualCardSignature(row, req.user!));
});

app.post("/api/individual-card-signatures/:id/close-and-approve", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (!isManager && !isCeo) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const existing = await loadIndividualCardSignatureById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Signature record not found" });
    return;
  }
  const ownerActiveCheck = await assertUserActiveForProcessing(existing.userId);
  if (!ownerActiveCheck.ok) {
    res.status(ownerActiveCheck.status).json({ error: ownerActiveCheck.error });
    return;
  }
  if (existing.userId === req.user!.id) {
    res.status(403).json({ error: "You cannot approve your own card." });
    return;
  }
  if (!hasAmendmentCycleBeenAddressed(existing)) {
    res.status(400).json({
      error: "Close and approve is only available after the employee has addressed amendment feedback."
    });
    return;
  }

  const approvedAt = new Date();
  let updateData: {
    status: "ManagerApproved" | "CeoApproved";
    managerApprovedAt?: Date;
    managerApprovedById?: string;
    ceoApprovedAt?: Date;
    ceoApprovedById?: string;
    amendmentAddressedAt: null;
    amendmentReturnStatus: null;
  } | null = null;

  if (existing.status === "EmployeeSigned" && isManager) {
    updateData = {
      status: "ManagerApproved",
      managerApprovedAt: approvedAt,
      managerApprovedById: req.user!.id,
      ...clearAmendmentCycleFields()
    };
  } else if (existing.status === "ManagerApproved" && isCeo) {
    updateData = {
      status: "CeoApproved",
      ceoApprovedAt: approvedAt,
      ceoApprovedById: req.user!.id,
      ...clearAmendmentCycleFields()
    };
  } else {
    res.status(400).json({
      error:
        role === "CEO"
          ? "CEO close and approve is only available after manager approval."
          : "Manager close and approve is only available after the employee has re-signed."
    });
    return;
  }

  const row = await prisma.individualCardSignature.update({
    where: { id: existing.id },
    data: updateData,
    include: individualCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "close_and_approve",
    entityType: "IndividualCardSignature",
    entityId: row.id,
    after: { status: row.status },
    source: req.path
  });

  if (row.status === "ManagerApproved") {
    await notifyIndividualCardManagerApproved(row.id, req.user!.id);
  } else if (row.status === "CeoApproved") {
    await notifyIndividualCardCeoApproved(row.id, req.user!.id);
  }

  res.json(serializeIndividualCardSignature(row, req.user!));
});

app.get("/api/corporate-card-signatures", requireUser, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.query);
  if (!viewerMayAccessCorporateSignature(req.user!)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const signatureScope =
    query.signatureScope ??
    (query.reviewPhase ? signatureScopeFromReviewPhase(query.reviewPhase) : "YearEndModerated");
  const row = await loadCorporateCardSignature(query.fiscalYearId, signatureScope);
  if (!row) {
    res.json(null);
    return;
  }
  res.json(serializeCorporateCardSignature(row, req.user!));
});

app.get(
  "/api/corporate-card-signatures/review",
  requireUser,
  requireRole([...CEO_OR_MANAGER_ROLES, "SystemAdmin"]),
  async (req, res) => {
    const query = z
      .object({
        fiscalYearId: z.string().min(1).optional(),
        reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
        signatureScope: z.enum(["MidYearModerated", "YearEndModerated"]).optional()
      })
      .parse(req.query);
    let fiscalYearId = query.fiscalYearId;
    if (!fiscalYearId) {
      const active = await prisma.fiscalYear.findFirst({ where: { isActive: true }, orderBy: { year: "desc" } });
      fiscalYearId = active?.id;
    }
    if (!fiscalYearId) {
      res.status(400).json({ error: "No fiscal year configured" });
      return;
    }
    const signatureScope =
      query.signatureScope ??
      (query.reviewPhase ? signatureScopeFromReviewPhase(query.reviewPhase) : undefined);
    const rows = await listCorporateCardSignaturesForReview(fiscalYearId, signatureScope);
    res.json({
      fiscalYearId,
      count: rows.length,
      items: rows.map((row) => serializeCorporateCardSignature(row, req.user!))
    });
  }
);

app.post("/api/corporate-card-signatures/sign", requireUser, requireManagerPlus, async (req, res) => {
  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      signatureData: z.string().min(1).max(2_000_000),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.body);

  const signatureScope =
    body.signatureScope ??
    (body.reviewPhase ? signatureScopeFromReviewPhase(body.reviewPhase) : "YearEndModerated");

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const existing = await loadCorporateCardSignature(body.fiscalYearId, signatureScope);
  if (existing && existing.signedByUserId && existing.signedByUserId !== user.id) {
    res.status(409).json({ error: "Another preparer has already signed this corporate card." });
    return;
  }
  if (existing && !isSignableCardStatus(existing.status)) {
    res.status(409).json({ error: "This corporate card has already been signed." });
    return;
  }

  const corporateKpiCount = await prisma.corporateKPI.count({
    where: { fiscalYearId: body.fiscalYearId }
  });
  if (corporateKpiCount === 0) {
    res.status(400).json({ error: "No corporate KPI lines to sign for this fiscal year." });
    return;
  }

  const wasReturned = corporateSignWasReturned(existing);
  const nextStatus = resolveStatusAfterCorporateSign(existing);
  const amendmentRequesterId = corporateAmendmentRequesterUserId(existing);
  const signedAt = new Date();

  const row = await prisma.corporateCardSignature.upsert({
    where: { fiscalYearId_signatureScope: { fiscalYearId: body.fiscalYearId, signatureScope } },
    create: {
      fiscalYearId: body.fiscalYearId,
      signatureScope,
      signedByUserId: user.id,
      status: "EmployeeSigned",
      employeeSignedAt: signedAt,
      employeeSignedName: user.name,
      signatureData: body.signatureData
    },
    update: {
      signedByUserId: user.id,
      status: nextStatus,
      employeeSignedAt: signedAt,
      employeeSignedName: user.name,
      signatureData: body.signatureData,
      ...(wasReturned ? { amendmentAddressedAt: signedAt } : {})
    },
    include: corporateCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "sign",
    entityType: "CorporateCardSignature",
    entityId: row.id,
    after: { fiscalYearId: body.fiscalYearId, status: row.status },
    source: req.path
  });

  await notifyCorporateCardSigned(row.id, req.user!.id, {
    wasAmendmentResign: wasReturned,
    amendmentRequestedById: amendmentRequesterId
  });

  res.status(201).json(serializeCorporateCardSignature(row, req.user!));
});

app.post("/api/corporate-card-signatures/resubmit", requireUser, requireManagerPlus, async (req, res) => {
  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      signatureScope: z.enum(["MidYearModerated", "YearEndModerated"]).optional()
    })
    .parse(req.body);
  const signatureScope =
    body.signatureScope ??
    (body.reviewPhase ? signatureScopeFromReviewPhase(body.reviewPhase) : "YearEndModerated");
  const existing = await loadCorporateCardSignature(body.fiscalYearId, signatureScope);
  if (!existing) {
    res.status(404).json({ error: "No signature record found for this fiscal year." });
    return;
  }
  if (existing.signedByUserId !== req.user!.id) {
    res.status(403).json({ error: "Only the preparer who signed may resubmit this corporate card." });
    return;
  }
  if (existing.status === "PendingEmployee") {
    res.json(serializeCorporateCardSignature(existing, req.user!));
    return;
  }

  const row = await resetCorporateCardSignatureForResubmit(
    body.fiscalYearId,
    req.user!.id,
    signatureScope
  );
  if (!row) {
    res.status(404).json({ error: "No signature record found for this fiscal year." });
    return;
  }

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "resubmit",
    entityType: "CorporateCardSignature",
    entityId: row.id,
    after: { fiscalYearId: body.fiscalYearId, status: "PendingEmployee" },
    source: req.path
  });

  res.json(serializeCorporateCardSignature(row, req.user!));
});

app.post("/api/corporate-card-signatures/:id/return-for-amendments", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  if (!["Manager", "CEO", "SystemAdmin"].includes(role)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const body = z.object({ comments: z.string().trim().min(1).max(5000) }).parse(req.body);
  const result = await returnCorporateCardForAmendments(req.params.id, req.user!.id, body.comments);

  if ("error" in result) {
    switch (result.error) {
      case "not_found":
        res.status(404).json({ error: "Signature record not found" });
        return;
      case "invalid_status":
        res.status(400).json({ error: "This card cannot be returned for amendments at its current status." });
        return;
      case "self_review":
        res.status(403).json({ error: "You cannot return your own card for amendments." });
        return;
      case "already_addressed":
        res.status(400).json({ error: "Amendments have already been addressed for this review cycle." });
        return;
      case "inactive_preparer":
        res.status(403).json({ error: "The preparer's account is inactive. This corporate card is frozen." });
        return;
      default:
        res.status(403).json({ error: "Forbidden" });
        return;
    }
  }

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "return_for_amendments",
    entityType: "CorporateCardSignature",
    entityId: result.row.id,
    after: { status: "ReturnedForAmendments", comments: body.comments },
    source: req.path
  });

  await notifyCorporateCardReturnedForAmendments(result.row.id, req.user!.id, body.comments);
  res.json(serializeCorporateCardSignature(result.row, req.user!));
});

app.post("/api/corporate-card-signatures/:id/approve", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (!isManager && !isCeo) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const existing = await loadCorporateCardSignatureById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Signature record not found" });
    return;
  }
  if (existing.signedByUserId) {
    const preparerCheck = await assertUserActiveForProcessing(existing.signedByUserId);
    if (!preparerCheck.ok) {
      res.status(preparerCheck.status).json({ error: preparerCheck.error });
      return;
    }
  }
  if (existing.signedByUserId === req.user!.id) {
    res.status(403).json({ error: "You cannot approve your own card." });
    return;
  }
  if (existing.amendmentAddressedAt != null) {
    res.status(400).json({
      error: "Use close and approve after the preparer has addressed your amendment request."
    });
    return;
  }

  const approvedAt = new Date();
  let updateData: {
    status: "ManagerApproved" | "CeoApproved";
    managerApprovedAt?: Date;
    managerApprovedById?: string;
    ceoApprovedAt?: Date;
    ceoApprovedById?: string;
  } | null = null;

  if (existing.status === "EmployeeSigned" && isManager) {
    updateData = {
      status: "ManagerApproved",
      managerApprovedAt: approvedAt,
      managerApprovedById: req.user!.id
    };
  } else if (existing.status === "ManagerApproved" && isCeo) {
    updateData = {
      status: "CeoApproved",
      ceoApprovedAt: approvedAt,
      ceoApprovedById: req.user!.id
    };
  } else {
    res.status(400).json({
      error:
        role === "CEO"
          ? "CEO approval is only available after manager approval."
          : "Manager approval is only available after the preparer has signed."
    });
    return;
  }

  const row = await prisma.corporateCardSignature.update({
    where: { id: existing.id },
    data: updateData,
    include: corporateCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "approve",
    entityType: "CorporateCardSignature",
    entityId: row.id,
    after: { status: row.status },
    source: req.path
  });

  if (row.status === "ManagerApproved") {
    await notifyCorporateCardManagerApproved(row.id, req.user!.id);
  } else if (row.status === "CeoApproved") {
    await notifyCorporateCardCeoApproved(row.id, req.user!.id);
  }

  res.json(serializeCorporateCardSignature(row, req.user!));
});

app.post("/api/corporate-card-signatures/:id/close-and-approve", requireUser, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (!isManager && !isCeo) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const existing = await loadCorporateCardSignatureById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Signature record not found" });
    return;
  }
  if (existing.signedByUserId) {
    const preparerCheck = await assertUserActiveForProcessing(existing.signedByUserId);
    if (!preparerCheck.ok) {
      res.status(preparerCheck.status).json({ error: preparerCheck.error });
      return;
    }
  }
  if (existing.signedByUserId === req.user!.id) {
    res.status(403).json({ error: "You cannot approve your own card." });
    return;
  }
  if (existing.amendmentAddressedAt == null) {
    res.status(400).json({
      error: "Close and approve is only available after the preparer has addressed amendment feedback."
    });
    return;
  }

  const approvedAt = new Date();
  let updateData: {
    status: "ManagerApproved" | "CeoApproved";
    managerApprovedAt?: Date;
    managerApprovedById?: string;
    ceoApprovedAt?: Date;
    ceoApprovedById?: string;
    amendmentAddressedAt: null;
    amendmentReturnStatus: null;
  } | null = null;

  if (existing.status === "EmployeeSigned" && isManager) {
    updateData = {
      status: "ManagerApproved",
      managerApprovedAt: approvedAt,
      managerApprovedById: req.user!.id,
      ...clearCorporateAmendmentCycleFields()
    };
  } else if (existing.status === "ManagerApproved" && isCeo) {
    updateData = {
      status: "CeoApproved",
      ceoApprovedAt: approvedAt,
      ceoApprovedById: req.user!.id,
      ...clearCorporateAmendmentCycleFields()
    };
  } else {
    res.status(400).json({
      error:
        role === "CEO"
          ? "CEO close and approve is only available after manager approval."
          : "Manager close and approve is only available after the preparer has re-signed."
    });
    return;
  }

  const row = await prisma.corporateCardSignature.update({
    where: { id: existing.id },
    data: updateData,
    include: corporateCardSignatureInclude
  });

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "close_and_approve",
    entityType: "CorporateCardSignature",
    entityId: row.id,
    after: { status: row.status },
    source: req.path
  });

  if (row.status === "ManagerApproved") {
    await notifyCorporateCardManagerApproved(row.id, req.user!.id);
  } else if (row.status === "CeoApproved") {
    await notifyCorporateCardCeoApproved(row.id, req.user!.id);
  }

  res.json(serializeCorporateCardSignature(row, req.user!));
});

app.get(
  "/api/ref/departments",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (_req, res) => {
  const rows = await prisma.department.findMany({
    orderBy: { name: "asc" },
    include: {
      parentDepartment: true
    }
  });
  res.json(rows);
  }
);

app.get(
  "/api/ref/technical-committees",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (_req, res) => {
    const rows = await prisma.technicalCommittee.findMany({
      orderBy: { code: "asc" },
      include: { tcManager: { select: { id: true, name: true, email: true } } }
    });
    res.json(rows);
  }
);

app.post("/api/ref/technical-committees", requireManagerPlus, async (req, res) => {
  const data = technicalCommitteeSchema.parse(req.body);
  const code = normalizeTechnicalCommitteeCode(data.code);
  const name = data.name.trim();
  const codeConflict = await findTechnicalCommitteeCodeConflict(prisma.technicalCommittee, code);
  if (codeConflict) {
    res.status(409).json({ error: codeConflict, code: "DUPLICATE_TC_CODE" });
    return;
  }
  const managerCheck = await validateTechnicalCommitteeManager(data.tcManagerUserId);
  if (!managerCheck.ok) {
    res.status(400).json({ error: managerCheck.error });
    return;
  }
  const created = await prisma.technicalCommittee.create({
    data: {
      code,
      name,
      tcManagerUserId: data.tcManagerUserId ?? null
    },
    include: { tcManager: { select: { id: true, name: true, email: true } } }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "TechnicalCommittee",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/technical-committees/:id", requireManagerPlus, async (req, res) => {
  const data = technicalCommitteePatchSchema.parse(req.body);
  const before = await prisma.technicalCommittee.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Technical committee not found" });
    return;
  }
  if (data.tcManagerUserId !== undefined) {
    const managerCheck = await validateTechnicalCommitteeManager(data.tcManagerUserId);
    if (!managerCheck.ok) {
      res.status(400).json({ error: managerCheck.error });
      return;
    }
  }
  if (data.code !== undefined) {
    const code = normalizeTechnicalCommitteeCode(data.code);
    const codeConflict = await findTechnicalCommitteeCodeConflict(prisma.technicalCommittee, code, before.id);
    if (codeConflict) {
      res.status(409).json({ error: codeConflict, code: "DUPLICATE_TC_CODE" });
      return;
    }
  }
  const updated = await prisma.technicalCommittee.update({
    where: { id: before.id },
    data: {
      ...(data.code !== undefined ? { code: normalizeTechnicalCommitteeCode(data.code) } : {}),
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.tcManagerUserId !== undefined ? { tcManagerUserId: data.tcManagerUserId } : {})
    },
    include: { tcManager: { select: { id: true, name: true, email: true } } }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "TechnicalCommittee",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.get(
  "/api/ref/fiscal-years",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (_req, res) => {
  const rows = await prisma.fiscalYear.findMany({
    where: {},
    include: { strategicPeriod: true },
    orderBy: { year: "desc" }
  });
  res.json(rows.map((row) => enrichFiscalYear(row)));
  }
);

app.get("/api/ref/strategic-periods", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.strategicPeriod.findMany({
    where: all ? {} : { isActive: true },
    orderBy: [{ startYear: "desc" }, { endYear: "desc" }]
  });
  res.json(rows);
});

app.get(
  "/api/ref/active-context",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (_req, res) => {
    const [activeFiscalYear, activeStrategicPeriod] = await Promise.all([
      prisma.fiscalYear.findFirst({
        where: { isActive: true, strategicPeriod: { isActive: true } },
        include: { strategicPeriod: true },
        orderBy: [{ year: "desc" }]
      }),
      prisma.strategicPeriod.findFirst({
        where: { isActive: true },
        orderBy: [{ startYear: "desc" }]
      })
    ]);

    const strategicPeriod = activeStrategicPeriod ?? activeFiscalYear?.strategicPeriod ?? null;
    res.json({
      fiscalYear: activeFiscalYear ? enrichFiscalYear(activeFiscalYear) : null,
      strategicPeriod
    });
  }
);

app.post("/api/ref/departments", requireAdmin, async (req, res) => {
  const data = departmentSchema.parse(req.body);
  if (data.parentDepartmentId) {
    const parent = await prisma.department.findUnique({
      where: { id: data.parentDepartmentId }
    });
    if (!parent) {
      res.status(404).json({ error: "Parent department not found" });
      return;
    }
  }
  const created = await prisma.department.create({ data });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "Department",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/departments/:id", requireAdmin, async (req, res) => {
  const payload = departmentSchema.parse(req.body);
  const before = await prisma.department.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Department not found" });
    return;
  }
  if (payload.parentDepartmentId) {
    if (payload.parentDepartmentId === req.params.id) {
      res.status(400).json({ error: "Department cannot be its own parent" });
      return;
    }
    const parent = await prisma.department.findUnique({
      where: { id: payload.parentDepartmentId }
    });
    if (!parent) {
      res.status(404).json({ error: "Parent department not found" });
      return;
    }
  }
  const updated = await prisma.department.update({
    where: { id: req.params.id },
    data: {
      name: payload.name,
      parentDepartmentId: payload.parentDepartmentId ?? null
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "Department",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/departments/:id", requireAdmin, async (req, res) => {
  const before = await prisma.department.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Department not found" });
    return;
  }
  try {
    await prisma.department.delete({ where: { id: req.params.id } });
  } catch (_error) {
    res.status(409).json({ error: "Department cannot be deleted because it is referenced by other records" });
    return;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "Department",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.patch("/api/ref/users/:id/role", requireAdmin, async (req, res) => {
  const payload = z.object({ roleId: z.string().min(1) }).parse(req.body);
  const before = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { role: true }
  });
  if (!before) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const role = await prisma.role.findUnique({ where: { id: payload.roleId } });
  if (!role) {
    res.status(404).json({ error: "Role not found" });
    return;
  }
  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: { roleId: payload.roleId },
    include: { role: true }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "assign_role",
    entityType: "User",
    entityId: updated.id,
    before: { ...before, role: before.role.name },
    after: { id: updated.id, email: updated.email, name: updated.name, role: updated.role.name },
    source: req.path
  });
  res.json({
    id: updated.id,
    email: updated.email,
    name: updated.name,
    roleId: updated.roleId,
    role: updated.role.name
  });
});

app.post("/api/ref/fiscal-years", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const data = fiscalYearSchema.parse(req.body);
  let strategicPeriodId = data.strategicPeriodId;
  if (!strategicPeriodId) {
    const existingCovering = await prisma.strategicPeriod.findFirst({
      where: {
        startYear: { lte: data.year },
        endYear: { gte: data.year }
      },
      orderBy: { startYear: "desc" }
    });
    if (existingCovering) {
      strategicPeriodId = existingCovering.id;
    } else {
      const createdPeriod = await prisma.strategicPeriod.create({
        data: {
          name: `Auto Strategic Period ${data.year}-${data.year + STRATEGIC_PERIOD_LENGTH_YEARS - 1}`,
          startYear: data.year,
          endYear: data.year + STRATEGIC_PERIOD_LENGTH_YEARS - 1,
          startMonth: data.startMonth ?? 7,
          endMonth: data.endMonth ?? 6
        }
      });
      strategicPeriodId = createdPeriod.id;
    }
  }
  const period = await prisma.strategicPeriod.findUnique({
    where: { id: strategicPeriodId }
  });
  if (!period) {
    res.status(404).json({ error: "Strategic period not found" });
    return;
  }
  if (data.year < period.startYear || data.year > period.endYear) {
    res.status(400).json({
      error: `Fiscal year must be within strategic period range ${period.startYear}-${period.endYear}`
    });
    return;
  }
  const created = await prisma.fiscalYear.create({
    data: {
      year: data.year,
      startMonth: data.startMonth ?? period.startMonth,
      endMonth: data.endMonth ?? period.endMonth,
      goal: data.goal ?? "Not specified",
      strategicObjective: data.strategicObjective ?? "Not specified",
      strategicOutcome: data.strategicOutcome ?? "Not specified",
      keyStrategicAction: data.keyStrategicAction ?? "Not specified",
      kpi: data.kpi ?? "Not specified",
      strategicPeriodId,
      isActive: data.isActive ?? true
    }
  });
  if (created.isActive) {
    await enforceSingleActiveFiscalYear(created.id);
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "FiscalYear",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(enrichFiscalYear(created));
});

app.get("/api/plan/fiscal-year-migration/preview", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const sourceFiscalYearId = z.string().min(1).parse(req.query.sourceFiscalYearId);
  const targetFiscalYearId = z.string().min(1).parse(req.query.targetFiscalYearId);
  try {
    const preview = await previewFiscalYearKpiMigration(sourceFiscalYearId, targetFiscalYearId);
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Preview failed" });
  }
});

const fiscalYearMigrationSchema = z.object({
  sourceFiscalYearId: z.string().min(1),
  targetFiscalYearId: z.string().min(1),
  sourceCorporateKpiIds: z.array(z.string().min(1)).min(1),
  kpiTargets: z
    .array(
      z.object({
        sourceCorporateKpiId: z.string().min(1),
        targetOutput: z.number().finite().gt(0),
        initiativeTargets: z
          .array(
            z.object({
              sourceInitiativeId: z.string().min(1),
              targetOutput: z.number().finite().gt(0)
            })
          )
          .optional()
      })
    )
    .min(1)
});

app.post("/api/plan/fiscal-year-migration", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const data = fiscalYearMigrationSchema.parse(req.body);
  try {
    const result = await migrateFiscalYearKpis(
      data.sourceFiscalYearId,
      data.targetFiscalYearId,
      data.sourceCorporateKpiIds,
      data.kpiTargets
    );
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "migrate",
      entityType: "FiscalYearKpiMigration",
      entityId: data.targetFiscalYearId,
      after: result,
      source: req.path
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Migration failed" });
  }
});

app.patch("/api/ref/fiscal-years/:id", requireAdmin, async (req, res) => {
  const data = fiscalYearSchema.partial().parse(req.body);
  const before = await prisma.fiscalYear.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  const strategicPeriodId = data.strategicPeriodId ?? before.strategicPeriodId;
  const year = data.year ?? before.year;
  const period = await prisma.strategicPeriod.findUnique({
    where: { id: strategicPeriodId }
  });
  if (!period) {
    res.status(404).json({ error: "Strategic period not found" });
    return;
  }
  if (year < period.startYear || year > period.endYear) {
    res.status(400).json({
      error: `Fiscal year must be within strategic period range ${period.startYear}-${period.endYear}`
    });
    return;
  }
  const updated = await prisma.fiscalYear.update({
    where: { id: req.params.id },
    data: {
      ...(data.year !== undefined ? { year: data.year } : {}),
      ...(data.startMonth !== undefined ? { startMonth: data.startMonth } : {}),
      ...(data.endMonth !== undefined ? { endMonth: data.endMonth } : {}),
      ...(data.goal !== undefined ? { goal: data.goal } : {}),
      ...(data.strategicObjective !== undefined ? { strategicObjective: data.strategicObjective } : {}),
      ...(data.strategicOutcome !== undefined ? { strategicOutcome: data.strategicOutcome } : {}),
      ...(data.keyStrategicAction !== undefined ? { keyStrategicAction: data.keyStrategicAction } : {}),
      ...(data.kpi !== undefined ? { kpi: data.kpi } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      strategicPeriodId
    }
  });
  if (updated.isActive) {
    await enforceSingleActiveFiscalYear(updated.id);
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "FiscalYear",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(enrichFiscalYear(updated));
});

app.delete("/api/ref/fiscal-years/:id", requireAdmin, async (req, res) => {
  const before = await prisma.fiscalYear.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  try {
    await prisma.fiscalYear.delete({ where: { id: req.params.id } });
  } catch (_error) {
    res.status(409).json({ error: "Fiscal year cannot be deleted because it is referenced by KPI/scorecard records" });
    return;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "FiscalYear",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.post("/api/ref/strategic-periods", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const data = strategicPeriodSchema.parse(req.body);
  let created;
  try {
    created = await prisma.strategicPeriod.create({ data });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      res.status(409).json({
        error: "A strategic period with this start and end year already exists"
      });
      return;
    }
    throw error;
  }
  if (created.isActive) {
    await enforceSingleActiveStrategicPeriod(created.id);
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "StrategicPeriod",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/strategic-periods/:id", requireAdmin, async (req, res) => {
  const data = strategicPeriodPatchSchema.parse(req.body);
  const before = await prisma.strategicPeriod.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic period not found" });
    return;
  }
  const startYear = data.startYear ?? before.startYear;
  const endYear = data.endYear ?? before.endYear;
  if (data.startYear !== undefined || data.endYear !== undefined) {
    if (endYear < startYear) {
      res.status(400).json({ error: "End year must be greater than or equal to start year" });
      return;
    }
    const outOfRange = await prisma.fiscalYear.findFirst({
      where: {
        strategicPeriodId: req.params.id,
        OR: [{ year: { lt: startYear } }, { year: { gt: endYear } }]
      }
    });
    if (outOfRange) {
      res.status(400).json({ error: "Existing fiscal years fall outside the new strategic period range" });
      return;
    }
  }
  const updated = await prisma.strategicPeriod.update({
    where: { id: req.params.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.startYear !== undefined ? { startYear: data.startYear } : {}),
      ...(data.endYear !== undefined ? { endYear: data.endYear } : {}),
      ...(data.startMonth !== undefined ? { startMonth: data.startMonth } : {}),
      ...(data.endMonth !== undefined ? { endMonth: data.endMonth } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {})
    }
  });
  if (updated.isActive) {
    await enforceSingleActiveStrategicPeriod(updated.id);
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "StrategicPeriod",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/strategic-periods/:id", requireAdmin, async (req, res) => {
  const before = await prisma.strategicPeriod.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic period not found" });
    return;
  }
  const [fiscalYearCount, goalCount] = await Promise.all([
    prisma.fiscalYear.count({ where: { strategicPeriodId: req.params.id } }),
    prisma.goal.count({ where: { strategicPeriodId: req.params.id } })
  ]);
  if (fiscalYearCount > 0 || goalCount > 0) {
    res.status(409).json({
      error: "Strategic period cannot be deleted because it has related fiscal years or goals"
    });
    return;
  }
  await prisma.strategicPeriod.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "StrategicPeriod",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/goals", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.goal.findMany({
    where: all ? {} : activeStrategyGoalWhere,
    include: { strategicPeriod: true, fiscalYear: true },
    orderBy: [{ strategicPeriod: { startYear: "desc" } }, { title: "asc" }]
  });
  res.json(
    rows.map((row) => ({
      ...row,
      fiscalYear: row.fiscalYear ? enrichFiscalYear(row.fiscalYear) : row.fiscalYear
    }))
  );
});

app.post("/api/ref/goals", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const payload = goalSchema.parse(req.body);
  const period = await prisma.strategicPeriod.findUnique({ where: { id: payload.strategicPeriodId } });
  if (!period) {
    res.status(404).json({ error: "Strategic period not found" });
    return;
  }
  const alignment = await validateGoalStrategicPeriodAndFiscalYear(payload.strategicPeriodId, payload.fiscalYearId);
  if (!alignment.ok) {
    res.status(alignment.status).json({ error: alignment.error });
    return;
  }
  const created = await prisma.goal.create({ data: payload });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "Goal",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/goals/:id", requireAdmin, async (req, res) => {
  const payload = goalSchema.partial().parse(req.body);
  const before = await prisma.goal.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  const strategicPeriodId = payload.strategicPeriodId ?? before.strategicPeriodId;
  const fiscalYearId = payload.fiscalYearId ?? before.fiscalYearId;
  if (payload.strategicPeriodId) {
    const period = await prisma.strategicPeriod.findUnique({ where: { id: payload.strategicPeriodId } });
    if (!period) {
      res.status(404).json({ error: "Strategic period not found" });
      return;
    }
  }
  if (payload.strategicPeriodId !== undefined || payload.fiscalYearId !== undefined) {
    const alignment = await validateGoalStrategicPeriodAndFiscalYear(strategicPeriodId, fiscalYearId);
    if (!alignment.ok) {
      res.status(alignment.status).json({ error: alignment.error });
      return;
    }
  }
  const updated = await prisma.goal.update({
    where: { id: req.params.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.strategicPeriodId !== undefined ? { strategicPeriodId: payload.strategicPeriodId } : {}),
      ...(payload.fiscalYearId !== undefined ? { fiscalYearId: payload.fiscalYearId } : {})
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "Goal",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/goals/:id", requireAdmin, async (req, res) => {
  const before = await prisma.goal.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  const objectiveCount = await prisma.strategicObjective.count({ where: { goalId: req.params.id } });
  if (objectiveCount > 0) {
    res.status(409).json({
      error: "Goal cannot be deleted because strategic objectives are linked to it"
    });
    return;
  }
  await prisma.goal.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "Goal",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/strategic-objectives", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.strategicObjective.findMany({
    where: all ? {} : { goal: activeStrategyGoalWhere },
    include: { goal: true },
    orderBy: [{ goal: { title: "asc" } }, { title: "asc" }]
  });
  res.json(rows);
});

app.post("/api/ref/strategic-objectives", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const payload = strategicObjectiveSchema.parse(req.body);
  const goal = await prisma.goal.findUnique({ where: { id: payload.goalId } });
  if (!goal) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  const created = await prisma.strategicObjective.create({ data: payload });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "StrategicObjective",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/strategic-objectives/:id", requireAdmin, async (req, res) => {
  const payload = strategicObjectiveSchema.partial().parse(req.body);
  const before = await prisma.strategicObjective.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic objective not found" });
    return;
  }
  const goalId = payload.goalId ?? before.goalId;
  if (payload.goalId) {
    const goal = await prisma.goal.findUnique({ where: { id: payload.goalId } });
    if (!goal) {
      res.status(404).json({ error: "Goal not found" });
      return;
    }
  }
  const updated = await prisma.strategicObjective.update({
    where: { id: req.params.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      goalId
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "StrategicObjective",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/strategic-objectives/:id", requireAdmin, async (req, res) => {
  const before = await prisma.strategicObjective.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic objective not found" });
    return;
  }
  const outcomeCount = await prisma.strategicOutcome.count({ where: { strategicObjectiveId: req.params.id } });
  if (outcomeCount > 0) {
    res.status(409).json({
      error: "Strategic objective cannot be deleted because strategic outcomes are linked to it"
    });
    return;
  }
  await prisma.strategicObjective.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "StrategicObjective",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/strategic-outcomes", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.strategicOutcome.findMany({
    where: all
      ? {}
      : { strategicObjective: { goal: activeStrategyGoalWhere } },
    include: { strategicObjective: true },
    orderBy: [{ strategicObjective: { title: "asc" } }, { title: "asc" }]
  });
  res.json(rows);
});

app.post("/api/ref/strategic-outcomes", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const payload = strategicOutcomeSchema.parse(req.body);
  const objective = await prisma.strategicObjective.findUnique({ where: { id: payload.strategicObjectiveId } });
  if (!objective) {
    res.status(404).json({ error: "Strategic objective not found" });
    return;
  }
  const created = await prisma.strategicOutcome.create({ data: payload });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "StrategicOutcome",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/strategic-outcomes/:id", requireAdmin, async (req, res) => {
  const payload = strategicOutcomeSchema.partial().parse(req.body);
  const before = await prisma.strategicOutcome.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic outcome not found" });
    return;
  }
  const strategicObjectiveId = payload.strategicObjectiveId ?? before.strategicObjectiveId;
  if (payload.strategicObjectiveId) {
    const objective = await prisma.strategicObjective.findUnique({ where: { id: payload.strategicObjectiveId } });
    if (!objective) {
      res.status(404).json({ error: "Strategic objective not found" });
      return;
    }
  }
  const updated = await prisma.strategicOutcome.update({
    where: { id: req.params.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      strategicObjectiveId
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "StrategicOutcome",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/strategic-outcomes/:id", requireAdmin, async (req, res) => {
  const before = await prisma.strategicOutcome.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic outcome not found" });
    return;
  }
  const actionCount = await prisma.keyStrategicAction.count({ where: { strategicOutcomeId: req.params.id } });
  if (actionCount > 0) {
    res.status(409).json({
      error: "Strategic outcome cannot be deleted because key strategic actions are linked to it"
    });
    return;
  }
  await prisma.strategicOutcome.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "StrategicOutcome",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/key-strategic-actions", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.keyStrategicAction.findMany({
    where: all
      ? {}
      : { strategicOutcome: { strategicObjective: { goal: activeStrategyGoalWhere } } },
    include: { strategicOutcome: true },
    orderBy: [{ strategicOutcome: { title: "asc" } }, { title: "asc" }]
  });
  res.json(rows);
});

app.post("/api/ref/key-strategic-actions", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const payload = keyStrategicActionSchema.parse(req.body);
  const outcome = await prisma.strategicOutcome.findUnique({ where: { id: payload.strategicOutcomeId } });
  if (!outcome) {
    res.status(404).json({ error: "Strategic outcome not found" });
    return;
  }
  const created = await prisma.keyStrategicAction.create({ data: payload });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "KeyStrategicAction",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/key-strategic-actions/:id", requireAdmin, async (req, res) => {
  const payload = keyStrategicActionSchema.partial().parse(req.body);
  const before = await prisma.keyStrategicAction.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Key strategic action not found" });
    return;
  }
  const strategicOutcomeId = payload.strategicOutcomeId ?? before.strategicOutcomeId;
  if (payload.strategicOutcomeId) {
    const outcome = await prisma.strategicOutcome.findUnique({ where: { id: payload.strategicOutcomeId } });
    if (!outcome) {
      res.status(404).json({ error: "Strategic outcome not found" });
      return;
    }
  }
  const updated = await prisma.keyStrategicAction.update({
    where: { id: req.params.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      strategicOutcomeId
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "KeyStrategicAction",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/key-strategic-actions/:id", requireAdmin, async (req, res) => {
  const before = await prisma.keyStrategicAction.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Key strategic action not found" });
    return;
  }
  const kpiCount = await prisma.strategicKPI.count({ where: { keyStrategicActionId: req.params.id } });
  if (kpiCount > 0) {
    res.status(409).json({
      error: "Key strategic action cannot be deleted because KPI statements are linked to it"
    });
    return;
  }
  await prisma.keyStrategicAction.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "KeyStrategicAction",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.get("/api/ref/strategic-kpis", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.strategicKPI.findMany({
    where: all ? {} : { fiscalYear: activeFiscalYearLineWhere },
    include: {
      keyStrategicAction: true,
      fiscalYear: { include: { strategicPeriod: true } },
      corporateKpi: { select: { id: true, title: true } }
    },
    orderBy: [{ fiscalYear: { year: "desc" } }, { title: "asc" }]
  });
  res.json(rows.map((row) => ({ ...row, fiscalYear: enrichFiscalYear(row.fiscalYear) })));
});

app.post("/api/ref/strategic-kpis", requireRole([...CREATOR_ROLES]), async (req, res) => {
  const payload = strategicKpiSchema.parse(req.body);
  const relationshipValidation = await validateStrategicKpiFiscalAlignment(
    payload.keyStrategicActionId,
    payload.fiscalYearId
  );
  if (!relationshipValidation.ok) {
    res.status(relationshipValidation.status).json({ error: relationshipValidation.error });
    return;
  }
  if (payload.parentStrategicKpiId) {
    const parent = await prisma.strategicKPI.findUnique({
      where: { id: payload.parentStrategicKpiId }
    });
    if (!parent) {
      res.status(404).json({ error: "Parent strategic KPI (Specific activity) not found" });
      return;
    }
    if (parent.keyStrategicActionId !== payload.keyStrategicActionId) {
      res.status(400).json({
        error: "Child KPI must share the same key strategic action as its parent Specific activity"
      });
      return;
    }
    if (parent.parentStrategicKpiId) {
      res.status(400).json({
        error: "KPIs can only nest one level (Specific activity -> KPI). The selected parent is already nested."
      });
      return;
    }
  }
  const created = await prisma.strategicKPI.create({ data: payload });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "StrategicKPI",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/ref/strategic-kpis/:id", requireAdmin, async (req, res) => {
  const payload = strategicKpiSchema.partial().parse(req.body);
  const before = await prisma.strategicKPI.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic KPI not found" });
    return;
  }
  if (before.corporateKpiId) {
    res.status(400).json({
      error:
        "This row is linked to a corporate BSC KPI. Edit or delete that definition under KPI administration (Create corporate KPI)."
    });
    return;
  }
  const keyStrategicActionId = payload.keyStrategicActionId ?? before.keyStrategicActionId;
  const fiscalYearId = payload.fiscalYearId ?? before.fiscalYearId;
  const relationshipValidation = await validateStrategicKpiFiscalAlignment(keyStrategicActionId, fiscalYearId);
  if (!relationshipValidation.ok) {
    res.status(relationshipValidation.status).json({ error: relationshipValidation.error });
    return;
  }
  const updated = await prisma.strategicKPI.update({
    where: { id: req.params.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.timeframe !== undefined ? { timeframe: payload.timeframe } : {}),
      ...(payload.parentStrategicKpiId !== undefined
        ? { parentStrategicKpiId: payload.parentStrategicKpiId }
        : {}),
      keyStrategicActionId,
      fiscalYearId
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "StrategicKPI",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/ref/strategic-kpis/:id", requireAdmin, async (req, res) => {
  const before = await prisma.strategicKPI.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Strategic KPI not found" });
    return;
  }
  if (before.corporateKpiId) {
    res.status(400).json({
      error:
        "This statement is the hierarchy view of a corporate KPI. Delete the corporate KPI in administration (cascade removes this row), or unmanage from there."
    });
    return;
  }
  await prisma.strategicKPI.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "StrategicKPI",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.post("/api/kpis/corporate", requireManagerPlus, async (req, res) => {
  const parsed = corporateKpiInputSchema.parse(req.body);
  const {
    applicableDepartmentIds,
    autoExpandDepartments,
    keyStrategicActionId,
    responsibleUserIds,
    ownerUserId,
    supervisorUserId,
    assigneeUserIds,
    ...rest
  } = parsed;
  const team = normalizeKpiTeamInput({
    ownerUserId,
    supervisorUserId,
    assigneeUserIds,
    responsibleUserIds
  });
  const teamValidation = validateKpiTeam(team);
  if (!teamValidation.ok) {
    res.status(400).json({ error: teamValidation.error });
    return;
  }
  const fiscalOk = await requireFiscalYearActiveForKpis(rest.fiscalYearId);
  if (!fiscalOk.ok) {
    res.status(fiscalOk.status).json({ error: fiscalOk.error });
    return;
  }
  const scope = parsed.applicabilityScope ?? KpiApplicabilityScope.SelectedDepartments;
  if (scope === "SelectedDepartments" && (applicableDepartmentIds?.length ?? 0) === 0) {
    // Allow empty: admin can add departments on edit or use expand with All/Org
  }
  if (keyStrategicActionId) {
    const rel = await validateStrategicKpiFiscalAlignment(keyStrategicActionId, rest.fiscalYearId);
    if (!rel.ok) {
      res.status(rel.status).json({ error: rel.error });
      return;
    }
    const existingStrategic = await prisma.strategicKPI.findFirst({
      where: { keyStrategicActionId, title: rest.title, parentStrategicKpiId: null }
    });
    if (existingStrategic) {
      res.status(409).json({
        error:
          "A strategic KPI with this title already exists for this key action. Choose another title or remove the existing row."
      });
      return;
    }
  }
  const isStandardsKpi = rest.isStandardsKpi ?? false;
  const standardsCheck = await validateStandardsKpiConfig({
    isStandardsKpi,
    standardsKpiKind: rest.standardsKpiKind ?? null,
    technicalCommitteeId: rest.technicalCommitteeId ?? null,
    parentCorporateKpiId: rest.parentCorporateKpiId ?? null
  });
  if (!standardsCheck.ok) {
    res.status(400).json({ error: standardsCheck.error });
    return;
  }
  const data: Parameters<typeof prisma.corporateKPI.create>[0]["data"] = {
    title: rest.title,
    srNo: rest.srNo?.trim() || null,
    strategicObjective: rest.strategicObjective,
    specificObjective: rest.specificObjective,
    perspective: rest.perspective,
    measure: rest.measure,
    targetOutput: capPercentageTargetForMeasure(rest.measure, rest.targetOutput),
    weight: 1,
    fiscalYearId: rest.fiscalYearId,
    applicabilityScope: scope,
    useCanonicalFinancialValues: rest.useCanonicalFinancialValues ?? false,
    isStandardsKpi,
    standardsKpiKind: isStandardsKpi ? (rest.standardsKpiKind ?? null) : null,
    technicalCommitteeId: rest.technicalCommitteeId ?? null,
    parentCorporateKpiId: rest.parentCorporateKpiId ?? null,
    programmeScope: rest.programmeScope ?? null,
    aggregationMode: resolveCorporateAggregationMode({
      aggregationMode: rest.aggregationMode,
      useCanonicalFinancialValues: rest.useCanonicalFinancialValues ?? false,
      isStandardsKpi
    }),
    owningDepartmentId: rest.owningDepartmentId === null ? null : rest.owningDepartmentId
  };
  let created;
  try {
    created = await prisma.corporateKPI.create({ data, include: corporateKpiInclude });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("Unknown argument `perspective`")
    ) {
      const { perspective: _p, ...legacyData } = data;
      created = await prisma.corporateKPI.create({
        data: legacyData as never,
        include: corporateKpiInclude
      });
    } else {
      throw error;
    }
  }
  await syncCorporateKpiApplicableDepartments(created.id, scope, applicableDepartmentIds ?? []);
  try {
    await syncCorporateKpiTeam(created.id, team, created.fiscalYearId);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const withJoins = await prisma.corporateKPI.findUniqueOrThrow({
    where: { id: created.id },
    include: corporateKpiInclude
  });
  let departmentCascadeCount = 0;
  if (autoExpandDepartments) {
    const corpForExpand = await prisma.corporateKPI.findUniqueOrThrow({
      where: { id: withJoins.id },
      include: { initiatives: { orderBy: { sortOrder: "asc" } } }
    });
    if (realInitiativesForCorporate(corpForExpand, corpForExpand.initiatives).length === 0) {
      await ensureLineInitiativeForCorporateKpi(withJoins.id);
      await dedupeCorporateKpiLineInitiatives(withJoins.id);
    }
    departmentCascadeCount = await materializeDepartmentKpiCascades(withJoins.id);
  }
  let linkedStrategicKpi: { id: string } | null = null;
  if (keyStrategicActionId) {
    linkedStrategicKpi = await prisma.strategicKPI.create({
      data: {
        title: rest.title,
        keyStrategicActionId,
        fiscalYearId: rest.fiscalYearId,
        corporateKpiId: withJoins.id
      },
      select: { id: true }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "create",
      entityType: "StrategicKPI",
      entityId: linkedStrategicKpi.id,
      after: { id: linkedStrategicKpi.id, corporateKpiId: withJoins.id },
      source: req.path
    });
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "CorporateKPI",
    entityId: withJoins.id,
    after: withJoins,
    source: req.path
  });
  await redistributeCorporateKpiWeightsEvenly(withJoins.fiscalYearId);
  const refreshed = await prisma.corporateKPI.findUniqueOrThrow({
    where: { id: withJoins.id },
    include: corporateKpiInclude
  });
  res.status(201).json({ ...refreshed, departmentCascadeCount, linkedStrategicKpi });
});

app.get(
  "/api/kpis/corporate",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
  const all = includeAllHierarchyRows(req, req.user?.role);
  const rows = await prisma.corporateKPI.findMany({
    where: all ? {} : { fiscalYear: activeFiscalYearLineWhere },
    include: corporateKpiInclude,
    orderBy: { no: "asc" }
  });
  res.json(rows);
  }
);

app.get(
  "/api/kpis/corporate/applicable-department/:departmentId",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
  const allDeptIds = await listDepartmentIdsForAll();
  const q = z.object({ fiscalYearId: z.string().min(1).optional() }).parse(req.query);
  const baseWhere: Prisma.CorporateKPIWhereInput = {
    ...(q.fiscalYearId ? { fiscalYearId: q.fiscalYearId } : {})
  };
  const allKpis = await prisma.corporateKPI.findMany({
    where: baseWhere,
    include: {
      owningDepartment: true,
      applicableDepartments: { include: { department: true } },
      responsibleUsers: { include: { user: { select: { id: true, name: true, email: true } } } },
      initiatives: {
        orderBy: { sortOrder: "asc" },
        include: corporateKpiInitiativeInclude
      },
      risks: { orderBy: { sortOrder: "asc" } },
      fiscalYear: { include: { strategicPeriod: true } }
    }
  });
  const filtered = allKpis.filter((k) =>
    corporateKpiAppliesToDepartment(
      { id: k.id, applicabilityScope: k.applicabilityScope, applicableDepartments: k.applicableDepartments },
      req.params.departmentId,
      allDeptIds
    )
  );
  res.json(filtered);
  }
);

app.post(
  "/api/kpis/corporate/:id/expand-departments",
  requireManagerPlus,
  async (req, res) => {
    const corporate = await prisma.corporateKPI.findUnique({
      where: { id: req.params.id },
      include: { applicableDepartments: true }
    });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const allDeptIds = await listDepartmentIdsForAll();
    const deptIds = resolveDepartmentsForCascade(
      corporate.applicabilityScope,
      corporate.applicableDepartments.map((a) => a.departmentId),
      allDeptIds
    );
    if (deptIds.length === 0) {
      res.status(400).json({ error: "No departments in scope. Add departments or set applicability." });
      return;
    }
    const count = await materializeDepartmentKpiCascades(corporate.id);
    if (count === 0) {
      res.status(400).json({ error: "Could not create department scorecard rows." });
      return;
    }
    const rows = await prisma.departmentKPICascaded.findMany({
      where: { corporateKpiId: corporate.id }
    });
    res.status(201).json(rows);
  }
);

app.get(
  "/api/kpis/corporate/:id/financial-values",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z.object({ initiativeId: z.string().min(1).optional() }).parse(req.query);
    const rows = await prisma.financialKPIValue.findMany({
      where: {
        corporateKpiId: req.params.id,
        corporateKpiInitiativeId: query.initiativeId ?? null
      },
      orderBy: { month: "asc" }
    });
    res.json(normalizeFinancialMonths(rows));
  }
);

app.put(
  "/api/kpis/corporate/:id/financial-values",
  requireManagerPlus,
  async (req, res) => {
    const before = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
    if (!before) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const body = z
      .object({
        initiativeId: z.string().min(1).optional().nullable(),
        values: z.array(z.object({ month: z.number().int().min(1).max(12), value: z.number() }))
      })
      .parse(req.body);
    const months = normalizeFinancialMonthRows(body.values);
    try {
      const syncResult = await mirrorOfficialMonthsToFinancialSsot({
        corporateKpiId: before.id,
        corporateKpiInitiativeId: body.initiativeId ?? null,
        fiscalYearId: before.fiscalYearId,
        months,
        measure: before.measure
      });
      const rows = await prisma.financialKPIValue.findMany({
        where: {
          corporateKpiId: before.id,
          corporateKpiInitiativeId: body.initiativeId ?? null
        },
        orderBy: { month: "asc" }
      });
      await writeAudit({
        prisma,
        actorId: req.user?.id,
        actorRole: req.user?.role,
        action: "upsert",
        entityType: "FinancialKPIValue",
        entityId: before.id,
        after: {
          count: rows.length,
          initiativeId: body.initiativeId ?? null,
          syncedScorecards: syncResult.syncedScorecardIds.length
        },
        source: req.path
      });
      res.json({
        months: normalizeFinancialMonths(rows),
        syncedScorecards: syncResult.syncedScorecardIds.length,
        syncedLines: syncResult.departmentLinesSynced
      });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Invalid financial values" });
    }
  }
);

app.get(
  "/api/kpis/corporate/:id/initiatives",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const rows = await prisma.corporateKpiInitiative.findMany({
      where: { corporateKpiId: req.params.id },
      include: corporateKpiInitiativeInclude,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
    });
    res.json(rows);
  }
);

app.post("/api/kpis/corporate/:id/initiatives", requireManagerPlus, async (req, res) => {
  const deferCascade = req.query.deferCascade === "1";
  const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
  if (!corporate) {
    res.status(404).json({ error: "Corporate KPI not found" });
    return;
  }
  const { responsibleUserIds, ownerUserId, supervisorUserId, assigneeUserIds, ...payload } =
    corporateKpiInitiativeSchema.parse(req.body);
  const team = normalizeKpiTeamInput({
    ownerUserId,
    supervisorUserId,
    assigneeUserIds,
    responsibleUserIds
  });
  const teamValidation = validateKpiTeam(team);
  if (!teamValidation.ok) {
    res.status(400).json({ error: teamValidation.error });
    return;
  }
  const initiativeCheck = await validateStandardsInitiativeConfig({
    corporateKpiId: req.params.id,
    technicalCommitteeId: payload.technicalCommitteeId ?? null
  });
  if (!initiativeCheck.ok) {
    res.status(400).json({ error: initiativeCheck.error });
    return;
  }
  // Adding a real child initiative converts a standalone KPI line: drop the
  // auto-created placeholder initiative so it doesn't double-count targets.
  const currentInitiatives = await prisma.corporateKpiInitiative.findMany({
    where: { corporateKpiId: req.params.id },
    orderBy: { sortOrder: "asc" }
  });
  if (
    currentInitiatives.length === 1 &&
    isLineInitiativeTitle(corporate, currentInitiatives[0].title) &&
    currentInitiatives[0].title !== payload.title
  ) {
    await deleteInitiativeCascadeRecords(currentInitiatives[0].id);
    await prisma.corporateKpiInitiative.delete({ where: { id: currentInitiatives[0].id } });
  }
  const created = await prisma.corporateKpiInitiative.create({
    data: {
      corporateKpiId: req.params.id,
      title: payload.title,
      details: payload.details?.trim() || null,
      targetOutput: capPercentageTargetForMeasure(
        corporate.measure,
        Number(payload.targetOutput ?? 0)
      ),
      // Initiative department is always inherited from parent KPI.
      departmentId: corporate.owningDepartmentId ?? null,
      technicalCommitteeId: payload.technicalCommitteeId ?? null,
      sortOrder: payload.sortOrder ?? 0,
      ownerUserId: team.ownerUserId,
      supervisorUserId: team.supervisorUserId
    }
  });
  try {
    await syncInitiativeKpiTeam(created.id, team, corporate.fiscalYearId, {
      deferUserCascade: deferCascade
    });
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const withResponsible = await prisma.corporateKpiInitiative.findUniqueOrThrow({
    where: { id: created.id },
    include: corporateKpiInitiativeInclude
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "CorporateKpiInitiative",
    entityId: created.id,
    after: created,
    source: req.path
  });
  if (deferCascade) {
    res.status(201).json({ ...withResponsible, deferredCascade: true });
    return;
  }
  const { corporateWeight, rolledUpTargetOutput } = await finalizeCorporateInitiativeCascades(req.params.id);
  res.status(201).json({ ...withResponsible, corporateWeight, rolledUpTargetOutput });
});

app.post(
  "/api/kpis/corporate/:id/initiatives/finalize-cascades",
  requireManagerPlus,
  async (req, res) => {
    const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const initiatives = await prisma.corporateKpiInitiative.findMany({
      where: { corporateKpiId: req.params.id },
      include: {
        responsibleUsers: { where: { isAssignee: true }, select: { userId: true } }
      }
    });
    const cascadeUserIds = new Set<string>();
    for (const initiative of initiatives) {
      const supervisor = await resolveEffectiveSupervisorUserId(
        initiative.ownerUserId,
        initiative.supervisorUserId
      );
      teamUserIdsForCascade(
        initiative.ownerUserId,
        supervisor,
        assigneeUserIdsFromInitiative(initiative),
        corporate.aggregationMode
      ).forEach((userId) => cascadeUserIds.add(userId));
    }
    if (cascadeUserIds.size > 0) {
      await cascadeResponsibleUsers([...cascadeUserIds], corporate.fiscalYearId);
    }
    const result = await finalizeCorporateInitiativeCascades(req.params.id);
    res.json({ ok: true, ...result });
  }
);

app.patch(
  "/api/kpis/corporate/:id/initiatives/batch",
  requireManagerPlus,
  async (req, res) => {
    const { initiatives } = corporateKpiInitiativeBatchSchema.parse(req.body);
    const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }

    const cascadeUserIds = new Set<string>();
    for (const item of initiatives) {
      const { id, ...payload } = item;
      try {
        const result = await patchCorporateKpiInitiative(req.params.id, id, payload, {
          deferUserCascade: true,
          actor: { id: req.user?.id, role: req.user?.role },
          source: req.path
        });
        result.cascadeUserIds.forEach((userId) => cascadeUserIds.add(userId));
      } catch (error) {
        if (error instanceof Error) {
          res.status(400).json({ error: error.message });
          return;
        }
        throw error;
      }
    }

    if (cascadeUserIds.size > 0) {
      await cascadeResponsibleUsers([...cascadeUserIds], corporate.fiscalYearId);
    }
    const result = await finalizeCorporateInitiativeCascades(req.params.id);
    res.json({
      ok: true,
      updatedCount: initiatives.length,
      ...result
    });
  }
);

app.patch(
  "/api/kpis/corporate/:id/initiatives/:initiativeId",
  requireManagerPlus,
  async (req, res) => {
    const payload = corporateKpiInitiativeSchema.partial().parse(req.body);
    try {
      const { updated } = await patchCorporateKpiInitiative(
        req.params.id,
        req.params.initiativeId,
        payload,
        {
          actor: { id: req.user?.id, role: req.user?.role },
          source: req.path
        }
      );
      const withResponsible = await prisma.corporateKpiInitiative.findUniqueOrThrow({
        where: { id: updated.id },
        include: corporateKpiInitiativeInclude
      });
      const { corporateWeight, rolledUpTargetOutput } = await finalizeCorporateInitiativeCascades(
        req.params.id
      );
      res.json({ ...withResponsible, corporateWeight, rolledUpTargetOutput });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === "Corporate KPI not found") {
          res.status(404).json({ error: error.message });
          return;
        }
        if (error.message === "Initiative not found") {
          res.status(404).json({ error: error.message });
          return;
        }
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  }
);

app.delete(
  "/api/kpis/corporate/:id/initiatives/:initiativeId",
  requireManagerPlus,
  async (req, res) => {
    const before = await prisma.corporateKpiInitiative.findFirst({
      where: { id: req.params.initiativeId, corporateKpiId: req.params.id }
    });
    if (!before) {
      res.status(404).json({ error: "Initiative not found" });
      return;
    }
    await deleteInitiativeCascadeRecords(before.id);
    await prisma.corporateKpiInitiative.delete({ where: { id: before.id } });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "delete",
      entityType: "CorporateKpiInitiative",
      entityId: before.id,
      before,
      source: req.path
    });
    const result = await finalizeCorporateInitiativeCascades(req.params.id);
    res.status(200).json({ ok: true, ...result });
  }
);

app.get(
  "/api/kpis/corporate/:id/risks",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const rows = await prisma.corporateKpiRisk.findMany({
      where: { corporateKpiId: req.params.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
    });
    res.json(rows);
  }
);

app.post("/api/kpis/corporate/:id/risks", requireManagerPlus, async (req, res) => {
  const corporate = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
  if (!corporate) {
    res.status(404).json({ error: "Corporate KPI not found" });
    return;
  }
  const payload = corporateKpiRiskSchema.parse(req.body);
  const created = await prisma.corporateKpiRisk.create({
    data: {
      corporateKpiId: req.params.id,
      title: payload.title,
      details: payload.details?.trim() || null,
      sortOrder: payload.sortOrder ?? 0
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "CorporateKpiRisk",
    entityId: created.id,
    after: created,
    source: req.path
  });
  res.status(201).json(created);
});

app.patch("/api/kpis/corporate/:id/risks/:riskId", requireManagerPlus, async (req, res) => {
  const payload = corporateKpiRiskSchema.partial().parse(req.body);
  const before = await prisma.corporateKpiRisk.findFirst({
    where: { id: req.params.riskId, corporateKpiId: req.params.id }
  });
  if (!before) {
    res.status(404).json({ error: "Risk not found" });
    return;
  }
  const updated = await prisma.corporateKpiRisk.update({
    where: { id: before.id },
    data: {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.details !== undefined ? { details: payload.details?.trim() || null } : {}),
      ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {})
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "CorporateKpiRisk",
    entityId: updated.id,
    before,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/kpis/corporate/:id/risks/:riskId", requireManagerPlus, async (req, res) => {
  const before = await prisma.corporateKpiRisk.findFirst({
    where: { id: req.params.riskId, corporateKpiId: req.params.id }
  });
  if (!before) {
    res.status(404).json({ error: "Risk not found" });
    return;
  }
  await prisma.corporateKpiRisk.delete({ where: { id: before.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "CorporateKpiRisk",
    entityId: before.id,
    before,
    source: req.path
  });
  res.status(204).send();
});

app.post(
  "/api/kpis/corporate/redistribute-weights",
  requireManagerPlus,
  async (req, res) => {
    const body = z
      .object({ fiscalYearId: z.string().min(1).optional() })
      .parse(req.body ?? {});

    let fiscalYearId = body.fiscalYearId ?? null;
    if (!fiscalYearId) {
      const active = await prisma.fiscalYear.findFirst({
        where: activeFiscalYearLineWhere,
        select: { id: true }
      });
      if (!active) {
        res.status(400).json({ error: "No active fiscal year" });
        return;
      }
      fiscalYearId = active.id;
    } else {
      const fiscalCheck = await requireFiscalYearActiveForKpis(fiscalYearId);
      if (!fiscalCheck.ok) {
        res.status(fiscalCheck.status).json({ error: fiscalCheck.error });
        return;
      }
    }

    const result = await redistributeCorporateKpiWeightsEvenly(fiscalYearId);
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update",
      entityType: "FiscalYear",
      entityId: fiscalYearId,
      after: result,
      source: req.path
    });
    res.json({ fiscalYearId, ...result });
  }
);

app.patch("/api/kpis/corporate/:id", requireManagerPlus, async (req, res) => {
  const payload = corporateKpiInputSchema.partial().parse(req.body);
  const before = await prisma.corporateKPI.findUnique({
    where: { id: req.params.id },
    include: { applicableDepartments: true }
  });
  if (!before) {
    res.status(404).json({ error: "Corporate KPI not found" });
    return;
  }
  if (payload.fiscalYearId != null && payload.fiscalYearId !== before.fiscalYearId) {
    const fiscalCheck = await requireFiscalYearActiveForKpis(payload.fiscalYearId);
    if (!fiscalCheck.ok) {
      res.status(fiscalCheck.status).json({ error: fiscalCheck.error });
      return;
    }
  }
  const {
    applicableDepartmentIds: incomingDeptIds,
    autoExpandDepartments,
    responsibleUserIds: incomingResponsibleUserIds,
    ownerUserId: incomingOwnerUserId,
    supervisorUserId: incomingSupervisorUserId,
    assigneeUserIds: incomingAssigneeUserIds,
    ...rest
  } = payload;
  const data = Object.fromEntries(
    Object.entries(rest).filter(
      ([k, v]) =>
        v !== undefined &&
        k !== "keyStrategicActionId" &&
        k !== "applicableDepartmentIds" &&
        k !== "responsibleUserIds" &&
        k !== "ownerUserId" &&
        k !== "supervisorUserId" &&
        k !== "assigneeUserIds"
    )
  ) as Record<string, unknown>;
  if (data.targetOutput !== undefined || data.measure !== undefined) {
    const nextMeasure = (data.measure ?? before.measure) as Measure;
    const nextTarget = Number(data.targetOutput ?? before.targetOutput);
    data.targetOutput = capPercentageTargetForMeasure(nextMeasure, nextTarget);
  }
  // Weight is server-owned (even-split across the fiscal year); never persist client-supplied weight.
  delete data.weight;
  const nextIsStandardsKpi = (payload.isStandardsKpi ?? before.isStandardsKpi) as boolean;
  const standardsCheck = await validateStandardsKpiConfig({
    isStandardsKpi: nextIsStandardsKpi,
    standardsKpiKind:
      payload.standardsKpiKind !== undefined
        ? payload.standardsKpiKind
        : before.standardsKpiKind,
    technicalCommitteeId:
      payload.technicalCommitteeId !== undefined
        ? payload.technicalCommitteeId
        : before.technicalCommitteeId,
    parentCorporateKpiId:
      payload.parentCorporateKpiId !== undefined
        ? payload.parentCorporateKpiId
        : before.parentCorporateKpiId
  });
  if (!standardsCheck.ok) {
    res.status(400).json({ error: standardsCheck.error });
    return;
  }
  if (
    payload.useCanonicalFinancialValues !== undefined ||
    payload.aggregationMode !== undefined ||
    payload.isStandardsKpi !== undefined
  ) {
    data.aggregationMode = resolveCorporateAggregationMode({
      aggregationMode: (payload.aggregationMode ?? before.aggregationMode) as KpiAggregationMode,
      useCanonicalFinancialValues:
        payload.useCanonicalFinancialValues ?? before.useCanonicalFinancialValues,
      isStandardsKpi: nextIsStandardsKpi
    });
  }
  if (payload.isStandardsKpi === false) {
    data.standardsKpiKind = null;
  }
  if (Object.keys(data).length > 0) {
    try {
      await prisma.corporateKPI.update({ where: { id: req.params.id }, data: data as never });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("Unknown argument `perspective`")
      ) {
        const { perspective: _p, ...legacy } = data;
        await prisma.corporateKPI.update({ where: { id: req.params.id }, data: legacy as never });
      } else {
        throw error;
      }
    }
  }
  // Keep the auto-created placeholder initiative of a standalone KPI line in sync
  // (title + target) so it keeps tracking the parent KPI after edits.
  let existingInitiatives = await prisma.corporateKpiInitiative.findMany({
    where: { corporateKpiId: before.id },
    orderBy: { sortOrder: "asc" }
  });
  if (
    existingInitiatives.length > 0 &&
    realInitiativesForCorporate(before, existingInitiatives).length === 0
  ) {
    await dedupeCorporateKpiLineInitiatives(before.id);
    existingInitiatives = await prisma.corporateKpiInitiative.findMany({
      where: { corporateKpiId: before.id },
      orderBy: { sortOrder: "asc" }
    });
  }
  if (existingInitiatives.length === 1 && isLineInitiativeTitle(before, existingInitiatives[0].title)) {
    const nextLineTitle = payload.specificObjective ?? payload.title ?? existingInitiatives[0].title;
    await prisma.corporateKpiInitiative.update({
      where: { id: existingInitiatives[0].id },
      data: {
        title: nextLineTitle,
        ...(payload.targetOutput !== undefined
          ? {
              targetOutput: capPercentageTargetForMeasure(
                (payload.measure ?? before.measure) as Measure,
                Number(payload.targetOutput || 0)
              )
            }
          : {})
      }
    });
    await materializeDepartmentKpiCascades(before.id);
  }
  const nextScope = payload.applicabilityScope ?? before.applicabilityScope;
  if (incomingDeptIds != null || payload.applicabilityScope != null) {
    await syncCorporateKpiApplicableDepartments(
      before.id,
      nextScope,
      incomingDeptIds ?? before.applicableDepartments.map((a) => a.departmentId)
    );
  }
  const teamFieldsTouched =
    incomingResponsibleUserIds != null ||
    incomingOwnerUserId !== undefined ||
    incomingSupervisorUserId !== undefined ||
    incomingAssigneeUserIds != null;
  if (teamFieldsTouched) {
    const current = await prisma.corporateKPI.findUniqueOrThrow({
      where: { id: before.id },
      include: { responsibleUsers: { where: { isAssignee: true }, select: { userId: true } } }
    });
    const team = normalizeKpiTeamInput({
      ownerUserId: incomingOwnerUserId !== undefined ? incomingOwnerUserId : current.ownerUserId,
      supervisorUserId:
        incomingSupervisorUserId !== undefined ? incomingSupervisorUserId : current.supervisorUserId,
      assigneeUserIds:
        incomingAssigneeUserIds ??
        (incomingResponsibleUserIds
          ? incomingResponsibleUserIds.slice(1)
          : assigneeUserIdsFromCorp(current)),
      responsibleUserIds: incomingResponsibleUserIds
    });
    try {
      await syncCorporateKpiTeam(before.id, team, before.fiscalYearId);
    } catch (error) {
      if (error instanceof Error) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  }
  if (payload.owningDepartmentId !== undefined) {
    await prisma.corporateKpiInitiative.updateMany({
      where: { corporateKpiId: before.id },
      data: { departmentId: payload.owningDepartmentId ?? null }
    });
    if (payload.owningDepartmentId) {
      await prisma.corporateKpiApplicableDepartment.upsert({
        where: {
          corporateKpiId_departmentId: {
            corporateKpiId: before.id,
            departmentId: payload.owningDepartmentId
          }
        },
        create: {
          corporateKpiId: before.id,
          departmentId: payload.owningDepartmentId
        },
        update: {}
      });
    }
  }
  let withJoins = await prisma.corporateKPI.findUniqueOrThrow({
    where: { id: req.params.id },
    include: corporateKpiInclude
  });
  let departmentCascadeCount: number | undefined;
  if (autoExpandDepartments === true) {
    departmentCascadeCount = await materializeDepartmentKpiCascades(before.id);
  } else if (payload.targetOutput !== undefined) {
    await syncIndividualTargetsFromCorporateKpi(before.id);
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "CorporateKPI",
    entityId: withJoins.id,
    before,
    after: withJoins,
    source: req.path
  });
  const perspectiveChanged =
    payload.perspective != null && payload.perspective !== before.perspective;
  const fiscalYearChanged =
    payload.fiscalYearId != null && payload.fiscalYearId !== before.fiscalYearId;
  if (perspectiveChanged || fiscalYearChanged) {
    // Perspective/fiscal-year moves change even-split membership on both the old and
    // new buckets, so both must be rebalanced (weight stays server-owned).
    await redistributeCorporateKpiWeightsEvenly(before.fiscalYearId);
    if (fiscalYearChanged) {
      await redistributeCorporateKpiWeightsEvenly(withJoins.fiscalYearId);
    }
    withJoins = await prisma.corporateKPI.findUniqueOrThrow({
      where: { id: req.params.id },
      include: corporateKpiInclude
    });
  }
  res.json(
    departmentCascadeCount != null
      ? { ...withJoins, departmentCascadeCount }
      : withJoins
  );
});

app.delete("/api/kpis/corporate/:id", requireManagerPlus, async (req, res) => {
  const before = await prisma.corporateKPI.findUnique({ where: { id: req.params.id } });
  if (!before) {
    res.status(404).json({ error: "Corporate KPI not found" });
    return;
  }
  if (await corporateKpiHasRecordedPerformance(req.params.id)) {
    res.status(409).json({
      error: "Corporate KPI cannot be deleted because staff have recorded monthly performance"
    });
    return;
  }
  try {
    await deleteCorporateKpiCascadeRecords(req.params.id);
    await prisma.corporateKPI.delete({ where: { id: req.params.id } });
  } catch (_error) {
    res.status(409).json({ error: "Corporate KPI cannot be deleted because cascaded assignments exist" });
    return;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "CorporateKPI",
    entityId: before.id,
    before,
    source: req.path
  });
  await redistributeCorporateKpiWeightsEvenly(before.fiscalYearId);
  res.status(204).send();
});

app.post(
  "/api/kpis/cascade/departments",
  requireManagerPlus,
  async (req, res) => {
    const parsed = z
      .object({
        corporateKpiId: z.string().min(1),
        departmentIds: z.array(z.string().min(1)).min(1)
      })
      .parse(req.body);
    const corporate = await prisma.corporateKPI.findUnique({
      where: { id: parsed.corporateKpiId },
      include: { initiatives: { orderBy: { sortOrder: "asc" } }, applicableDepartments: true }
    });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }
    const created = [];
    if (corporate.initiatives.length === 0) {
      res.status(400).json({ error: "Create at least one initiative before cascading to departments." });
      return;
    }
    const lineInitiatives = corporate.initiatives;
    const initiativeIds = lineInitiatives.map((x) => x.id);
    for (const departmentId of parsed.departmentIds) {
      for (const initiativeId of initiativeIds) {
        const row = await prisma.departmentKPICascaded.upsert({
          where: {
            corporateKpiId_departmentId_corporateKpiInitiativeId: {
              corporateKpiId: corporate.id,
              departmentId,
              corporateKpiInitiativeId: initiativeId
            }
          },
          create: {
            corporateKpiId: corporate.id,
            departmentId,
            corporateKpiInitiativeId: initiativeId,
            targetOutput: corporate.targetOutput,
            weight: corporate.weight
          },
          update: {
            targetOutput: corporate.targetOutput,
            weight: corporate.weight
          }
        });
        created.push(row);
        await writeAudit({
          prisma,
          actorId: req.user?.id,
          actorRole: req.user?.role,
          action: "upsert",
          entityType: "DepartmentKPICascaded",
          entityId: row.id,
          after: row,
          source: req.path
        });
      }
    }
    const existingApplicable = new Set(corporate.applicableDepartments.map((row) => row.departmentId));
    const newApplicable = parsed.departmentIds.filter((id) => !existingApplicable.has(id));
    if (newApplicable.length > 0) {
      await prisma.corporateKpiApplicableDepartment.createMany({
        data: newApplicable.map((departmentId) => ({
          corporateKpiId: corporate.id,
          departmentId
        })),
        skipDuplicates: true
      });
    }
    res.status(201).json(created);
  }
);

app.post(
  "/api/kpis/cascade/individuals",
  requireManagerPlus,
  async (_req, res) => {
    res.status(400).json({
      error:
        "Individual KPI lines are materialized from corporate KPI responsibility. Assign users on the corporate KPI instead."
    });
  }
);

app.post(
  "/api/kpis/cascade/auto-from-corporate/:id",
  requireManagerPlus,
  async (req, res) => {
    const corporate = await prisma.corporateKPI.findUnique({
      where: { id: req.params.id },
      include: {
        applicableDepartments: true,
        responsibleUsers: {
          where: { isAssignee: true },
          include: { user: { select: { id: true, departmentId: true, role: { select: { name: true } } } } }
        },
        initiatives: {
          orderBy: { sortOrder: "asc" },
          include: {
            responsibleUsers: {
              where: { isAssignee: true },
              include: { user: { select: { id: true, departmentId: true, role: { select: { name: true } } } } }
            }
          }
        }
      }
    });
    if (!corporate) {
      res.status(404).json({ error: "Corporate KPI not found" });
      return;
    }

    const departmentRowsTouched = await materializeDepartmentKpiCascades(corporate.id);
    const departmentRows = await prisma.departmentKPICascaded.findMany({
      where: { corporateKpiId: corporate.id }
    });
    if (departmentRows.length === 0) {
      res.status(400).json({ error: "No department rows in scope. Set applicability or departments first." });
      return;
    }

    const employees = await prisma.user.findMany({
      where: { role: { name: "Employee" } },
      select: { id: true, departmentId: true }
    });
    const corporateResponsibleByDepartment = new Map<string, string[]>();
    for (const ru of corporate.responsibleUsers) {
      const user = ru.user;
      if (!user.departmentId) continue;
      if (normalizeRoleName(user.role.name) !== "Employee") continue;
      const existing = corporateResponsibleByDepartment.get(user.departmentId) ?? [];
      corporateResponsibleByDepartment.set(user.departmentId, [...existing, user.id]);
    }
    const allEmployeeByDepartment = new Map<string, string[]>();
    for (const u of employees) {
      if (!u.departmentId) continue;
      const existing = allEmployeeByDepartment.get(u.departmentId) ?? [];
      allEmployeeByDepartment.set(u.departmentId, [...existing, u.id]);
    }

    const initiativeById = new Map(corporate.initiatives.map((row) => [row.id, row]));
    const realInitiatives = realInitiativesForCorporate(corporate, corporate.initiatives);
    const independentWeighted = corporate.aggregationMode === KpiAggregationMode.IndependentWeighted;

    let individualAssignmentsTouched = 0;
    let scorecardsTouched = 0;
    for (const row of departmentRows) {
      const initiative = initiativeById.get(row.corporateKpiInitiativeId);
      let targetUsers: string[] = [];

      if (initiative && realInitiatives.length > 0) {
        const initiativeSupervisor = await resolveEffectiveSupervisorUserId(
          initiative.ownerUserId,
          initiative.supervisorUserId
        );
        targetUsers = teamUserIdsForCascade(
          initiative.ownerUserId,
          initiativeSupervisor,
          assigneeUserIdsFromInitiative(initiative),
          corporate.aggregationMode
        );
      } else {
        const corpSupervisor = await resolveEffectiveSupervisorUserId(
          corporate.ownerUserId,
          corporate.supervisorUserId
        );
        targetUsers = teamUserIdsForCascade(
          corporate.ownerUserId,
          corpSupervisor,
          assigneeUserIdsFromCorp(corporate),
          corporate.aggregationMode
        );
        if (targetUsers.length === 0) {
          const preferred = corporateResponsibleByDepartment.get(row.departmentId) ?? [];
          const fallback = allEmployeeByDepartment.get(row.departmentId) ?? [];
          targetUsers = preferred.length > 0 ? preferred : fallback;
        }
      }

      const lineOwnerUserId =
        independentWeighted
          ? null
          : initiative && realInitiatives.length > 0
            ? initiative.ownerUserId ?? corporate.ownerUserId
            : corporate.ownerUserId;

      for (const userId of targetUsers) {
        const assignment = await prisma.individualKPICascaded.upsert({
          where: {
            departmentKpiId_userId_fiscalYearId: {
              departmentKpiId: row.id,
              userId,
              fiscalYearId: corporate.fiscalYearId
            }
          },
          create: {
            departmentKpiId: row.id,
            userId,
            fiscalYearId: corporate.fiscalYearId,
            targetOutput: row.targetOutput,
            weight: 0,
            isProcessOwner: false
          },
          update: {
            targetOutput: row.targetOutput,
            isActive: true
          }
        });
        individualAssignmentsTouched += 1;

        const existingScorecard = await prisma.individualScorecardSelfAssessment.findUnique({
          where: { individualKpiId: assignment.id }
        });
        if (!existingScorecard) {
          await prisma.individualScorecardSelfAssessment.create({
            data: {
              individualKpiId: assignment.id,
              targetOutput: assignment.targetOutput,
              weight: assignment.weight
            }
          });
          scorecardsTouched += 1;
        } else {
          await ensureScorecardSnapshotForAssignment(prisma, {
            individualKpiId: assignment.id,
            targetOutput: assignment.targetOutput,
            weight: assignment.weight
          });
          scorecardsTouched += 1;
        }

        await designateStandardsProcessOwnerForAssignment({
          departmentKpiId: row.id,
          fiscalYearId: corporate.fiscalYearId,
          assignmentId: assignment.id,
          userId,
          technicalCommitteeId: initiative?.technicalCommitteeId ?? null,
          isStandardsKpi: corporate.isStandardsKpi,
          aggregationMode: corporate.aggregationMode
        });
      }
      await syncProcessOwnerForDepartmentLine(row.id, corporate.fiscalYearId, lineOwnerUserId);
    }

    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "cascade",
      entityType: "CorporateKPI",
      entityId: corporate.id,
      after: {
        departmentRowsTouched,
        individualAssignmentsTouched,
        scorecardsTouched,
        initiativeCount: corporate.initiatives.length
      },
      source: req.path
    });

    res.status(201).json({
      corporateKpiId: corporate.id,
      initiativeCount: corporate.initiatives.length,
      departmentRowsTouched,
      individualAssignmentsTouched,
      scorecardsTouched
    });
  }
);

app.patch(
  "/api/kpis/assignments/individuals/:id",
  requireManagerPlus,
  async (req, res) => {
    const body = z
      .object({
        weight: z.number().min(0.1).max(100).optional(),
        targetOutput: z.number().nonnegative().optional(),
        isProcessOwner: z.boolean().optional(),
        reviewingManagerUserId: z.union([z.string().min(1), z.null()]).optional()
      })
      .parse(req.body);
    const before = await prisma.individualKPICascaded.findUnique({
      where: { id: req.params.id },
      include: {
        user: true,
        departmentKpi: { include: { corporateKpi: true } }
      }
    });
    if (!before) {
      res.status(404).json({ error: "Individual assignment not found" });
      return;
    }
    const others = await prisma.individualKPICascaded.findMany({
      where: {
        userId: before.userId,
        fiscalYearId: before.fiscalYearId,
        isActive: true,
        id: { not: before.id }
      },
      include: { departmentKpi: { include: { corporateKpi: true } } }
    });
    const nextWeight = body.weight ?? before.weight;
    const nextTarget = capPercentageTargetForMeasure(
      before.departmentKpi.corporateKpi.measure,
      body.targetOutput ?? before.targetOutput
    );
    const nextProcess = body.isProcessOwner ?? before.isProcessOwner;
    const reviewerOnlyPatch =
      body.reviewingManagerUserId !== undefined &&
      body.weight === undefined &&
      body.targetOutput === undefined &&
      body.isProcessOwner === undefined;
    if (!reviewerOnlyPatch) {
      const lineRows = [
        ...others.map((r) => ({
          perspective: r.departmentKpi.corporateKpi.perspective,
          weight: r.weight
        })),
        {
          perspective: before.departmentKpi.corporateKpi.perspective,
          weight: nextWeight
        }
      ];
      const sums = sumWeightsByPerspective(lineRows);
      const total = lineRows.reduce((s, r) => s + r.weight, 0);
      const activePerspectives = activePerspectivesFromRows(lineRows);
      const validation = validatePerspectiveAssignmentWeights(
        sums,
        total,
        before.user.staffScorecardTier,
        activePerspectives
      );
      if (!validation.ok) {
        res.status(400).json({ error: "Perspective weight policy not met", details: validation.errors });
        return;
      }
    }
    if (body.reviewingManagerUserId !== undefined) {
      const reviewerCheck = await validateReviewingManagerAssignment(body.reviewingManagerUserId);
      if (!reviewerCheck.ok) {
        res.status(400).json({ error: reviewerCheck.error });
        return;
      }
    }
    const corp = before.departmentKpi.corporateKpi;
    if (
      corp.aggregationMode === KpiAggregationMode.DecomposedSum &&
      (body.targetOutput !== undefined || body.weight !== undefined)
    ) {
      const siblings = await prisma.individualKPICascaded.findMany({
        where: {
          departmentKpiId: before.departmentKpiId,
          fiscalYearId: before.fiscalYearId,
          isActive: true
        },
        select: { id: true, targetOutput: true }
      });
      const targets = siblings.map((row) =>
        row.id === before.id ? nextTarget : row.targetOutput
      );
      const partition = validateTargetPartition(targets, before.departmentKpi.targetOutput);
      if (!partition.ok) {
        res.status(400).json({
          error: `DecomposedSum targets must partition the parent target (${before.departmentKpi.targetOutput}); assignee sum is ${partition.sum}`
        });
        return;
      }
    }
    const updated = await prisma.individualKPICascaded.update({
      where: { id: before.id },
      data: {
        weight: nextWeight,
        targetOutput: nextTarget,
        ...(body.isProcessOwner === undefined ? { isProcessOwner: before.isProcessOwner } : {}),
        ...(body.reviewingManagerUserId !== undefined
          ? { reviewingManagerUserId: body.reviewingManagerUserId }
          : {})
      },
      include: {
        reviewingManager: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, reportingManagerUserId: true } }
      }
    });
    if (body.isProcessOwner !== undefined) {
      await syncProcessOwnerForDepartmentLine(
        before.departmentKpiId,
        before.fiscalYearId,
        nextProcess ? before.userId : null
      );
    }
    const responseRow =
      body.isProcessOwner !== undefined
        ? await prisma.individualKPICascaded.findUniqueOrThrow({
            where: { id: before.id },
            include: {
              reviewingManager: { select: { id: true, name: true } },
              user: { select: { id: true, name: true, reportingManagerUserId: true } }
            }
          })
        : updated;
    await syncAssignmentSnapshotsToScorecards(prisma, {
      individualKpiIds: [before.id],
      weight: nextWeight,
      targetOutput: nextTarget
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update",
      entityType: "IndividualKPICascaded",
      entityId: responseRow.id,
      after: responseRow,
      source: req.path
    });
    res.json(responseRow);
  }
);

app.patch(
  "/api/scorecards/:id/target-output",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const body = z
      .object({
        targetOutput: z.number().nonnegative(),
        version: z.number().int().positive().optional()
      })
      .parse(req.body);

    try {
      const updated = await prisma.$transaction(async (tx) => {
        await lockScorecardForUpdate(tx, req.params.id);
        const before = await tx.individualScorecardSelfAssessment.findUnique({
          where: { id: req.params.id },
          include: {
            individualKpi: {
              include: {
                departmentKpi: {
                  include: { corporateKpi: true }
                }
              }
            }
          }
        });
        if (!before) {
          throw new Error("SCORECARD_NOT_FOUND");
        }
        const elevated = ["SystemAdmin", "CEO", "Manager"].includes(normalizeRoleName(req.user?.role ?? ""));
        if (before.individualKpi.userId !== req.user?.id && !elevated) {
          throw new Error("TARGET_FORBIDDEN");
        }
        if (body.version !== undefined && before.version !== body.version) {
          throw new ScorecardVersionConflictError();
        }

        const corp = before.individualKpi.departmentKpi.corporateKpi;
        const nextTarget = capPercentageTargetForMeasure(corp.measure, body.targetOutput);
        await tx.individualKPICascaded.update({
          where: { id: before.individualKpiId },
          data: { targetOutput: nextTarget }
        });
        await tx.individualScorecardSelfAssessment.update({
          where: { id: before.id },
          data: { targetOutput: nextTarget }
        });
        return recalculateScorecardRow(
          before.id,
          scorecardToMonths(before),
          corp.measure,
          before.status,
          {
            expectedVersion: body.version,
            client: tx
          }
        );
      });

      await writeAudit({
        prisma,
        actorId: req.user?.id,
        actorRole: req.user?.role,
        action: "update",
        entityType: "ScorecardTargetOutput",
        entityId: updated.id,
        after: { targetOutput: updated.targetOutput },
        source: req.path
      });
      res.json(updated);
    } catch (error) {
      if (error instanceof ScorecardVersionConflictError) {
        res.status(409).json({ error: error.message, code: error.code });
        return;
      }
      if (error instanceof ScorecardLockedError) {
        res.status(409).json({ error: error.message, code: error.code });
        return;
      }
      if (error instanceof Error && error.message === "SCORECARD_NOT_FOUND") {
        res.status(404).json({ error: "Scorecard not found" });
        return;
      }
      if (error instanceof Error && error.message === "TARGET_FORBIDDEN") {
        res.status(403).json({ error: "Only the assignee or a manager can update this target output." });
        return;
      }
      throw error;
    }
  }
);

app.patch(
  "/api/scorecards/:id/months",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
  const parsed = z
    .object({
      version: z.number().int().positive().optional(),
      month1: z.number().optional(),
      month2: z.number().optional(),
      month3: z.number().optional(),
      month4: z.number().optional(),
      month5: z.number().optional(),
      month6: z.number().optional(),
      month7: z.number().optional(),
      month8: z.number().optional(),
      month9: z.number().optional(),
      month10: z.number().optional(),
      month11: z.number().optional(),
      month12: z.number().optional(),
      narrative: z.string().optional()
    })
    .parse(req.body);
  const ifMatch = req.header("if-match");
  let versionFromHeader: number | undefined;
  if (ifMatch) {
    const match = /^W\/"(\d+)"$/.exec(ifMatch.trim());
    if (match) versionFromHeader = Number(match[1]);
  }
  const clientVersion = parsed.version ?? versionFromHeader;
  if (clientVersion === undefined) {
    res.status(400).json({ error: "version is required (body.version or If-Match: W/\"{version}\")" });
    return;
  }
  const before = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: req.params.id },
    include: {
      individualKpi: {
        include: {
          departmentKpi: {
            include: {
              corporateKpi: { include: { technicalCommittee: { select: { tcManagerUserId: true } } } },
              initiative: {
                include: {
                  technicalCommittee: { select: { tcManagerUserId: true } }
                }
              }
            }
          }
        }
      }
    }
  });
  if (!before) {
    res.status(404).json({ error: "Scorecard not found" });
    return;
  }
  if (before.individualKpi.userId !== req.user!.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (before.status === "Locked") {
    res.status(409).json({ error: "Locked scorecards cannot be edited", code: "SCORECARD_LOCKED" });
    return;
  }
  const corp = before.individualKpi.departmentKpi.corporateKpi;
  const initiative = before.individualKpi.departmentKpi.initiative;
  await ensureStandardsProcessOwnerForUserAssignments(req.user!.id, before.individualKpi.fiscalYearId);
  const assignmentRow = await prisma.individualKPICascaded.findUnique({
    where: { id: before.individualKpiId },
    select: { isProcessOwner: true, userId: true }
  });
  const lineOwnerUserId = resolveLineOwnerUserId(corp, initiative);
  const teamSize = await prisma.individualKPICascaded.count({
    where: {
      departmentKpiId: before.individualKpi.departmentKpiId,
      fiscalYearId: before.individualKpi.fiscalYearId,
      isActive: true
    }
  });
  const lineContext = {
    lineOwnerUserId,
    tcManagerUserId: resolveStandardsLineTcManagerUserId(
      corp,
      initiative
        ? {
            technicalCommitteeId: initiative.technicalCommitteeId,
            technicalCommittee: initiative.technicalCommittee
          }
        : null
    ),
    teamSize
  };
  if (
    scorecardMonthsReadOnly(corp, assignmentRow ?? before.individualKpi, lineContext)
  ) {
    res.status(403).json({
      error: "Only the KPI owner may enter official actuals for this line"
    });
    return;
  }
  const monthPatches = Object.fromEntries(
    (
      [
        "month1", "month2", "month3", "month4", "month5", "month6",
        "month7", "month8", "month9", "month10", "month11", "month12"
      ] as const
    )
      .filter((key) => parsed[key] !== undefined)
      .map((key) => [key, parsed[key] as number])
  ) as Record<string, number>;
  if (corp.measure === Measure.Percentage) {
    for (const key of Object.keys(monthPatches)) {
      const value = monthPatches[key];
      if (value !== undefined) {
        monthPatches[key] = capPercentageMeasureValue(value);
      }
    }
  }
  let financialOverrides: Record<string, number> | undefined;
  if (corp.useCanonicalFinancialValues && !before.individualKpi.isProcessOwner) {
    financialOverrides = {};
    const initiativeId = before.individualKpi.departmentKpi.corporateKpiInitiativeId;
    const canonicalMonths = await loadCanonicalFinancialMonths({
      corporateKpiId: corp.id,
      corporateKpiInitiativeId: initiativeId
    });
    canonicalMonths.forEach((value, index) => {
      financialOverrides![`month${index + 1}`] = value;
    });
  }
  const measure = corp.measure;

  let calculated;
  let syncedPeerScorecardIds: string[] = [];
  const assignment = assignmentRow ?? before.individualKpi;
  const shouldSyncCoAssignees =
    !corp.useCanonicalFinancialValues &&
    shouldSyncMonthsToCoAssignees(corp, assignment, lineContext);
  const shouldMirrorFinancial =
    corp.useCanonicalFinancialValues && assignment.isProcessOwner;

  try {
    const patchResult = await prisma.$transaction(async (tx) => {
      const result = await patchSelfScorecardMonths({
        scorecardId: req.params.id,
        clientVersion,
        monthPatches,
        financialOverrides,
        narrative: parsed.narrative,
        measure,
        currentStatus: before.status,
        client: tx,
        syncCoAssignees: shouldSyncCoAssignees
          ? {
              departmentKpiId: before.individualKpi.departmentKpiId,
              fiscalYearId: before.individualKpi.fiscalYearId
            }
          : undefined
      });
      let financialPeerIds: string[] = [];
      if (shouldMirrorFinancial) {
        const mirror = await mirrorOfficialMonthsToFinancialSsot({
          corporateKpiId: corp.id,
          corporateKpiInitiativeId: before.individualKpi.departmentKpi.corporateKpiInitiativeId,
          fiscalYearId: before.individualKpi.fiscalYearId,
          months: scorecardToMonths(result.scorecard),
          measure: corp.measure,
          client: tx
        });
        financialPeerIds = mirror.syncedScorecardIds.filter((id) => id !== result.scorecard.id);
      }
      return {
        scorecard: result.scorecard,
        syncedPeerScorecardIds: [
          ...new Set([...result.syncedPeerScorecardIds, ...financialPeerIds])
        ]
      };
    });
    calculated = patchResult.scorecard;
    syncedPeerScorecardIds = patchResult.syncedPeerScorecardIds;
  } catch (error) {
    if (error instanceof ScorecardVersionConflictError) {
      res.status(409).json({ error: error.message, code: error.code });
      return;
    }
    if (error instanceof ScorecardLockedError) {
      res.status(409).json({ error: error.message, code: error.code });
      return;
    }
    throw error;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "IndividualScorecardSelfAssessment",
    entityId: calculated.id,
    before,
    after: calculated,
    source: req.path
  });
  await notifyScorecardStatusTransition(
    calculated.id,
    before.status,
    calculated.status,
    req.user!.id
  );
  res.json({
    ...calculated,
    syncedPeerScorecards: syncedPeerScorecardIds.length,
    syncedPeerScorecardIds
  });
});

app.get(
  "/api/standards/tc-lines/:departmentKpiId/progress",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
    await ensureStandardsProcessOwnerForUserAssignments(req.user!.id, query.fiscalYearId);
    const ctx = await loadStandardsTcLineContext(req.params.departmentKpiId, query.fiscalYearId);
    if (!ctx.ok) {
      res.status(ctx.status).json({ error: ctx.error });
      return;
    }
    const elevated = req.user!.role === "SystemAdmin" || req.user!.role === "CEO";
    const ownerAssignment = ctx.assignments.find((row) => row.isProcessOwner);
    const canEdit = elevated || (await canUserEditStandardsRegister(ctx, req.user!.id, req.user!.role));
    const lastProject: StandardsTcLineProject | undefined = ctx.projects[0];
    const { lineTc, lineTechnicalCommitteeId } = resolveStandardsLineTechnicalCommittee(ctx);
    const technicalCommittees =
      ctx.corp.standardsKpiKind === StandardsKpiKind.SectorDeliverables && !lineTechnicalCommitteeId
        ? await prisma.technicalCommittee.findMany({
            orderBy: { code: "asc" },
            select: {
              id: true,
              code: true,
              name: true,
              tcManager: { select: { id: true, name: true } }
            }
          })
        : [];
    const assignees = ctx.assignments
      .map((row) => ({
        userId: row.userId,
        name: row.user.name,
        isProcessOwner: row.isProcessOwner,
        weight: row.weight,
        targetOutput: row.targetOutput,
        reviewingManager: row.reviewingManager
          ? { id: row.reviewingManager.id, name: row.reviewingManager.name }
          : null
      }))
      .sort((a, b) => {
        if (a.isProcessOwner !== b.isProcessOwner) return a.isProcessOwner ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    const processOwner = assignees.find((row) => row.isProcessOwner) ?? null;
    const tcManager = lineTc?.tcManager
      ? { id: lineTc.tcManager.id, name: lineTc.tcManager.name }
      : null;
    const { monthlyMatrix, monthlyMatrixByTechnicalCommittee, matrixSource } =
      await buildTcLineMonthlyMatrices(ctx);
    res.json({
      departmentKpiId: req.params.departmentKpiId,
      fiscalYearId: query.fiscalYearId,
      kpiTitle: ctx.kpiTitle,
      targetOutput: ownerAssignment?.targetOutput ?? ctx.departmentKpi.targetOutput,
      isStandardsKpi: true,
      standardsKpiKind: ctx.corp.standardsKpiKind,
      aggregationMode: ctx.corp.aggregationMode,
      technicalCommittee: lineTc
        ? {
            id: lineTc.id,
            code: lineTc.code,
            name: lineTc.name,
            manager: tcManager
          }
        : null,
      tcManager,
      processOwner,
      assignees,
      technicalCommittees: technicalCommittees.map((tc) => ({
        id: tc.id,
        code: tc.code,
        name: tc.name,
        manager: tc.tcManager ? { id: tc.tcManager.id, name: tc.tcManager.name } : null
      })),
      canEdit,
      assigneeCount: ctx.assignments.length,
      lastUpdatedAt: lastProject?.updatedAt ?? null,
      lastUpdatedBy: lastProject?.enteredBy ?? null,
      monthlyMatrix,
      monthlyMatrixByTechnicalCommittee,
      matrixSource,
      projects: ctx.projects
    });
  }
);

app.put(
  "/api/standards/tc-lines/:departmentKpiId/progress",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const body = standardsProgressPutSchema.parse(req.body);
    const editor = await assertStandardsLineEditor(
      req.params.departmentKpiId,
      body.fiscalYearId,
      req.user!.id,
      req.user!.role
    );
    if (!editor.ok) {
      res.status(editor.status).json({ error: editor.error });
      return;
    }
    const lineCtx = await loadStandardsTcLineContext(req.params.departmentKpiId, body.fiscalYearId);
    if (lineCtx.ok) {
      const { lineTechnicalCommitteeId } = resolveStandardsLineTechnicalCommittee(lineCtx);
      const tcManagerAssignment = lineCtx.assignments.find((row) => row.userId === req.user!.id);
      if (tcManagerAssignment) {
        await designateStandardsProcessOwnerForAssignment({
          departmentKpiId: req.params.departmentKpiId,
          fiscalYearId: body.fiscalYearId,
          assignmentId: tcManagerAssignment.id,
          userId: req.user!.id,
          technicalCommitteeId: lineTechnicalCommitteeId,
          isStandardsKpi: true,
          aggregationMode: lineCtx.corp.aggregationMode
        });
      }
    }
    const result = await saveStandardsTcLineProgress({
      departmentKpiId: req.params.departmentKpiId,
      fiscalYearId: body.fiscalYearId,
      enteredByUserId: req.user!.id,
      projects: body.projects,
      stageMonthCounts: body.stageMonthCounts
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "upsert",
      entityType: "StandardsProjectProgress",
      entityId: req.params.departmentKpiId,
      after: {
        fiscalYearId: body.fiscalYearId,
        projectCount: result.projects.length,
        syncedScorecardIds: result.syncedScorecardIds
      },
      source: req.path
    });
    if (lineCtx.ok) {
      await notifyStandardsProgressUpdated({
        departmentKpiId: req.params.departmentKpiId,
        fiscalYearId: body.fiscalYearId,
        actorId: req.user!.id,
        kpiTitle: lineCtx.kpiTitle,
        assigneeCount: result.assigneeCount
      });
    }
    res.json({
      departmentKpiId: req.params.departmentKpiId,
      fiscalYearId: body.fiscalYearId,
      syncedScorecardIds: result.syncedScorecardIds,
      months: result.months,
      assigneeCount: result.assigneeCount,
      lastUpdatedAt: result.lastUpdatedAt,
      lastUpdatedBy: result.lastUpdatedBy,
      projects: result.projects
    });
  }
);

app.post(
  "/api/standards/projects/:progressId/documents",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const body = z
      .object({
        language: z.enum(["en", "fr"]),
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        dataBase64: z.string().min(1)
      })
      .parse(req.body);
    const access = await loadStandardsProjectForEditor(
      req.params.progressId,
      req.user!.id,
      req.user!.role
    );
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    if (access.progress.proceduralStage !== StandardsStage.PublishedStandard) {
      res.status(400).json({ error: "Documents can only be attached to published standards (stage 7)" });
      return;
    }
    try {
      const stored = await saveEvidenceFile(body);
      const result = await upsertStandardsPublishedDocument({
        progressId: req.params.progressId,
        language: body.language,
        fileName: stored.fileName,
        fileUrl: stored.fileUrl,
        mimeType: stored.mimeType,
        fileHash: stored.fileHash,
        uploadedByUserId: req.user!.id
      });
      if (!result.ok) {
        await deleteEvidenceFileFromUrl(stored.fileUrl);
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(result.replaced ? 200 : 201).json(result.document);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Upload failed" });
    }
  }
);

app.delete(
  "/api/standards/projects/:progressId/documents/:language",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const language = z.enum(["en", "fr"]).parse(req.params.language);
    const access = await loadStandardsProjectForEditor(
      req.params.progressId,
      req.user!.id,
      req.user!.role
    );
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = await deleteStandardsPublishedDocument(req.params.progressId, language);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(204).end();
  }
);

app.get(
  "/api/scorecards/grid",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        level: z.enum(["individual", "department", "corporate"]),
        fiscalYearId: z.string().min(1),
        userId: z.string().min(1).optional(),
        departmentId: z.string().min(1).optional(),
        performanceView: z.enum(["self", "moderated", "moderation", "check"]).optional(),
        performanceSignal: z.enum(["self", "moderated"]).optional()
      })
      .parse(req.query);

    const role = normalizeRoleName(req.user?.role ?? "");
    const isElevated = ["SystemAdmin", "CEO", "Manager"].includes(role);

    if (query.level === "individual") {
      const targetUserId = query.userId ?? req.user!.id;
      if (query.performanceView === "moderation" && !isElevated) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      if (query.performanceView === "check" && targetUserId !== req.user!.id && !isElevated) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      if (query.performanceView === "moderated" && targetUserId !== req.user!.id && !isElevated) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      await ensureUserIndividualCascades(targetUserId, query.fiscalYearId);
      await maybeBalanceIndividualAssignmentWeights(targetUserId, query.fiscalYearId);
      await reconcileDraftPlanWeights(targetUserId, query.fiscalYearId);
      res.json(
        await loadIndividualScorecardGrid(targetUserId, query.fiscalYearId, {
          performanceView: query.performanceView ?? "self"
        })
      );
      return;
    }

    if (query.level === "department") {
      if (!query.departmentId) {
        res.status(400).json({ error: "departmentId is required for department scorecards" });
        return;
      }
      const signal: PerformanceSignal = query.performanceSignal ?? "moderated";
      res.json(await loadDepartmentScorecardGrid(query.departmentId, query.fiscalYearId, signal));
      return;
    }

    const signal: PerformanceSignal = query.performanceSignal ?? "moderated";
    res.json(await loadCorporateScorecardGrid(query.fiscalYearId, signal));
  }
);

app.get(
  "/api/scorecards/me",
  requireUser,
  requireEmployeeOrAdmin,
  async (req, res) => {
    const items = await prisma.individualScorecardSelfAssessment.findMany({
      where:
        req.user!.role === "SystemAdmin"
          ? {}
          : { individualKpi: { userId: req.user!.id } },
      include: {
        individualKpi: {
          include: {
            departmentKpi: {
              include: {
                department: true,
                initiative: true,
                corporateKpi: true
              }
            }
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    });
    res.json({
      count: items.length,
      items: items.map((row) => ({
        id: row.id,
        status: row.status,
        targetOutput: row.targetOutput,
        weight: row.weight,
        initiativeId: row.individualKpi.departmentKpi.corporateKpiInitiativeId,
        initiativeTitle: row.individualKpi.departmentKpi.initiative?.title ?? null,
        kpiTitle: lineTitle(
          row.individualKpi.departmentKpi.corporateKpi.title,
          row.individualKpi.departmentKpi.initiative?.title
        ),
        perspective: row.individualKpi.departmentKpi.corporateKpi.perspective,
        measure: row.individualKpi.departmentKpi.corporateKpi.measure,
        department: row.individualKpi.departmentKpi.department.name,
        cumulativeAchieve: row.cumulativeAchieve,
        cumulativeWeighted: row.cumulativeWeighted,
        updatedAt: row.updatedAt
      }))
    });
  }
);

app.get("/api/scorecards/:id", requireUser, async (req, res) => {
  const withOwner = await loadScorecardWithOwner(req.params.id);
  if (!withOwner) {
    res.status(404).json({ error: "Scorecard not found" });
    return;
  }
  if (!staffMayAccessScorecard(req, withOwner.individualKpi.userId)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const full = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: req.params.id },
    include: {
      individualKpi: {
        include: {
          departmentKpi: { include: { corporateKpi: true, department: true } }
        }
      }
    }
  });
  if (!full) {
    res.status(404).json({ error: "Scorecard not found" });
    return;
  }
  const corp = full.individualKpi.departmentKpi.corporateKpi;
  const initiativeId = full.individualKpi.departmentKpi.corporateKpiInitiativeId;
  const canonicalMonths = await loadCanonicalFinancialMonths({
    corporateKpiId: corp.id,
    corporateKpiInitiativeId: initiativeId
  });
  const canonicalMonthValues: Record<string, number> = {};
  canonicalMonths.forEach((value, index) => {
    canonicalMonthValues[String(index + 1)] = value;
  });
  const ownMonths = scorecardToMonths(full);
  const deptKpi = full.individualKpi.departmentKpi;
  const achievementTarget = achievementTargetFromAssignment({
    aggregationMode: corp.aggregationMode,
    departmentKpiTarget: deptKpi.targetOutput,
    assignmentTarget: full.targetOutput,
    corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
  });
  const metrics = computeScorecardMetrics(
    ownMonths,
    corp.measure,
    achievementTarget,
    full.weight
  );
  const { kri, ...persistedMetrics } = metrics;
  res.json({
    ...full,
    ...monthsToUpdateData(ownMonths),
    ...persistedMetrics,
    kri,
    bscMeta: {
      useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
      isProcessOwner: full.individualKpi.isProcessOwner,
      corporateKpiId: corp.id,
      applicabilityScope: corp.applicabilityScope,
      canonicalMonthValues
    }
  });
});

app.post("/api/scorecards/:id/narrative", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const payload = evidenceNarrativeInputSchema.parse(req.body);
  const withOwner = await loadScorecardWithOwner(req.params.id);
  if (!withOwner) {
    res.status(404).json({ error: "Scorecard not found" });
    return;
  }
  if (!staffMayEditScorecardEvidence(req, withOwner.individualKpi.userId)) {
    res.status(403).json({ error: "You can only edit your own evidence narrative" });
    return;
  }
  const scorecard = withOwner;
  if (scorecard.status === "Locked") {
    res.status(409).json({ error: "Locked scorecards cannot be edited" });
    return;
  }
  const upserted = await prisma.evidenceNarrative.upsert({
    where: { scorecardId: scorecard.id },
    create: { scorecardId: scorecard.id, blockers: "", ...payload },
    update: { blockers: "", ...payload }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "upsert",
    entityType: "EvidenceNarrative",
    entityId: upserted.id,
    after: upserted,
    source: req.path
  });
  res.status(201).json(upserted);
});

const createEvidenceArtifact = async (
  req: Request,
  scorecardId: string,
  payload: {
    fileName: string;
    fileUrl: string;
    mimeType?: string;
    fileHash?: string;
    valid?: boolean;
    complete?: boolean;
    timely?: boolean;
    independent?: boolean;
    confidence?: number;
  }
) => {
  const withOwner = await loadScorecardWithOwner(scorecardId);
  if (!withOwner) {
    return { status: 404 as const, error: "Scorecard not found" };
  }
  if (!staffMayEditScorecardEvidence(req, withOwner.individualKpi.userId)) {
    return { status: 403 as const, error: "You can only add evidence to your own scorecard" };
  }
  if (withOwner.status === "Locked") {
    return { status: 409 as const, error: "Locked scorecards cannot be edited" };
  }
  const created = await prisma.evidenceArtifact.create({
    data: {
      scorecardId: withOwner.id,
      fileName: payload.fileName,
      fileUrl: payload.fileUrl,
      mimeType: payload.mimeType,
      fileHash: payload.fileHash,
      valid: payload.valid ?? true,
      complete: payload.complete ?? true,
      timely: payload.timely ?? true,
      independent: payload.independent ?? true,
      confidence: payload.confidence ?? 0.85
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "create",
    entityType: "EvidenceArtifact",
    entityId: created.id,
    after: created,
    source: req.path
  });
  return { status: 201 as const, body: created };
};

app.post(
  "/api/scorecards/:id/evidence",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const payload = z
      .object({
        fileName: z.string().min(1),
        fileUrl: z.string().url(),
        mimeType: z.string().optional(),
        fileHash: z.string().optional(),
        valid: z.boolean().default(true),
        complete: z.boolean().default(true),
        timely: z.boolean().default(true),
        independent: z.boolean().default(true),
        confidence: z.number().min(0).max(1).default(0.85)
      })
      .parse(req.body);
    const result = await createEvidenceArtifact(req, req.params.id, payload);
    if (result.status !== 201) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.body);
  }
);

app.post(
  "/api/scorecards/:id/evidence/upload",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const payload = z
      .object({
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        dataBase64: z.string().min(1)
      })
      .parse(req.body);
    try {
      const stored = await saveEvidenceFile(payload);
      const result = await createEvidenceArtifact(req, req.params.id, {
        fileName: stored.fileName,
        fileUrl: stored.fileUrl,
        mimeType: stored.mimeType,
        fileHash: stored.fileHash
      });
      if (result.status !== 201) {
        await deleteEvidenceFileFromUrl(stored.fileUrl);
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result.body);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Upload failed" });
    }
  }
);

app.post(
  "/api/kpi-lines/:departmentKpiId/narrative",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
    const payload = evidenceNarrativeInputSchema.parse(req.body);
    if (!(await userMayAccessKpiLine(req, req.params.departmentKpiId, query.fiscalYearId))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    await ensureUserIndividualCascades(req.user!.id, query.fiscalYearId);
    const scorecard = await ensureViewerScorecardForKpiLine({
      departmentKpiId: req.params.departmentKpiId,
      fiscalYearId: query.fiscalYearId,
      viewerUserId: req.user!.id
    });
    if (!scorecard) {
      res.status(404).json({
        error: "You are not assigned to this KPI line. Complete the Plan phase assignment first."
      });
      return;
    }
    if (!staffMayEditScorecardEvidence(req, req.user!.id)) {
      res.status(403).json({ error: "You can only edit your own evidence narrative" });
      return;
    }
    if (scorecard.status === "Locked") {
      res.status(409).json({ error: "Locked scorecards cannot be edited" });
      return;
    }
    const upserted = await prisma.evidenceNarrative.upsert({
      where: { scorecardId: scorecard.id },
      create: { scorecardId: scorecard.id, blockers: "", ...payload },
      update: { blockers: "", ...payload }
    });
    res.status(201).json(upserted);
  }
);

app.post(
  "/api/kpi-lines/:departmentKpiId/evidence/upload",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
    if (!(await userMayAccessKpiLine(req, req.params.departmentKpiId, query.fiscalYearId))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const payload = z
      .object({
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        dataBase64: z.string().min(1)
      })
      .parse(req.body);
    await ensureUserIndividualCascades(req.user!.id, query.fiscalYearId);
    const scorecard = await ensureViewerScorecardForKpiLine({
      departmentKpiId: req.params.departmentKpiId,
      fiscalYearId: query.fiscalYearId,
      viewerUserId: req.user!.id
    });
    if (!scorecard) {
      res.status(404).json({
        error: "You are not assigned to this KPI line. Complete the Plan phase assignment first."
      });
      return;
    }
    if (scorecard.status === "Locked") {
      res.status(409).json({ error: "Locked scorecards cannot be edited" });
      return;
    }
    try {
      const stored = await saveEvidenceFile(payload);
      const result = await createEvidenceArtifact(req, scorecard.id, {
        fileName: stored.fileName,
        fileUrl: stored.fileUrl,
        mimeType: stored.mimeType,
        fileHash: stored.fileHash
      });
      if (result.status !== 201) {
        await deleteEvidenceFileFromUrl(stored.fileUrl);
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result.body);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Upload failed" });
    }
  }
);

app.get("/api/evidence-files/:storedName", requireUser, async (req, res) => {
  const file = await readEvidenceFile(req.params.storedName);
  if (!file) {
    res.status(404).json({ error: "File not found" });
    return;
  }
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${path.basename(req.params.storedName)}"`);
  res.send(file.buffer);
});

app.get("/api/scorecards/:id/evidence", requireUser, async (req, res) => {
  const withOwner = await loadScorecardWithOwner(req.params.id);
  if (!withOwner) {
    res.status(404).json({ error: "Scorecard not found" });
    return;
  }
  if (!staffMayAccessScorecard(req, withOwner.individualKpi.userId)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const assignment = await prisma.individualKPICascaded.findUnique({
    where: { id: withOwner.individualKpiId },
    select: { departmentKpiId: true, fiscalYearId: true }
  });
  if (!assignment) {
    res.status(404).json({ error: "Assignment not found" });
    return;
  }
  res.json(
    await loadKpiLineEvidence({
      departmentKpiId: assignment.departmentKpiId,
      fiscalYearId: assignment.fiscalYearId,
      actingUserId: req.user!.id
    })
  );
});

app.get(
  "/api/kpi-lines/resolve",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        corporateKpiId: z.string().min(1),
        initiativeId: z.string().min(1),
        departmentId: z.string().min(1),
        fiscalYearId: z.string().min(1)
      })
      .parse(req.query);
    const departmentKpiId = await resolveDepartmentKpiId({
      corporateKpiId: query.corporateKpiId,
      initiativeId: query.initiativeId,
      departmentId: query.departmentId,
      fiscalYearId: query.fiscalYearId
    });
    res.json({ departmentKpiId });
  }
);

app.get(
  "/api/corporate-kpis/:corporateKpiId/evidence",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        fiscalYearId: z.string().min(1),
        initiativeId: z.string().min(1).optional()
      })
      .parse(req.query);
    await ensureUserIndividualCascades(req.user!.id, query.fiscalYearId);
    res.json(
      await loadCorporateInitiativeEvidence({
        corporateKpiId: req.params.corporateKpiId,
        initiativeId: query.initiativeId ?? null,
        fiscalYearId: query.fiscalYearId,
        actingUserId: req.user!.id
      })
    );
  }
);

app.get(
  "/api/kpi-lines/:departmentKpiId/evidence",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        fiscalYearId: z.string().min(1)
      })
      .parse(req.query);
    if (!(await userMayAccessKpiLine(req, req.params.departmentKpiId, query.fiscalYearId))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    await ensureUserIndividualCascades(req.user!.id, query.fiscalYearId);
    res.json(
      await loadKpiLineEvidence({
        departmentKpiId: req.params.departmentKpiId,
        fiscalYearId: query.fiscalYearId,
        actingUserId: req.user!.id
      })
    );
  }
);

app.patch("/api/evidence/:id", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const payload = z
    .object({
      fileName: z.string().min(1).optional(),
      fileUrl: z.string().url().optional(),
      confidence: z.number().min(0).max(1).optional()
    })
    .parse(req.body);
  const check = await assertEvidenceOwner(req.params.id, req.user!.id);
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return;
  }
  const updated = await prisma.evidenceArtifact.update({
    where: { id: req.params.id },
    data: payload
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "EvidenceArtifact",
    entityId: updated.id,
    after: updated,
    source: req.path
  });
  res.json(updated);
});

app.delete("/api/evidence/:id", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const check = await assertEvidenceOwner(req.params.id, req.user!.id);
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return;
  }
  const artifact = await prisma.evidenceArtifact.findUnique({ where: { id: req.params.id } });
  if (artifact) {
    await deleteEvidenceFileFromUrl(artifact.fileUrl);
  }
  await prisma.evidenceArtifact.delete({ where: { id: req.params.id } });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "delete",
    entityType: "EvidenceArtifact",
    entityId: req.params.id,
    source: req.path
  });
  res.status(204).send();
});

app.post(
  "/api/moderation/:scorecardId/preliminary",
  requireManagerPlus,
  async (req, res) => {
    const payload = z
      .object({
        recommendation: z.enum(["Approved", "Moderated", "Draft"]).default("Moderated"),
        rationale: z.string().min(3)
      })
      .parse(req.body);
    const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
      where: { id: req.params.scorecardId }
    });
    if (!scorecard) {
      res.status(404).json({ error: "Scorecard not found" });
      return;
    }
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(scorecard.id);
    if (!ownerCheck.ok) {
      res.status(ownerCheck.status).json({ error: ownerCheck.error });
      return;
    }
    if (scorecard.status !== "Submitted") {
      res.status(409).json({ error: "Preliminary moderation requires Submitted status" });
      return;
    }
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "preliminary_moderation",
      entityType: "IndividualScorecardSelfAssessment",
      entityId: scorecard.id,
      before: scorecard,
      after: { recommendation: payload.recommendation, rationale: payload.rationale },
      source: req.path
    });
    res.status(201).json({ scorecardId: scorecard.id, ...payload });
  }
);

/**
 * Preliminary reviews — optional manager feedback / clarification notes on an
 * individual scorecard. Manager+ can view all reviews (including other
 * managers') but only CRU their own; employees view reviews on their own
 * scorecards and can add comments.
 */
app.get(
  "/api/preliminary-reviews",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        scorecardId: z.string().min(1).optional(),
        fiscalYearId: z.string().min(1).optional()
      })
      .parse(req.query);
    const items = await listPreliminaryReviews({
      viewer: req.user!,
      scorecardId: query.scorecardId,
      fiscalYearId: query.fiscalYearId
    });
    res.json({ count: items.length, items });
  }
);

app.post(
  "/api/scorecards/:scorecardId/preliminary-reviews",
  requireManagerPlus,
  async (req, res) => {
    const payload = z.object({ comment: z.string().trim().min(3) }).parse(req.body);
    const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
      where: { id: req.params.scorecardId }
    });
    if (!scorecard) {
      res.status(404).json({ error: "Scorecard not found" });
      return;
    }
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(scorecard.id);
    if (!ownerCheck.ok) {
      res.status(ownerCheck.status).json({ error: ownerCheck.error });
      return;
    }
    const created = await prisma.preliminaryReview.create({
      data: {
        scorecardId: scorecard.id,
        authorId: req.user!.id,
        comment: payload.comment
      }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "create",
      entityType: "PreliminaryReview",
      entityId: created.id,
      after: created,
      source: req.path
    });
    await notifyReviewCreated(created.id);
    const full = await loadReviewWithRelations(created.id);
    res.status(201).json(serializePreliminaryReview(full!, req.user!));
  }
);

app.patch("/api/preliminary-reviews/:id", requireManagerPlus, async (req, res) => {
  const payload = z
    .object({
      comment: z.string().trim().min(3).optional(),
      status: z.enum(["Open", "Closed"]).optional()
    })
    .refine((value) => value.comment !== undefined || value.status !== undefined, {
      message: "Provide a comment or status to update"
    })
    .parse(req.body);
  const before = await loadReviewWithRelations(req.params.id);
  if (!before) {
    res.status(404).json({ error: "Preliminary review not found" });
    return;
  }
  if (before.authorId !== req.user!.id) {
    res.status(403).json({ error: "You can only update your own preliminary reviews" });
    return;
  }
  const updated = await prisma.preliminaryReview.update({
    where: { id: req.params.id },
    data: {
      ...(payload.comment !== undefined ? { comment: payload.comment } : {}),
      ...(payload.status !== undefined ? { status: payload.status } : {})
    }
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action:
      payload.status !== undefined && payload.status !== before.status
        ? payload.status === "Closed"
          ? "close"
          : "reopen"
        : "update",
    entityType: "PreliminaryReview",
    entityId: updated.id,
    before: { comment: before.comment, status: before.status },
    after: { comment: updated.comment, status: updated.status },
    source: req.path
  });
  if (payload.status !== undefined && payload.status !== before.status) {
    await notifyReviewStatusChanged(updated.id, payload.status, req.user!.id);
  } else if (payload.comment !== undefined && payload.comment !== before.comment) {
    await notifyReviewUpdated(updated.id, req.user!.id);
  }
  const full = await loadReviewWithRelations(updated.id);
  res.json(serializePreliminaryReview(full!, req.user!));
});

app.post(
  "/api/preliminary-reviews/:id/comments",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const payload = z.object({ comment: z.string().trim().min(1) }).parse(req.body);
    const review = await loadReviewWithRelations(req.params.id);
    if (!review) {
      res.status(404).json({ error: "Preliminary review not found" });
      return;
    }
    const isOwner = review.scorecard.individualKpi.userId === req.user!.id;
    if (!isManagerPlusRole(req.user!.role) && !isOwner) {
      res.status(403).json({ error: "You can only comment on reviews of your own scorecard" });
      return;
    }
    const created = await prisma.preliminaryReviewComment.create({
      data: {
        reviewId: review.id,
        authorId: req.user!.id,
        comment: payload.comment
      }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "comment",
      entityType: "PreliminaryReview",
      entityId: review.id,
      after: { commentId: created.id, comment: created.comment },
      source: req.path
    });
    await notifyReviewComment(review.id, req.user!.id);
    const full = await loadReviewWithRelations(review.id);
    res.status(201).json(serializePreliminaryReview(full!, req.user!));
  }
);

app.get(
  "/api/preliminary-reviews/:id/history",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const review = await loadReviewWithRelations(req.params.id);
    if (!review) {
      res.status(404).json({ error: "Preliminary review not found" });
      return;
    }
    if (!viewerMaySeeReview(review, req.user!)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const logs = await prisma.auditLog.findMany({
      where: { entityType: "PreliminaryReview", entityId: review.id },
      orderBy: { createdAt: "desc" }
    });
    const actorIds = [...new Set(logs.map((log) => log.actorId).filter((id): id is string => !!id))];
    const actors = actorIds.length
      ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
      : [];
    const actorNameById = new Map(actors.map((actor) => [actor.id, actor.name]));
    res.json({
      reviewId: review.id,
      items: logs.map((log) => ({
        id: log.id,
        action: log.action,
        actorId: log.actorId,
        actorName: log.actorId ? actorNameById.get(log.actorId) ?? null : null,
        actorRole: log.actorRole,
        before: log.beforeJson ? JSON.parse(log.beforeJson) : null,
        after: log.afterJson ? JSON.parse(log.afterJson) : null,
        createdAt: log.createdAt.toISOString()
      }))
    });
  }
);

app.get(
  "/api/notifications",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z
      .object({
        unreadOnly: z.enum(["true", "false"]).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional()
      })
      .parse(req.query);
    const items = await listNotificationsForUser({
      userId: req.user!.id,
      unreadOnly: query.unreadOnly === "true",
      limit: query.limit
    });
    res.json({ count: items.length, items });
  }
);

app.get(
  "/api/notifications/summary",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const query = z.object({ fiscalYearId: z.string().min(1).optional() }).parse(req.query);
    const summary = await notificationSummaryForUser({
      userId: req.user!.id,
      fiscalYearId: query.fiscalYearId
    });
    res.json(summary);
  }
);

app.patch(
  "/api/notifications/:id/read",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const updated = await markNotificationRead(req.params.id, req.user!.id);
    if (!updated) {
      res.status(404).json({ error: "Notification not found" });
      return;
    }
    res.json({ id: updated.id, readAt: updated.readAt?.toISOString() ?? null });
  }
);

app.patch(
  "/api/notifications/read-all",
  requireUser,
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const count = await markAllNotificationsRead(req.user!.id);
    res.json({ marked: count });
  }
);

app.patch(
  "/api/moderation/:scorecardId/months",
  requireManagerPlus,
  async (req, res) => {
    const parsed = z
      .object({
        version: z.number().int().positive().optional(),
        month1: z.number().optional(),
        month2: z.number().optional(),
        month3: z.number().optional(),
        month4: z.number().optional(),
        month5: z.number().optional(),
        month6: z.number().optional(),
        month7: z.number().optional(),
        month8: z.number().optional(),
        month9: z.number().optional(),
        month10: z.number().optional(),
        month11: z.number().optional(),
        month12: z.number().optional(),
        moderatedWeight: z.number().optional(),
        copyFromSelf: z.boolean().optional()
      })
      .parse(req.body);
    const ifMatch = req.header("if-match");
    let versionFromHeader: number | undefined;
    if (ifMatch) {
      const match = /^W\/"(\d+)"$/.exec(ifMatch.trim());
      if (match) versionFromHeader = Number(match[1]);
    }
    const clientVersion = parsed.version ?? versionFromHeader;
    if (clientVersion === undefined) {
      res.status(400).json({ error: "version is required (body.version or If-Match: W/\"{version}\")" });
      return;
    }
    const before = await prisma.individualScorecardSelfAssessment.findUnique({
      where: { id: req.params.scorecardId },
      include: {
        moderatedBy: true,
        individualKpi: { include: { departmentKpi: { include: { corporateKpi: true } } } }
      }
    });
    if (!before) {
      res.status(404).json({ error: "Scorecard not found" });
      return;
    }
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(req.params.scorecardId);
    if (!ownerCheck.ok) {
      res.status(ownerCheck.status).json({ error: ownerCheck.error });
      return;
    }
    if (!["Submitted", "Moderated", "Approved"].includes(before.status)) {
      res.status(409).json({ error: "Moderated months can only be edited after self-evaluation is submitted" });
      return;
    }
    const canOverrideApproved = ["CEO", "SystemAdmin"].includes(normalizeRoleName(req.user?.role ?? ""));
    if (before.status === "Approved" && !canOverrideApproved) {
      res.status(409).json({
        error: "Approved moderated performance is locked. Only the CEO can override it.",
        code: "APPROVED_MODERATION_LOCKED"
      });
      return;
    }
    const measure = before.individualKpi.departmentKpi.corporateKpi.measure;
    const mergedMonths = buildModeratedMonthsFromPatch(before, parsed);
    let calculated;
    try {
      calculated = await patchModeratedScorecardMonths({
        scorecardId: req.params.scorecardId,
        clientVersion,
        mergedMonths,
        measure,
        currentStatus: before.status,
        moderatedWeight: parsed.moderatedWeight,
        moderatedById: req.user!.id
      });
    } catch (error) {
      if (error instanceof ScorecardVersionConflictError) {
        res.status(409).json({ error: error.message, code: error.code });
        return;
      }
      if (error instanceof ScorecardLockedError) {
        res.status(409).json({ error: error.message, code: error.code });
        return;
      }
      throw error;
    }
    const updated = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
      where: { id: calculated.id },
      include: { moderatedBy: true }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update_moderated_months",
      entityType: "IndividualScorecardSelfAssessment",
      entityId: updated.id,
      before,
      after: updated,
      source: req.path
    });
    await notifyScorecardStatusTransition(
      updated.id,
      before.status,
      calculated.status,
      req.user!.id
    );
    res.json(updated);
  }
);

app.post(
  "/api/moderation/bulk/months",
  requireManagerPlus,
  async (req, res) => {
    const payload = z
      .object({
        scorecardIds: z.array(z.string().min(1)).min(1),
        copyFromSelf: z.boolean().default(true)
      })
      .parse(req.body);

    const results: Array<{ scorecardId: string; ok: boolean; error?: string }> = [];
    for (const scorecardId of payload.scorecardIds) {
      try {
        const before = await prisma.individualScorecardSelfAssessment.findUnique({
          where: { id: scorecardId },
          include: { individualKpi: { include: { departmentKpi: { include: { corporateKpi: true } } } } }
        });
        if (!before) {
          results.push({ scorecardId, ok: false, error: "Scorecard not found" });
          continue;
        }
        const ownerCheck = await assertScorecardOwnerActiveForProcessing(scorecardId);
        if (!ownerCheck.ok) {
          results.push({ scorecardId, ok: false, error: ownerCheck.error });
          continue;
        }
        if (!["Submitted", "Moderated", "Approved"].includes(before.status)) {
          results.push({ scorecardId, ok: false, error: "Scorecard is not eligible for moderation" });
          continue;
        }
        const measure = before.individualKpi.departmentKpi.corporateKpi.measure;
        const mergedMonths = payload.copyFromSelf
          ? scorecardToMonths(before)
          : scorecardToModeratedMonths(before, { fallbackToSelf: true });
        let calculated;
        try {
          calculated = await patchModeratedScorecardMonths({
            scorecardId,
            clientVersion: before.version,
            mergedMonths,
            measure,
            currentStatus: before.status,
            moderatedById: req.user!.id
          });
        } catch (error) {
          if (error instanceof ScorecardVersionConflictError) {
            results.push({ scorecardId, ok: false, error: error.message });
            continue;
          }
          throw error;
        }
        const updated = await prisma.individualScorecardSelfAssessment.findUniqueOrThrow({
          where: { id: calculated.id },
          include: { moderatedBy: true }
        });
        await writeAudit({
          prisma,
          actorId: req.user?.id,
          actorRole: req.user?.role,
          action: "bulk_update_moderated_months",
          entityType: "IndividualScorecardSelfAssessment",
          entityId: updated.id,
          before,
          after: updated,
          source: req.path
        });
        await notifyScorecardStatusTransition(
          updated.id,
          before.status,
          calculated.status,
          req.user!.id
        );
        results.push({ scorecardId, ok: true });
      } catch (e) {
        results.push({
          scorecardId,
          ok: false,
          error: e instanceof Error ? e.message : "Failed"
        });
      }
    }
    const succeeded = results.filter((r) => r.ok).length;
    res.json({ total: payload.scorecardIds.length, succeeded, failed: results.length - succeeded, results });
  }
);

app.post(
  "/api/moderation/bulk/finalize",
  requireManagerPlus,
  async (req, res) => {
    const payload = z
      .object({
        scorecardIds: z.array(z.string().min(1)).min(1),
        rationale: z.string().min(3)
      })
      .parse(req.body);

    const results: Array<{ scorecardId: string; ok: boolean; error?: string }> = [];
    for (const scorecardId of payload.scorecardIds) {
      try {
        const before = await prisma.individualScorecardSelfAssessment.findUnique({
          where: { id: scorecardId }
        });
        if (!before) {
          results.push({ scorecardId, ok: false, error: "Scorecard not found" });
          continue;
        }
        const ownerCheck = await assertScorecardOwnerActiveForProcessing(scorecardId);
        if (!ownerCheck.ok) {
          results.push({ scorecardId, ok: false, error: ownerCheck.error });
          continue;
        }
        const transition = assertTransitionAllowed(before.status, "Approved");
        if (!transition.allowed) {
          results.push({ scorecardId, ok: false, error: transition.reason });
          continue;
        }
        const updated = await prisma.individualScorecardSelfAssessment.update({
          where: { id: scorecardId },
          data: { status: "Approved" }
        });
        await writeAudit({
          prisma,
          actorId: req.user?.id,
          actorRole: req.user?.role,
          action: "bulk_finalize_moderation",
          entityType: "IndividualScorecardSelfAssessment",
          entityId: updated.id,
          before,
          after: { ...updated, rationale: payload.rationale },
          source: req.path
        });
        await notifyScorecardStatusTransition(
          updated.id,
          before.status,
          updated.status,
          req.user!.id
        );
        results.push({ scorecardId, ok: true });
      } catch (e) {
        results.push({
          scorecardId,
          ok: false,
          error: e instanceof Error ? e.message : "Failed"
        });
      }
    }
    const succeeded = results.filter((r) => r.ok).length;
    res.json({ total: payload.scorecardIds.length, succeeded, failed: results.length - succeeded, results });
  }
);

app.post(
  "/api/moderation/:scorecardId/finalize",
  requireManagerPlus,
  async (req, res) => {
    const payload = z
      .object({
        rationale: z.string().min(3)
      })
      .parse(req.body);
    const before = await prisma.individualScorecardSelfAssessment.findUnique({
      where: { id: req.params.scorecardId }
    });
    if (!before) {
      res.status(404).json({ error: "Scorecard not found" });
      return;
    }
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(req.params.scorecardId);
    if (!ownerCheck.ok) {
      res.status(ownerCheck.status).json({ error: ownerCheck.error });
      return;
    }
    const transition = assertTransitionAllowed(before.status, "Approved");
    if (!transition.allowed) {
      res.status(409).json({ error: transition.reason });
      return;
    }
    const updated = await prisma.individualScorecardSelfAssessment.update({
      where: { id: req.params.scorecardId },
      data: { status: "Approved" }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "finalize_moderation",
      entityType: "IndividualScorecardSelfAssessment",
      entityId: updated.id,
      before,
      after: { ...updated, rationale: payload.rationale },
      source: req.path
    });
    await notifyScorecardStatusTransition(
      updated.id,
      before.status,
      updated.status,
      req.user!.id
    );
    res.json(updated);
  }
);

app.get("/api/moderation/performance-overview", requireManagerPlus, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1).optional()
    })
    .parse(req.query);

  let fiscalYearId = query.fiscalYearId;
  if (!fiscalYearId) {
    const active = await prisma.fiscalYear.findFirst({ where: { isActive: true }, orderBy: { year: "desc" } });
    fiscalYearId = active?.id;
  }
  if (!fiscalYearId) {
    res.status(400).json({ error: "No fiscal year configured" });
    return;
  }

  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }

  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        fiscalYearId,
        isActive: true
      }
    },
    include: {
      moderatedBy: true,
      individualKpi: {
        include: {
          user: { include: { department: true } },
          departmentKpi: {
            include: {
              department: true,
              initiative: true,
              corporateKpi: true
            }
          }
        }
      }
    },
    orderBy: { updatedAt: "desc" }
  });

  const userActiveById = await activeStatusByUserIds(
    scorecards.map((row) => row.individualKpi.userId)
  );

  const items = scorecards
    .map((row) => {
      const corp = row.individualKpi.departmentKpi.corporateKpi;
      const initiative = row.individualKpi.departmentKpi.initiative;
      const initiativeId = row.individualKpi.departmentKpi.corporateKpiInitiativeId;
      const measure = corp.measure;
      const deptKpi = row.individualKpi.departmentKpi;
      const achievementTarget = achievementTargetFromAssignment({
        aggregationMode: corp.aggregationMode,
        departmentKpiTarget: deptKpi.targetOutput,
        assignmentTarget: row.targetOutput,
        corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
      });
      const selfMonths = scorecardToMonths(row);
      const moderatedMonths = scorecardToModeratedMonths(row, { fallbackToSelf: true });
      const selfMetrics = computeScorecardMetrics(selfMonths, measure, achievementTarget, row.weight);
      const modMetrics = computeScorecardMetrics(
        moderatedMonths,
        measure,
        achievementTarget,
        effectiveModeratedWeight(row)
      );
      const diff = (mod: number, self: number) => Number((mod - self).toFixed(4));
      const userIsActive = userActiveById.get(row.individualKpi.userId) ?? true;

      return {
        scorecardId: row.id,
        version: row.version,
        status: row.status,
        userId: row.individualKpi.userId,
        userName: row.individualKpi.user.name,
        userIsActive,
        processingFrozen: !userIsActive,
        department: row.individualKpi.departmentKpi.department.name,
        corporateKpiId: corp.id,
        initiativeId,
        kpiNo: corp.no,
        kpiTitle: lineTitle(corp.title, initiative?.title),
        perspective: corp.perspective,
        measure,
        weight: row.weight,
        targetOutput: achievementTarget,
        months: selfMonths,
        moderatedMonths,
        q1Total: modMetrics.q1Total,
        q2Total: modMetrics.q2Total,
        q3Total: modMetrics.q3Total,
        q4Total: modMetrics.q4Total,
        q1Achieve: modMetrics.q1Achieve,
        q2Achieve: modMetrics.q2Achieve,
        q3Achieve: modMetrics.q3Achieve,
        q4Achieve: modMetrics.q4Achieve,
        q1Weighted: modMetrics.q1Weighted,
        q2Weighted: modMetrics.q2Weighted,
        q3Weighted: modMetrics.q3Weighted,
        q4Weighted: modMetrics.q4Weighted,
        cumulativeAchieve: modMetrics.cumulativeAchieve,
        cumulativeWeighted: modMetrics.cumulativeWeighted,
        self: {
          months: selfMonths,
          q1Total: selfMetrics.q1Total,
          q2Total: selfMetrics.q2Total,
          q3Total: selfMetrics.q3Total,
          q4Total: selfMetrics.q4Total,
          q1Achieve: selfMetrics.q1Achieve,
          q2Achieve: selfMetrics.q2Achieve,
          q3Achieve: selfMetrics.q3Achieve,
          q4Achieve: selfMetrics.q4Achieve,
          q1Weighted: selfMetrics.q1Weighted,
          q2Weighted: selfMetrics.q2Weighted,
          q3Weighted: selfMetrics.q3Weighted,
          q4Weighted: selfMetrics.q4Weighted,
          cumulativeTotal: selfMetrics.cumulativeTotal,
          cumulativeAchieve: selfMetrics.cumulativeAchieve,
          cumulativeWeighted: selfMetrics.cumulativeWeighted
        },
        moderated: {
          months: moderatedMonths,
          q1Total: modMetrics.q1Total,
          q2Total: modMetrics.q2Total,
          q3Total: modMetrics.q3Total,
          q4Total: modMetrics.q4Total,
          q1Achieve: modMetrics.q1Achieve,
          q2Achieve: modMetrics.q2Achieve,
          q3Achieve: modMetrics.q3Achieve,
          q4Achieve: modMetrics.q4Achieve,
          q1Weighted: modMetrics.q1Weighted,
          q2Weighted: modMetrics.q2Weighted,
          q3Weighted: modMetrics.q3Weighted,
          q4Weighted: modMetrics.q4Weighted,
          cumulativeTotal: modMetrics.cumulativeTotal,
          cumulativeAchieve: modMetrics.cumulativeAchieve,
          cumulativeWeighted: modMetrics.cumulativeWeighted,
          moderatedBy: row.moderatedBy
            ? { id: row.moderatedBy.id, name: row.moderatedBy.name }
            : null,
          moderatedAt: row.moderatedAt?.toISOString() ?? null
        },
        difference: {
          q1Achieve: diff(modMetrics.q1Achieve, selfMetrics.q1Achieve),
          q2Achieve: diff(modMetrics.q2Achieve, selfMetrics.q2Achieve),
          q3Achieve: diff(modMetrics.q3Achieve, selfMetrics.q3Achieve),
          q4Achieve: diff(modMetrics.q4Achieve, selfMetrics.q4Achieve),
          cumulativeAchieve: diff(modMetrics.cumulativeAchieve, selfMetrics.cumulativeAchieve),
          q1Weighted: diff(modMetrics.q1Weighted, selfMetrics.q1Weighted),
          q2Weighted: diff(modMetrics.q2Weighted, selfMetrics.q2Weighted),
          q3Weighted: diff(modMetrics.q3Weighted, selfMetrics.q3Weighted),
          q4Weighted: diff(modMetrics.q4Weighted, selfMetrics.q4Weighted),
          cumulativeWeighted: diff(modMetrics.cumulativeWeighted, selfMetrics.cumulativeWeighted)
        },
        kri: modMetrics.kri
      };
    })
    .sort((a, b) => a.kpiNo - b.kpiNo || a.userName.localeCompare(b.userName));

  res.json({
    fiscalYearId: fiscalYear.id,
    fiscalYear: fiscalYear.year,
    count: items.length,
    items
  });
});

async function managerMayManageKpiLine(
  req: Request,
  departmentKpiId: string,
  targetUserId?: string
): Promise<{ ok: true; line: NonNullable<Awaited<ReturnType<typeof loadDepartmentKpiLineContext>>> } | { ok: false; status: number; error: string }> {
  const line = await loadDepartmentKpiLineContext(departmentKpiId);
  if (!line) {
    return { ok: false, status: 404, error: "KPI line not found" };
  }
  const role = req.user!.role;
  if (role === "SystemAdmin" || role === "CEO" || role === "PMChampion") {
    return { ok: true, line };
  }
  const supervisorUserId = await resolveLineSupervisorUserId(departmentKpiId);
  if (supervisorUserId === req.user!.id) {
    return { ok: true, line };
  }
  if (targetUserId) {
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { reportingManagerUserId: true }
    });
    if (targetUser?.reportingManagerUserId === req.user!.id) {
      return { ok: true, line };
    }
  }
  return { ok: false, status: 403, error: "You are not allowed to manage assignees on this KPI line" };
}

async function loadDepartmentKpiLineContext(departmentKpiId: string) {
  return prisma.departmentKPICascaded.findUnique({
    where: { id: departmentKpiId },
    include: {
      corporateKpi: {
        select: {
          id: true,
          fiscalYearId: true,
          ownerUserId: true,
          supervisorUserId: true,
          measure: true,
          aggregationMode: true,
          isStandardsKpi: true,
          useCanonicalFinancialValues: true
        }
      },
      initiative: {
        select: {
          id: true,
          ownerUserId: true,
          supervisorUserId: true,
          technicalCommitteeId: true
        }
      }
    }
  });
}

app.get("/api/manager/supervised-kpi-lines", requireManagerPlus, async (req, res) => {
  const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
  const items = await listManagerSupervisedKpiLines(req.user!.id, req.user!.role, query.fiscalYearId);
  res.json({ fiscalYearId: query.fiscalYearId, count: items.length, items });
});

app.post("/api/manager/kpi-lines/:departmentKpiId/assignees", requireManagerPlus, async (req, res) => {
  const body = z
    .object({
      userId: z.string().min(1),
      fiscalYearId: z.string().min(1)
    })
    .parse(req.body);
  const access = await managerMayManageKpiLine(req, req.params.departmentKpiId, body.userId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }
  const { line } = access;
  if (line.corporateKpi.fiscalYearId !== body.fiscalYearId) {
    res.status(400).json({ error: "Fiscal year does not match this KPI line" });
    return;
  }
  const ownerUserId = line.initiative.ownerUserId ?? line.corporateKpi.ownerUserId;
  if (body.userId === ownerUserId) {
    res.status(400).json({ error: "KPI owner is already on this line" });
    return;
  }
  const supervisorUserId = await resolveLineSupervisorUserId(line.id);
  if (body.userId === supervisorUserId) {
    res.status(400).json({ error: "KPI supervisor cannot be added as an assignee" });
    return;
  }

  const initiativeId = line.corporateKpiInitiativeId;
  const currentAssignees = await prisma.corporateKpiInitiativeResponsibleUser.findMany({
    where: { corporateKpiInitiativeId: initiativeId, isAssignee: true },
    select: { userId: true }
  });
  const assigneeUserIds = [...new Set([...currentAssignees.map((row) => row.userId), body.userId])];
  const team = normalizeKpiTeamInput({
    ownerUserId,
    supervisorUserId: line.initiative.supervisorUserId ?? line.corporateKpi.supervisorUserId,
    assigneeUserIds
  });
  try {
    await syncInitiativeKpiTeam(initiativeId, team, body.fiscalYearId);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: line.corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (corporate && realInitiativesForCorporate(corporate, corporate.initiatives).length === 0) {
    const resolvedTeam = await teamWithPersistedSupervisor(team);
    await syncCorporateKpiTeam(corporate.id, resolvedTeam, body.fiscalYearId);
  }
  await syncProcessOwnerForDepartmentLine(line.id, body.fiscalYearId, ownerUserId);

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "assign",
    entityType: "DepartmentKPICascaded",
    entityId: line.id,
    after: { userId: body.userId, assigneeUserIds: team.assigneeUserIds },
    source: req.path
  });
  res.status(201).json({ departmentKpiId: line.id, userId: body.userId, assigneeUserIds: team.assigneeUserIds });
});

app.delete(
  "/api/manager/kpi-lines/:departmentKpiId/assignees/:userId",
  requireManagerPlus,
  async (req, res) => {
    const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
    const access = await managerMayManageKpiLine(req, req.params.departmentKpiId, req.params.userId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const { line } = access;
    const ownerUserId = line.initiative.ownerUserId ?? line.corporateKpi.ownerUserId;
    if (req.params.userId === ownerUserId) {
      res.status(400).json({ error: "Cannot remove the KPI owner from this line" });
      return;
    }

    const initiativeId = line.corporateKpiInitiativeId;
    const currentAssignees = await prisma.corporateKpiInitiativeResponsibleUser.findMany({
      where: { corporateKpiInitiativeId: initiativeId, isAssignee: true },
      select: { userId: true }
    });
    const assigneeUserIds = currentAssignees
      .map((row) => row.userId)
      .filter((id) => id !== req.params.userId);
    const team = normalizeKpiTeamInput({
      ownerUserId,
      supervisorUserId: line.initiative.supervisorUserId ?? line.corporateKpi.supervisorUserId,
      assigneeUserIds
    });
    try {
      await syncInitiativeKpiTeam(initiativeId, team, query.fiscalYearId);
    } catch (error) {
      if (error instanceof Error) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
    const corporate = await prisma.corporateKPI.findUnique({
      where: { id: line.corporateKpiId },
      include: { initiatives: { orderBy: { sortOrder: "asc" } } }
    });
    if (corporate && realInitiativesForCorporate(corporate, corporate.initiatives).length === 0) {
      const resolvedTeam = await teamWithPersistedSupervisor(team);
      await syncCorporateKpiTeam(corporate.id, resolvedTeam, query.fiscalYearId);
    }
    await prisma.individualKPICascaded.updateMany({
      where: {
        departmentKpiId: line.id,
        userId: req.params.userId,
        fiscalYearId: query.fiscalYearId,
        isActive: true
      },
      data: { isActive: false }
    });
    await pruneStaleUserIndividualCascades(req.params.userId, query.fiscalYearId);

    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "unassign",
      entityType: "DepartmentKPICascaded",
      entityId: line.id,
      after: { userId: req.params.userId, assigneeUserIds },
      source: req.path
    });
    res.status(204).send();
  }
);

app.get("/api/manager/performance-overview", requireManagerPlus, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1).optional(),
      orgWide: z
        .enum(["true", "false"])
        .optional()
        .transform((value) => value === "true")
    })
    .parse(req.query);

  const role = normalizeRoleName(req.user?.role ?? "");
  const managerId = req.user!.id;
  const canOrgWide = role === "SystemAdmin" || role === "CEO";
  const useOrgWide = canOrgWide && query.orgWide === true;

  let fiscalYearId = query.fiscalYearId;
  if (!fiscalYearId) {
    const active = await prisma.fiscalYear.findFirst({ where: { isActive: true }, orderBy: { year: "desc" } });
    fiscalYearId = active?.id;
  }
  if (!fiscalYearId) {
    res.status(400).json({ error: "No fiscal year configured" });
    return;
  }

  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }

  const managerUser = await prisma.user.findUnique({
    where: { id: managerId },
    select: { departmentId: true }
  });

  const individualKpiFilter: Prisma.IndividualKPICascadedWhereInput = {
    fiscalYearId,
    isActive: true,
    ...(useOrgWide
      ? {}
      : {
          OR: [
            { user: { reportingManagerUserId: managerId } },
            { reviewingManagerUserId: managerId }
          ]
        })
  };

  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: individualKpiFilter
    },
    include: {
      individualKpi: {
        include: {
          user: { include: { department: true } },
          departmentKpi: {
            include: {
              department: true,
              initiative: {
                include: {
                  owner: { select: { id: true, name: true } },
                  supervisor: { select: { id: true, name: true } },
                  responsibleUsers: {
                    where: { isAssignee: true },
                    include: { user: { select: { id: true, name: true } } }
                  }
                }
              },
              corporateKpi: {
                include: {
                  owner: { select: { id: true, name: true } },
                  supervisor: { select: { id: true, name: true } },
                  responsibleUsers: {
                    where: { isAssignee: true },
                    include: { user: { select: { id: true, name: true } } }
                  }
                }
              }
            }
          }
        }
      }
    },
    orderBy: { updatedAt: "desc" }
  });

  const responsibilityByDepartmentKpiId = new Map<string, LineResponsibilityDto>();
  const supervisorNameCache = new Map<string, { id: string; name: string } | null>();

  const resolveLineResponsibility = async (
    departmentKpiId: string,
    corp: Parameters<typeof lineResponsibilityDto>[0],
    initiative: Parameters<typeof lineResponsibilityDto>[1]
  ): Promise<LineResponsibilityDto> => {
    const cached = responsibilityByDepartmentKpiId.get(departmentKpiId);
    if (cached) return cached;

    const supervisorUserId = await resolveLineSupervisorUserId(departmentKpiId);
    let supervisor =
      initiative.supervisor ??
      corp.supervisor ??
      null;
    if (supervisorUserId && (!supervisor || supervisor.id !== supervisorUserId)) {
      if (!supervisorNameCache.has(supervisorUserId)) {
        const user = await prisma.user.findUnique({
          where: { id: supervisorUserId },
          select: { id: true, name: true }
        });
        supervisorNameCache.set(supervisorUserId, user);
      }
      supervisor = supervisorNameCache.get(supervisorUserId) ?? supervisor;
    }

    const dto = lineResponsibilityDto(corp, initiative, supervisor);
    responsibilityByDepartmentKpiId.set(departmentKpiId, dto);
    return dto;
  };

  const items = (
    await Promise.all(
      scorecards.map(async (row) => {
      const corp = row.individualKpi.departmentKpi.corporateKpi;
      const initiative = row.individualKpi.departmentKpi.initiative;
      const initiativeId = row.individualKpi.departmentKpi.corporateKpiInitiativeId;
      const departmentKpiId = row.individualKpi.departmentKpiId;
      const isDirectReport = row.individualKpi.user.reportingManagerUserId === managerId;
      const viaReviewingManager = row.individualKpi.reviewingManagerUserId === managerId;
      const employeeDeptId = row.individualKpi.user.departmentId;
      const kpiResponsibility = await resolveLineResponsibility(departmentKpiId, corp, initiative);
      const achievementTarget = achievementTargetFromAssignment({
        aggregationMode: corp.aggregationMode,
        departmentKpiTarget: row.individualKpi.departmentKpi.targetOutput,
        assignmentTarget: row.targetOutput,
        corporateKpiInitiativeId: initiativeId
      });
      return {
        scorecardId: row.id,
        status: row.status,
        userId: row.individualKpi.userId,
        userName: row.individualKpi.user.name,
        department: row.individualKpi.departmentKpi.department.name,
        crossDept:
          managerUser?.departmentId != null &&
          employeeDeptId != null &&
          managerUser.departmentId !== employeeDeptId,
        visibleViaReview: !isDirectReport && viaReviewingManager,
        corporateKpiId: corp.id,
        initiativeId,
        departmentKpiId,
        kpiNo: corp.no,
        kpiTitle: lineTitle(corp.title, initiative?.title),
        perspective: corp.perspective,
        measure: corp.measure,
        weight: row.weight,
        targetOutput: achievementTarget,
        kpiResponsibility,
        months: [
          row.month1, row.month2, row.month3, row.month4, row.month5, row.month6,
          row.month7, row.month8, row.month9, row.month10, row.month11, row.month12
        ],
        q1Total: row.q1Total,
        q2Total: row.q2Total,
        q3Total: row.q3Total,
        q4Total: row.q4Total,
        q1Achieve: row.q1Achieve,
        q2Achieve: row.q2Achieve,
        q3Achieve: row.q3Achieve,
        q4Achieve: row.q4Achieve,
        q1Weighted: row.q1Weighted,
        q2Weighted: row.q2Weighted,
        q3Weighted: row.q3Weighted,
        q4Weighted: row.q4Weighted,
        cumulativeAchieve: row.cumulativeAchieve,
        cumulativeWeighted: row.cumulativeWeighted,
        kri: computeScorecardMetrics(
          [
            row.month1, row.month2, row.month3, row.month4, row.month5, row.month6,
            row.month7, row.month8, row.month9, row.month10, row.month11, row.month12
          ],
          corp.measure,
          achievementTarget,
          row.weight
        ).kri
      };
    })
    )
  )
    .sort((a, b) => a.kpiNo - b.kpiNo || a.userName.localeCompare(b.userName));

  const directReportCount = useOrgWide
    ? await prisma.user.count({ where: { reportingManagerUserId: managerId, isActive: true } })
    : new Set(
        items
          .filter((item) => !item.visibleViaReview)
          .map((item) => item.userId)
      ).size;

  res.json({
    fiscalYearId: fiscalYear.id,
    fiscalYear: fiscalYear.year,
    scope: useOrgWide ? "org" : "team",
    directReportCount,
    submittedCount: items.filter((item) => item.status === "Submitted").length,
    count: items.length,
    items
  });
});

app.get("/api/manager/queue", requireManagerPlus, async (_req, res) => {
  const items = await prisma.individualScorecardSelfAssessment.findMany({
    where: { status: "Submitted" },
    include: {
      individualKpi: {
        include: {
          user: true,
          departmentKpi: {
            include: {
              department: true,
              initiative: true,
              corporateKpi: true
            }
          }
        }
      }
    },
    orderBy: { updatedAt: "asc" }
  });
  res.json({
    count: items.length,
    items: items.map((row) => ({
      scorecardId: row.id,
      status: row.status,
      userName: row.individualKpi.user.name,
      department: row.individualKpi.departmentKpi.department.name,
      initiativeId: row.individualKpi.departmentKpi.corporateKpiInitiativeId,
      initiativeTitle: row.individualKpi.departmentKpi.initiative?.title ?? null,
      kpiTitle: lineTitle(
        row.individualKpi.departmentKpi.corporateKpi.title,
        row.individualKpi.departmentKpi.initiative?.title
      ),
      cumulativeAchieve: row.cumulativeAchieve,
      cumulativeWeighted: row.cumulativeWeighted
    }))
  });
});

app.get(
  "/api/moderation/queue",
  requireManagerPlus,
  async (_req, res) => {
    const items = await prisma.individualScorecardSelfAssessment.findMany({
      where: { status: { in: ["Submitted", "Moderated"] } },
      include: {
        individualKpi: {
          include: {
            user: true,
            departmentKpi: {
              include: {
                initiative: true,
                corporateKpi: true
              }
            }
          }
        }
      },
      orderBy: { updatedAt: "asc" }
    });
    res.json({
      count: items.length,
      items: items.map((row) => ({
        scorecardId: row.id,
        status: row.status,
        userName: row.individualKpi.user.name,
        initiativeId: row.individualKpi.departmentKpi.corporateKpiInitiativeId,
        initiativeTitle: row.individualKpi.departmentKpi.initiative?.title ?? null,
        kpiTitle: lineTitle(
          row.individualKpi.departmentKpi.corporateKpi.title,
          row.individualKpi.departmentKpi.initiative?.title
        ),
        cumulativeAchieve: row.cumulativeAchieve,
        kriBand: deriveKriBand(row.cumulativeAchieve),
        outlierFlag: row.cumulativeAchieve > 120 || row.cumulativeAchieve < 50
      }))
    });
  }
);

const requireExecutiveView = requireManagerPlus;

app.get("/api/risk/overlays", requireUser, requireExecutiveView, async (_req, res) => {
  const rows = await prisma.individualScorecardSelfAssessment.findMany({
    include: {
      individualKpi: {
        include: {
          user: true
        }
      }
    },
    orderBy: { updatedAt: "desc" },
    take: 100
  });
  const overlays = rows.map((row) => ({
    scorecardId: row.id,
    userId: row.individualKpi.userId,
    userName: row.individualKpi.user.name,
    cumulativeAchieve: row.cumulativeAchieve,
    kriBand: deriveKriBand(row.cumulativeAchieve),
    targetProximityWarning: deriveTargetProximityWarning(row.cumulativeTotal, row.targetOutput),
    status: row.status
  }));
  res.json({ count: overlays.length, overlays });
});

app.get(
  "/api/reports/executive-dashboard",
  requireUser,
  requireExecutiveView,
  async (_req, res) => {
  const rows = await prisma.individualScorecardSelfAssessment.findMany();
  const total = rows.length;
  const moderatedOnly = rows.filter((r) => ["Moderated", "Approved", "Locked"].includes(r.status));
  const riskCounts = moderatedOnly.reduce(
    (acc, row) => {
      const band = deriveKriBand(row.cumulativeAchieve);
      acc[band] += 1;
      return acc;
    },
    { Green: 0, Yellow: 0, Red: 0 }
  );
  const avgWeighted =
    moderatedOnly.length === 0
      ? 0
      : moderatedOnly.reduce((sum, row) => sum + row.cumulativeWeighted, 0) / moderatedOnly.length;
  res.json({
    totalScorecards: total,
    moderatedScorecards: moderatedOnly.length,
    moderatedCoverage: total === 0 ? 0 : (moderatedOnly.length / total) * 100,
    averageModeratedWeightedScore: avgWeighted,
    riskCounts
  });
  }
);

const deriveAchievementStatus = (percent: number): "OK" | "ADDRESS" => {
  if (!Number.isFinite(percent)) return "ADDRESS";
  return percent >= 90 ? "OK" : "ADDRESS";
};

const MODERATED_STATUSES: ScorecardStatus[] = ["Moderated", "Approved", "Locked"];
const SUBMITTED_PLUS_STATUSES: ScorecardStatus[] = ["Submitted", "Moderated", "Approved", "Locked"];

const scorecardMonths = (row: {
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
}) => [
  row.month1, row.month2, row.month3, row.month4, row.month5, row.month6,
  row.month7, row.month8, row.month9, row.month10, row.month11, row.month12
];

const hasMonthlyActivity = (row: Parameters<typeof scorecardMonths>[0]) =>
  scorecardMonths(row).some((value) => Number(value) !== 0);

type DashboardScorecardRow = {
  targetOutput: number;
  weight: number;
  status: ScorecardStatus;
  individualKpi: {
    departmentKpi: {
      targetOutput: number;
      corporateKpiInitiativeId: string | null;
      corporateKpi: { measure: Measure; aggregationMode: KpiAggregationMode };
    };
  };
} & IndividualScorecardSelfAssessment;

const officialMetricsForDashboardRow = (row: DashboardScorecardRow) => {
  const deptKpi = row.individualKpi.departmentKpi;
  const corp = deptKpi.corporateKpi;
  const achievementTarget = achievementTargetFromAssignment({
    aggregationMode: corp.aggregationMode,
    departmentKpiTarget: deptKpi.targetOutput,
    assignmentTarget: row.targetOutput,
    corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
  });
  return officialScorecardSnapshot(row, corp.measure, row.targetOutput, row.weight, achievementTarget);
};

app.get("/api/reports/performance-dashboard", requireUser, requireExecutiveView, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1).optional(),
      departmentId: z.string().min(1).optional()
    })
    .parse(req.query);

  const [allFiscalYears, departmentsRef] = await Promise.all([
    prisma.fiscalYear.findMany({ orderBy: { year: "desc" } }),
    prisma.department.findMany({ orderBy: { name: "asc" } })
  ]);

  let fiscalYearId = query.fiscalYearId;
  if (!fiscalYearId) {
    const active = allFiscalYears.find((fy) => fy.isActive) ?? allFiscalYears[0];
    fiscalYearId = active?.id;
  }
  if (!fiscalYearId) {
    res.status(400).json({ error: "No fiscal year configured" });
    return;
  }

  const fiscalYear = allFiscalYears.find((fy) => fy.id === fiscalYearId);
  if (!fiscalYear) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }

  const scorecardWhere = {
    individualKpi: {
      fiscalYearId,
      isActive: true,
      ...(query.departmentId ? { departmentKpi: { departmentId: query.departmentId } } : {})
    }
  };

  const [scorecards, corporateKpiCount, departmentCascadeCount, individualAssignmentCount] = await Promise.all([
    prisma.individualScorecardSelfAssessment.findMany({
      where: scorecardWhere,
      include: {
        evidenceArtifacts: { select: { id: true } },
        evidenceNarrative: { select: { correctiveAction: true } },
        individualKpi: {
          include: {
            user: { include: { department: true } },
            departmentKpi: {
              include: {
                department: true,
                initiative: true,
                corporateKpi: true
              }
            }
          }
        }
      }
    }),
    prisma.corporateKPI.count({ where: { fiscalYearId } }),
    prisma.departmentKPICascaded.count({
      where: {
        corporateKpi: { fiscalYearId },
        ...(query.departmentId ? { departmentId: query.departmentId } : {})
      }
    }),
    prisma.individualKPICascaded.count({
      where: {
        fiscalYearId,
        isActive: true,
        ...(query.departmentId ? { departmentKpi: { departmentId: query.departmentId } } : {})
      }
    })
  ]);

  const totalScorecards = scorecards.length;
  const moderatedRows = scorecards.filter((row) => MODERATED_STATUSES.includes(row.status));
  const submittedPlusRows = scorecards.filter((row) => SUBMITTED_PLUS_STATUSES.includes(row.status));
  const approvedPlusRows = scorecards.filter((row) => ["Approved", "Locked"].includes(row.status));

  const avgWeighted =
    totalScorecards === 0
      ? 0
      : scorecards.reduce(
          (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeWeighted,
          0
        ) / totalScorecards;
  const avgAchieve =
    totalScorecards === 0
      ? 0
      : scorecards.reduce(
          (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeAchieve,
          0
        ) / totalScorecards;

  const kriCounts = scorecards.reduce(
    (acc, row) => {
      const status = deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve);
      acc[status] += 1;
      return acc;
    },
    { OK: 0, ADDRESS: 0 }
  );

  const riskCounts = moderatedRows.reduce(
    (acc, row) => {
      const band = deriveKriBand(officialMetricsForDashboardRow(row).cumulativeAchieve);
      acc[band] += 1;
      return acc;
    },
    { Green: 0, Yellow: 0, Red: 0 }
  );

  const statusFunnel = scorecards.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] || 0) + 1;
    return acc;
  }, {});

  const perspectives = ["Financial", "Customer", "InternalProcess", "LearningAndGrowth"] as const;
  const perspectiveBreakdown = perspectives.map((perspective) => {
    const rows = scorecards.filter(
      (row) => row.individualKpi.departmentKpi.corporateKpi.perspective === perspective
    );
    const moderated = rows.filter((row) => MODERATED_STATUSES.includes(row.status));
    const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
    const cumulativeWeighted = rows.reduce(
      (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeWeighted,
      0
    );
    const cumulativeAchieve =
      rows.length === 0
        ? 0
        : rows.reduce(
            (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeAchieve,
            0
          ) / rows.length;
    const moderatedWeighted =
      moderated.length === 0
        ? 0
        : moderated.reduce(
            (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeWeighted,
            0
          ) / moderated.length;
    const okCount = rows.filter(
      (row) => deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve) === "OK"
    ).length;
    return {
      perspective,
      lines: rows.length,
      totalWeight,
      cumulativeWeighted,
      averageAchieve: cumulativeAchieve,
      averageModeratedWeighted: moderatedWeighted,
      okCount,
      addressCount: rows.length - okCount
    };
  });

  const quarterTrend = (["Q1", "Q2", "Q3", "Q4"] as const).map((quarter) => {
    const achieveKey = `${quarter.toLowerCase()}Achieve` as keyof ReturnType<typeof officialMetricsForDashboardRow>;
    const weightedKey = `${quarter.toLowerCase()}Weighted` as keyof ReturnType<typeof officialMetricsForDashboardRow>;
    const achieves = scorecards.map((row) => Number(officialMetricsForDashboardRow(row)[achieveKey]) || 0);
    const weighteds = scorecards.map((row) => Number(officialMetricsForDashboardRow(row)[weightedKey]) || 0);
    return {
      quarter,
      averageAchieve: achieves.length === 0 ? 0 : achieves.reduce((a, b) => a + b, 0) / achieves.length,
      averageWeighted: weighteds.length === 0 ? 0 : weighteds.reduce((a, b) => a + b, 0) / weighteds.length,
      okCount: achieves.filter((value) => deriveAchievementStatus(value) === "OK").length,
      addressCount: achieves.filter((value) => deriveAchievementStatus(value) === "ADDRESS").length
    };
  });

  const byDepartment = scorecards.reduce<
    Record<string, { scorecards: number; moderated: number; totalWeighted: number; totalAchieve: number }>
  >((acc, row) => {
    const departmentName = row.individualKpi.departmentKpi.department.name;
    const official = officialMetricsForDashboardRow(row);
    if (!acc[departmentName]) {
      acc[departmentName] = { scorecards: 0, moderated: 0, totalWeighted: 0, totalAchieve: 0 };
    }
    acc[departmentName].scorecards += 1;
    acc[departmentName].totalWeighted += official.cumulativeWeighted;
    acc[departmentName].totalAchieve += official.cumulativeAchieve;
    if (MODERATED_STATUSES.includes(row.status)) {
      acc[departmentName].moderated += 1;
    }
    return acc;
  }, {});

  const departments = Object.entries(byDepartment)
    .map(([department, value]) => ({
      department,
      scorecards: value.scorecards,
      moderated: value.moderated,
      moderatedCoverage: value.scorecards === 0 ? 0 : (value.moderated / value.scorecards) * 100,
      averageWeighted: value.scorecards === 0 ? 0 : value.totalWeighted / value.scorecards,
      averageAchieve: value.scorecards === 0 ? 0 : value.totalAchieve / value.scorecards,
      okCount: scorecards.filter(
        (row) =>
          row.individualKpi.departmentKpi.department.name === department &&
          deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve) === "OK"
      ).length
    }))
    .sort((a, b) => b.averageWeighted - a.averageWeighted || a.department.localeCompare(b.department));

  const withActivity = scorecards.filter((row) => hasMonthlyActivity(row)).length;
  const withEvidence = scorecards.filter((row) => row.evidenceArtifacts.length > 0).length;
  const addressRows = scorecards.filter(
    (row) => deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve) === "ADDRESS"
  );
  const addressWithCorrective = addressRows.filter(
    (row) => row.evidenceNarrative?.correctiveAction?.trim()
  ).length;

  const planScore =
    corporateKpiCount === 0 ? 0 : Math.min(100, (individualAssignmentCount / Math.max(corporateKpiCount, 1)) * 100);
  const doScore =
    totalScorecards === 0
      ? 0
      : ((withActivity / totalScorecards) * 0.6 + (withEvidence / totalScorecards) * 0.4) * 100;
  const checkScore =
    totalScorecards === 0
      ? 0
      : ((submittedPlusRows.length / totalScorecards) * 0.4 +
          (moderatedRows.length / totalScorecards) * 0.4 +
          (approvedPlusRows.length / totalScorecards) * 0.2) *
        100;
  const actScore =
    addressRows.length === 0 ? 100 : (addressWithCorrective / addressRows.length) * 100;
  const pdcaIndex = (planScore + doScore + checkScore + actScore) / 4;

  const atRisk = scorecards
    .filter((row) => deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve) === "ADDRESS")
    .map((row) => {
      const corp = row.individualKpi.departmentKpi.corporateKpi;
      const initiative = row.individualKpi.departmentKpi.initiative;
      const official = officialMetricsForDashboardRow(row);
      return {
        scorecardId: row.id,
        userName: row.individualKpi.user.name,
        department: row.individualKpi.departmentKpi.department.name,
        kpiTitle: lineTitle(corp.title, initiative?.title),
        perspective: corp.perspective,
        cumulativeAchieve: official.cumulativeAchieve,
        cumulativeWeighted: official.cumulativeWeighted,
        status: row.status,
        hasCorrectiveAction: Boolean(row.evidenceNarrative?.correctiveAction?.trim())
      };
    })
    .sort((a, b) => a.cumulativeAchieve - b.cumulativeAchieve);

  const varianceHighlights = scorecards
    .map((row) => {
      const official = officialMetricsForDashboardRow(row);
      return {
        scorecardId: row.id,
        userName: row.individualKpi.user.name,
        department: row.individualKpi.departmentKpi.department.name,
        targetOutput: row.targetOutput,
        actualCumulative: official.cumulativeTotal,
        variancePercent:
          row.targetOutput === 0
            ? 0
            : ((row.targetOutput - official.cumulativeTotal) / row.targetOutput) * 100,
        cumulativeAchieve: official.cumulativeAchieve
      };
    })
    .filter((row) => row.variancePercent > 10)
    .sort((a, b) => b.variancePercent - a.variancePercent);

  const queueWhere = query.departmentId
    ? { individualKpi: { departmentKpi: { departmentId: query.departmentId } } }
    : {};

  const [managerQueueCount, moderationQueueCount, managerQueue, moderationQueue] = await Promise.all([
    prisma.individualScorecardSelfAssessment.count({ where: { status: "Submitted", ...queueWhere } }),
    prisma.individualScorecardSelfAssessment.count({
      where: { status: { in: ["Submitted", "Moderated"] }, ...queueWhere }
    }),
    prisma.individualScorecardSelfAssessment.findMany({
      where: { status: "Submitted", ...queueWhere },
      include: {
        individualKpi: {
          include: {
            user: true,
            departmentKpi: { include: { department: true, initiative: true, corporateKpi: true } }
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.individualScorecardSelfAssessment.findMany({
      where: { status: { in: ["Submitted", "Moderated"] }, ...queueWhere },
      include: {
        individualKpi: {
          include: {
            user: true,
            departmentKpi: { include: { initiative: true, corporateKpi: true } }
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    })
  ]);

  const multiYearTrend = await Promise.all(
    allFiscalYears.map(async (fy) => {
      const rows = await prisma.individualScorecardSelfAssessment.findMany({
        where: {
          individualKpi: {
            fiscalYearId: fy.id,
            isActive: true,
            ...(query.departmentId ? { departmentKpi: { departmentId: query.departmentId } } : {})
          }
        },
        include: {
          individualKpi: {
            include: {
              departmentKpi: {
                include: {
                  corporateKpi: { select: { measure: true, aggregationMode: true } }
                }
              }
            }
          }
        }
      });
      const moderated = rows.filter((row) => MODERATED_STATUSES.includes(row.status));
      return {
        fiscalYearId: fy.id,
        year: fy.year,
        scorecards: rows.length,
        moderatedScorecards: moderated.length,
        moderatedCoverage: rows.length === 0 ? 0 : (moderated.length / rows.length) * 100,
        averageWeighted:
          rows.length === 0
            ? 0
            : rows.reduce(
                (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeWeighted,
                0
              ) / rows.length,
        averageAchieve:
          rows.length === 0
            ? 0
            : rows.reduce(
                (sum, row) => sum + officialMetricsForDashboardRow(row).cumulativeAchieve,
                0
              ) / rows.length,
        okCount: rows.filter(
          (row) => deriveAchievementStatus(officialMetricsForDashboardRow(row).cumulativeAchieve) === "OK"
        ).length
      };
    })
  );

  res.json({
    filters: { fiscalYearId, departmentId: query.departmentId },
    fiscalYear: { id: fiscalYear.id, year: fiscalYear.year, isActive: fiscalYear.isActive },
    filterOptions: {
      fiscalYears: allFiscalYears.map((fy) => ({ id: fy.id, year: fy.year, isActive: fy.isActive })),
      departments: departmentsRef.map((dept) => ({ id: dept.id, name: dept.name }))
    },
    summary: {
      totalScorecards,
      submittedPlus: submittedPlusRows.length,
      submissionRate: totalScorecards === 0 ? 0 : (submittedPlusRows.length / totalScorecards) * 100,
      moderatedScorecards: moderatedRows.length,
      moderatedCoverage: totalScorecards === 0 ? 0 : (moderatedRows.length / totalScorecards) * 100,
      approvedPlus: approvedPlusRows.length,
      averageWeighted: avgWeighted,
      averageAchieve: avgAchieve,
      kriCounts,
      riskCounts,
      managerQueueCount,
      moderationQueueCount
    },
    pdca: {
      index: pdcaIndex,
      phases: {
        plan: {
          score: planScore,
          corporateKpis: corporateKpiCount,
          departmentCascades: departmentCascadeCount,
          individualAssignments: individualAssignmentCount
        },
        do: {
          score: doScore,
          withMonthlyActivity: withActivity,
          withEvidence,
          total: totalScorecards
        },
        check: {
          score: checkScore,
          submittedPlus: submittedPlusRows.length,
          moderated: moderatedRows.length,
          approvedPlus: approvedPlusRows.length,
          total: totalScorecards
        },
        act: {
          score: actScore,
          addressLines: addressRows.length,
          withCorrectiveAction: addressWithCorrective
        }
      }
    },
    perspectiveBreakdown,
    quarterTrend,
    statusFunnel,
    departments,
    atRisk,
    varianceHighlights,
    queues: {
      manager: {
        count: managerQueueCount,
        items: managerQueue.map((row) => ({
          scorecardId: row.id,
          userName: row.individualKpi.user.name,
          department: row.individualKpi.departmentKpi.department.name,
          kpiTitle: lineTitle(
            row.individualKpi.departmentKpi.corporateKpi.title,
            row.individualKpi.departmentKpi.initiative?.title
          ),
          cumulativeAchieve: row.cumulativeAchieve,
          status: row.status
        }))
      },
      moderation: {
        count: moderationQueueCount,
        items: moderationQueue.map((row) => ({
          scorecardId: row.id,
          userName: row.individualKpi.user.name,
          kpiTitle: lineTitle(
            row.individualKpi.departmentKpi.corporateKpi.title,
            row.individualKpi.departmentKpi.initiative?.title
          ),
          cumulativeAchieve: row.cumulativeAchieve,
          status: row.status,
          kriBand: deriveKriBand(row.cumulativeAchieve)
        }))
      }
    },
    multiYearTrend: multiYearTrend.sort((a, b) => a.year - b.year)
  });
});

app.get("/api/reports/quadrant-totals", requireUser, requireCeoOrManager, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1).optional(),
      departmentId: z.string().min(1).optional(),
      perspective: z.enum(BSC_PERSPECTIVES).optional(),
      sortView: z.enum(["Q1", "Q2", "Q3", "Q4", "halfYear", "allMonths", "cumulative"]).optional(),
      employeeLimit: z.coerce.number().int().positive().optional()
    })
    .parse(req.query);

  const [allFiscalYears, departmentsRef] = await Promise.all([
    prisma.fiscalYear.findMany({ orderBy: { year: "desc" } }),
    prisma.department.findMany({ orderBy: { name: "asc" } })
  ]);

  let fiscalYearId = query.fiscalYearId;
  if (!fiscalYearId) {
    const active = allFiscalYears.find((fy) => fy.isActive) ?? allFiscalYears[0];
    fiscalYearId = active?.id;
  }
  if (!fiscalYearId) {
    res.status(400).json({ error: "No fiscal year configured" });
    return;
  }

  const fiscalYear = allFiscalYears.find((fy) => fy.id === fiscalYearId);
  if (!fiscalYear) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }

  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        fiscalYearId,
        isActive: true,
        // Filter by employee home department (user profile), not KPI cascade dept.
        ...(query.departmentId ? { user: { departmentId: query.departmentId } } : {})
      }
    },
    include: {
      individualKpi: {
        include: {
          user: { include: { department: true, role: true } },
          departmentKpi: {
            include: {
              department: true,
              corporateKpi: true
            }
          }
        }
      }
    }
  });

  const visibleScorecards = scorecards.filter(
    (row) =>
      !isHiddenFromActPerformanceDecisions({
        email: row.individualKpi.user.email,
        roleName: row.individualKpi.user.role?.name
      })
  );

  const sortView = (query.sortView ?? "cumulative") as QuadrantViewKey;
  const report = buildQuadrantTotalsReport(visibleScorecards, {
    perspectiveFilter: query.perspective as BscPerspective | undefined,
    sortView,
    employeeLimit: query.employeeLimit
  });

  res.json({
    filters: {
      fiscalYearId,
      departmentId: query.departmentId,
      perspective: query.perspective,
      sortView,
      employeeLimit: query.employeeLimit
    },
    fiscalYear: { id: fiscalYear.id, year: fiscalYear.year, isActive: fiscalYear.isActive },
    filterOptions: {
      fiscalYears: allFiscalYears.map((fy) => ({ id: fy.id, year: fy.year, isActive: fy.isActive })),
      departments: departmentsRef.map((dept) => ({ id: dept.id, name: dept.name }))
    },
    ...report
  });
});

app.get("/api/act/adopted-scorecard", requireUser, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1),
      userId: z.string().min(1).optional(),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional()
    })
    .parse(req.query);

  const targetUserId = query.userId ?? req.user!.id;
  const role = normalizeRoleName(req.user?.role ?? "");
  const isElevated = ["Manager", "CEO", "SystemAdmin"].includes(role);

  if (targetUserId !== req.user!.id && !isElevated) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const result = await loadAdoptedActScorecard(
    targetUserId,
    query.fiscalYearId,
    query.reviewPhase ?? "YearEnd"
  );
  res.json(result);
});

app.get("/api/act/performance-decisions", requireUser, requireCeoOrManager, async (req, res) => {
  const query = z
    .object({
      fiscalYearId: z.string().min(1),
      departmentId: z.string().min(1).optional(),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional()
    })
    .parse(req.query);

  const result = await listActPerformanceDecisions(
    query.fiscalYearId,
    query.reviewPhase ?? "YearEnd",
    req.user!,
    query.departmentId
  );
  res.json(result);
});

app.post("/api/act/performance-decisions/:userId/submit", requireUser, requireCeoOrManager, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  if (role !== "Manager" && role !== "CEO" && role !== "SystemAdmin") {
    res.status(403).json({ error: "Only managers and the CEO can submit performance decisions" });
    return;
  }

  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      decision: z.enum(["REWARD", "PIP", "IDP"]),
      feedback: z.string().min(1).max(4000)
    })
    .parse(req.body);

  if (req.params.userId === req.user!.id) {
    res.status(403).json({ error: "You cannot submit a decision for yourself." });
    return;
  }

  const result = await submitManagerActDecision(
    req.params.userId,
    body.fiscalYearId,
    body.reviewPhase ?? "YearEnd",
    req.user!,
    { decision: body.decision, feedback: body.feedback }
  );

  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {})
    });
    return;
  }

  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "submit_manager_decision",
    entityType: "ActPerformanceDecision",
    entityId: result.row.id,
    after: {
      status: result.row.status,
      decision: result.row.managerDecision,
      moderatedScore: result.row.moderatedCumulativeScore
    },
    source: req.path
  });

  await notifyActPerformanceManagerSubmitted(result.row.id, req.user!.id);

  const employee = result.row;
  res.json(
    serializeActPerformanceDecision(
      employee,
      {
        selfCumulativeScore: employee.selfCumulativeScore,
        moderatedCumulativeScore: employee.moderatedCumulativeScore
      },
      {
        userId: employee.userId,
        userName: employee.user.name,
        department: employee.user.department?.name ?? "—",
        employeeRole: employee.user.role.name
      },
      body.fiscalYearId,
      body.reviewPhase ?? "YearEnd",
      req.user!
    )
  );
});

app.post("/api/act/performance-decisions/batch/adopt", requireUser, requireCeoOrManager, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  if (role !== "CEO" && role !== "SystemAdmin") {
    res.status(403).json({ error: "Only the CEO can adopt performance decisions" });
    return;
  }

  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      userIds: z.array(z.string().min(1)).min(1),
      comments: z.string().max(4000).optional()
    })
    .parse(req.body);

  const reviewPhase = body.reviewPhase ?? "YearEnd";

  const result = await ceoAdoptActDecisions(
    body.fiscalYearId,
    reviewPhase,
    req.user!.id,
    body.userIds,
    body.comments
  );

  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {})
    });
    return;
  }

  const updated: ReturnType<typeof serializeActPerformanceDecision>[] = [];

  for (const row of result.rows) {
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "ceo_adopt",
      entityType: "ActPerformanceDecision",
      entityId: row.id,
      after: { status: row.status, decision: row.managerDecision },
      source: req.path
    });

    await notifyActPerformanceCeoApproved(row.id, req.user!.id);

    if (row.managerDecision && row.managerFeedback) {
      await sendActPerformanceDecisionEmail({
        to: row.user.email,
        employeeName: row.user.name,
        fiscalYearLabel: `FY ${row.fiscalYear.year}`,
        decisionLabel: decisionTypeLabel(row.managerDecision),
        selfScore: row.selfCumulativeScore,
        moderatedScore: row.moderatedCumulativeScore,
        managerFeedback: row.managerFeedback,
        ceoComments: body.comments ?? row.ceoComments
      });
    }

    updated.push(
      serializeActPerformanceDecision(
        row,
        {
          selfCumulativeScore: row.selfCumulativeScore,
          moderatedCumulativeScore: row.moderatedCumulativeScore
        },
        {
          userId: row.userId,
          userName: row.user.name,
          department: row.user.department?.name ?? "—",
          employeeRole: row.user.role.name
        },
        body.fiscalYearId,
        reviewPhase,
        req.user!
      )
    );
  }

  res.json({ count: updated.length, items: updated });
});

app.post("/api/act/performance-decisions/batch/return", requireUser, requireCeoOrManager, async (req, res) => {
  const role = normalizeRoleName(req.user?.role ?? "");
  if (role !== "CEO" && role !== "SystemAdmin") {
    res.status(403).json({ error: "Only the CEO can return decisions for amendments" });
    return;
  }

  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      reviewPhase: z.enum(["MidYear", "YearEnd"]).optional(),
      entries: z
        .array(
          z.object({
            userId: z.string().min(1),
            comments: z.string().min(1).max(4000)
          })
        )
        .min(1),
      batchComments: z.string().min(1).max(4000).optional()
    })
    .parse(req.body);

  const reviewPhase = body.reviewPhase ?? "YearEnd";

  const entries = body.entries.map((entry) => ({
    userId: entry.userId,
    comments: entry.comments.trim() || body.batchComments?.trim() || ""
  }));

  const result = await ceoReturnActDecisionsForAmendments(
    body.fiscalYearId,
    reviewPhase,
    req.user!.id,
    entries
  );

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  const updated: ReturnType<typeof serializeActPerformanceDecision>[] = [];

  for (const row of result.rows) {
    const entryComments = entries.find((entry) => entry.userId === row.userId)?.comments ?? "";
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "ceo_return_for_amendments",
      entityType: "ActPerformanceDecision",
      entityId: row.id,
      after: { status: row.status, comments: entryComments },
      source: req.path
    });

    await notifyActPerformanceReturnedForAmendments(row.id, req.user!.id, entryComments);

    updated.push(
      serializeActPerformanceDecision(
        row,
        {
          selfCumulativeScore: row.selfCumulativeScore,
          moderatedCumulativeScore: row.moderatedCumulativeScore
        },
        {
          userId: row.userId,
          userName: row.user.name,
          department: row.user.department?.name ?? "—",
          employeeRole: row.user.role.name
        },
        body.fiscalYearId,
        reviewPhase,
        req.user!
      )
    );
  }

  res.json({ count: updated.length, items: updated });
});

app.get("/api/reports/strategy-dashboard", requireUser, requireExecutiveView, async (req, res) => {
  const query = z
    .object({
      strategicPeriodId: z.string().min(1).optional(),
      fiscalYearId: z.string().min(1).optional(),
      departmentId: z.string().min(1).optional(),
      startYear: z.coerce.number().int().positive().optional(),
      endYear: z.coerce.number().int().positive().optional()
    })
    .parse(req.query);
  if (
    query.startYear !== undefined &&
    query.endYear !== undefined &&
    query.startYear > query.endYear
  ) {
    res.status(400).json({ error: "startYear must be less than or equal to endYear" });
    return;
  }

  const scorecardWhere = {
    AND: [
      ...(query.departmentId ? [{ individualKpi: { departmentKpi: { departmentId: query.departmentId } } }] : []),
      ...(query.fiscalYearId ? [{ individualKpi: { fiscalYearId: query.fiscalYearId } }] : []),
      ...(query.strategicPeriodId
        ? [{ individualKpi: { fiscalYear: { strategicPeriodId: query.strategicPeriodId } } }]
        : []),
      ...(query.startYear !== undefined ? [{ individualKpi: { fiscalYear: { year: { gte: query.startYear } } } }] : []),
      ...(query.endYear !== undefined ? [{ individualKpi: { fiscalYear: { year: { lte: query.endYear } } } }] : [])
    ]
  };

  const [scorecards, fiscalYears, strategicPeriods, departmentsRef] = await Promise.all([
    prisma.individualScorecardSelfAssessment.findMany({
      where: scorecardWhere,
      include: {
        individualKpi: {
          include: {
            departmentKpi: {
              include: {
                corporateKpi: true,
                department: true
              }
            }
          }
        }
      }
    }),
    prisma.fiscalYear.findMany({
      include: { strategicPeriod: true },
      where: {
        ...(query.strategicPeriodId ? { strategicPeriodId: query.strategicPeriodId } : {}),
        ...(query.fiscalYearId ? { id: query.fiscalYearId } : {}),
        ...(query.startYear !== undefined ? { year: { gte: query.startYear } } : {}),
        ...(query.endYear !== undefined
          ? {
              year: {
                ...(query.startYear !== undefined ? { gte: query.startYear } : {}),
                lte: query.endYear
              }
            }
          : {})
      },
      orderBy: { year: "asc" }
    }),
    prisma.strategicPeriod.findMany({
      include: { fiscalYears: true },
      orderBy: { startYear: "asc" }
    }),
    prisma.department.findMany({
      orderBy: { name: "asc" }
    })
  ]);

  const moderated = scorecards.filter((row) => ["Moderated", "Approved", "Locked"].includes(row.status));
  const totalScorecards = scorecards.length;
  const moderatedScorecards = moderated.length;
  const moderatedCoverage = totalScorecards === 0 ? 0 : (moderatedScorecards / totalScorecards) * 100;
  const averageModeratedWeightedScore =
    moderatedScorecards === 0
      ? 0
      : moderated.reduce((sum, row) => sum + row.cumulativeWeighted, 0) / moderatedScorecards;
  const riskCounts = moderated.reduce(
    (acc, row) => {
      const band = deriveKriBand(row.cumulativeAchieve);
      acc[band] += 1;
      return acc;
    },
    { Green: 0, Yellow: 0, Red: 0 }
  );

  const goalMap = new Map<
    string,
    {
      goal: string;
      fiscalYearCount: number;
      strategicObjectiveCount: number;
      strategicOutcomeCount: number;
      keyStrategicActionCount: number;
      kpiCount: number;
      years: number[];
    }
  >();

  for (const fy of fiscalYears) {
    const goalKey = fy.goal.trim() || "Unspecified goal";
    const current = goalMap.get(goalKey) ?? {
      goal: goalKey,
      fiscalYearCount: 0,
      strategicObjectiveCount: 0,
      strategicOutcomeCount: 0,
      keyStrategicActionCount: 0,
      kpiCount: 0,
      years: []
    };

    current.fiscalYearCount += 1;
    current.years.push(fy.year);
    if (fy.strategicObjective.trim()) current.strategicObjectiveCount += 1;
    if (fy.strategicOutcome.trim()) current.strategicOutcomeCount += 1;
    if (fy.keyStrategicAction.trim()) current.keyStrategicActionCount += 1;
    if (fy.kpi.trim()) current.kpiCount += 1;

    goalMap.set(goalKey, current);
  }

  const goals = Array.from(goalMap.values())
    .map((item) => ({
      ...item,
      minYear: item.years.length > 0 ? Math.min(...item.years) : null,
      maxYear: item.years.length > 0 ? Math.max(...item.years) : null
    }))
    .sort((a, b) => b.fiscalYearCount - a.fiscalYearCount || a.goal.localeCompare(b.goal));

  const periodSummaries = strategicPeriods.map((period) => {
    const rows = fiscalYears.filter((fy) => fy.strategicPeriodId === period.id);
    return {
      id: period.id,
      name: period.name,
      startYear: period.startYear,
      endYear: period.endYear,
      fiscalYearCount: rows.length,
      completedFiscalYears: rows.filter((fy) => fy.year < new Date().getFullYear()).length
    };
  });

  const byDepartment = scorecards.reduce<Record<string, { scorecards: number; moderated: number }>>((acc, row) => {
    const departmentName = row.individualKpi.departmentKpi.department.name;
    if (!acc[departmentName]) {
      acc[departmentName] = { scorecards: 0, moderated: 0 };
    }
    acc[departmentName].scorecards += 1;
    if (["Moderated", "Approved", "Locked"].includes(row.status)) {
      acc[departmentName].moderated += 1;
    }
    return acc;
  }, {});

  res.json({
    filters: query,
    summary: {
      strategicPeriods: strategicPeriods.length,
      fiscalYears: fiscalYears.length,
      goals: goals.length,
      totalScorecards,
      moderatedScorecards,
      moderatedCoverage,
      averageModeratedWeightedScore,
      riskCounts
    },
    strategicPeriods: periodSummaries,
    filterOptions: {
      strategicPeriods: strategicPeriods.map((period) => ({
        id: period.id,
        name: period.name,
        startYear: period.startYear,
        endYear: period.endYear
      })),
      fiscalYears: fiscalYears.map((fy) => ({
        id: fy.id,
        year: fy.year,
        strategicPeriodId: fy.strategicPeriodId
      })),
      departments: departmentsRef.map((dept) => ({ id: dept.id, name: dept.name }))
    },
    trend: fiscalYears
      .map((fy) => {
        const rows = scorecards.filter((row) => row.individualKpi.fiscalYearId === fy.id);
        const moderatedRows = rows.filter((row) => ["Moderated", "Approved", "Locked"].includes(row.status));
        const avgModeratedWeighted =
          moderatedRows.length === 0
            ? 0
            : moderatedRows.reduce((sum, row) => sum + row.cumulativeWeighted, 0) / moderatedRows.length;
        const avgModeratedAchieve =
          moderatedRows.length === 0
            ? 0
            : moderatedRows.reduce((sum, row) => sum + row.cumulativeAchieve, 0) / moderatedRows.length;
        return {
          fiscalYearId: fy.id,
          year: fy.year,
          scorecards: rows.length,
          moderatedScorecards: moderatedRows.length,
          moderatedCoverage: rows.length === 0 ? 0 : (moderatedRows.length / rows.length) * 100,
          averageModeratedWeighted: avgModeratedWeighted,
          averageModeratedAchieve: avgModeratedAchieve
        };
      })
      .sort((a, b) => a.year - b.year),
    goals,
    departments: Object.entries(byDepartment)
      .map(([department, value]) => ({
        department,
        scorecards: value.scorecards,
        moderated: value.moderated,
        moderatedCoverage: value.scorecards === 0 ? 0 : (value.moderated / value.scorecards) * 100
      }))
      .sort((a, b) => b.scorecards - a.scorecards || a.department.localeCompare(b.department))
  });
});

app.get("/api/reports/standards-pipeline", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
  const report = await buildStandardsPipelineReport(query.fiscalYearId);
  if (!report) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  res.json(report);
});

app.get("/api/reports/financial-canonical", requireUser, requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
  const report = await buildFinancialCanonicalReport(query.fiscalYearId);
  if (!report) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  res.json(report);
});

app.get("/api/admin/reconciliation/scorecard-ssot", requireUser, requireExecutiveView, async (req, res) => {
  const query = z.object({ fiscalYearId: z.string().min(1) }).parse(req.query);
  const report = await runScorecardSsotReconciliation(query.fiscalYearId);
  if (!report) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  res.json(report);
});

app.post("/api/admin/reconciliation/scorecard-ssot/repair", requireUser, requireExecutiveView, async (req, res) => {
  const body = z
    .object({
      fiscalYearId: z.string().min(1),
      departmentKpiIds: z.array(z.string().min(1)).optional()
    })
    .parse(req.body);
  const result = await repairStandardsSsotDrift({
    fiscalYearId: body.fiscalYearId,
    departmentKpiIds: body.departmentKpiIds
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "repair",
    entityType: "ScorecardSsotReconciliation",
    entityId: body.fiscalYearId,
    after: result,
    source: req.path
  });
  res.json(result);
});

app.post("/api/admin/performance/sync", requireUser, requireExecutiveView, async (req, res) => {
  const body = z.object({ fiscalYearId: z.string().min(1) }).parse(req.body);
  let result;
  try {
    result = await runGlobalPerformanceSync(body.fiscalYearId);
  } catch (error) {
    if (error instanceof GlobalPerformanceSyncAlreadyRunningError) {
      res.status(409).json({ error: error.message, code: error.code });
      return;
    }
    throw error;
  }
  if (!result) {
    res.status(404).json({ error: "Fiscal year not found" });
    return;
  }
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "sync",
    entityType: "GlobalPerformanceSync",
    entityId: body.fiscalYearId,
    after: {
      financialLinesSynced: result.financialLinesSynced,
      sharedOutcomeLinesSynced: result.sharedOutcomeLinesSynced,
      standardsLinesRepaired: result.standardsLinesRepaired,
      scorecardsRecalculated: result.scorecardsRecalculated,
      moderatedRecalculated: result.moderatedRecalculated,
      syncedScorecardCount: result.syncedScorecardIds.length
    },
    source: req.path
  });
  res.json(result);
});

app.get("/api/reports/variance", requireUser, requireExecutiveView, async (_req, res) => {
  const rows = await prisma.individualScorecardSelfAssessment.findMany({
    include: { individualKpi: { include: { user: true } } }
  });
  const items = rows.map((row) => ({
    scorecardId: row.id,
    userId: row.individualKpi.userId,
    userName: row.individualKpi.user.name,
    targetOutput: row.targetOutput,
    actualCumulative: row.cumulativeTotal,
    varianceAmount: row.targetOutput - row.cumulativeTotal,
    variancePercent: row.targetOutput === 0 ? 0 : ((row.targetOutput - row.cumulativeTotal) / row.targetOutput) * 100
  }));
  res.json({ count: items.length, items });
});

app.get("/api/reports/bias-audit", requireUser, requireExecutiveView, async (_req, res) => {
  const rows = await prisma.individualScorecardSelfAssessment.findMany();
  const byStatus = rows.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] || 0) + 1;
    return acc;
  }, {});
  const distribution = {
    green: rows.filter((r) => deriveKriBand(r.cumulativeAchieve) === "Green").length,
    yellow: rows.filter((r) => deriveKriBand(r.cumulativeAchieve) === "Yellow").length,
    red: rows.filter((r) => deriveKriBand(r.cumulativeAchieve) === "Red").length
  };
  res.json({
    totalScorecards: rows.length,
    statusDistribution: byStatus,
    kriDistribution: distribution
  });
});

app.get("/api/reminders/preferences/me", requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const key = req.user?.id;
  if (!key) {
    res.status(401).json({ error: "Missing user context" });
    return;
  }
  let preference = await prisma.reminderPreference.findUnique({
    where: { userId: key }
  });
  if (!preference) {
    preference = await prisma.reminderPreference.create({
      data: {
        userId: key,
        enabled: true,
        channel: "email",
        timezone: "UTC",
        language: "en",
        digestMode: "daily_digest",
        frequency: "daily",
        triggerTypes: ["missing_entry", "pending_review"],
        sendTimeLocal: "09:00"
      }
    });
  }
  res.json(preference);
});

app.put("/api/reminders/preferences/me", requireRole([...STANDARD_APP_ROLES]), async (req, res) => {
  const key = req.user?.id;
  if (!key) {
    res.status(401).json({ error: "Missing user context" });
    return;
  }
  const payload = z
    .object({
      enabled: z.boolean(),
      timezone: z.string().min(1),
      language: z.string().min(2),
      digestMode: z.enum(["single", "daily_digest", "weekly_digest"]),
      frequency: z.enum(["daily", "weekly", "monthly", "custom"]),
      triggerTypes: z.array(z.string()).min(1),
      sendTimeLocal: z.string().regex(/^\d{2}:\d{2}$/)
    })
    .parse(req.body);
  const nextValue = await prisma.reminderPreference.upsert({
    where: { userId: key },
    create: { userId: key, channel: "email", ...payload },
    update: { channel: "email", ...payload }
  });
  await prisma.reminderSchedule.deleteMany({
    where: {
      reminderPreferenceId: nextValue.id
    }
  });
  await prisma.reminderSchedule.createMany({
    data: payload.triggerTypes.map((triggerType) => ({
      reminderPreferenceId: nextValue.id,
      triggerType,
      triggerOffsetDays: 0
    }))
  });
  await writeAudit({
    prisma,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: "update",
    entityType: "ReminderPreference",
    entityId: key,
    after: nextValue,
    source: req.path
  });
  res.json(nextValue);
});

app.post(
  "/api/reminders/preferences/me/test-email",
  requireRole([...STANDARD_APP_ROLES]),
  async (req, res) => {
    const key = req.user?.id;
    if (!key) {
      res.status(401).json({ error: "Missing user context" });
      return;
    }
    const preference = await prisma.reminderPreference.upsert({
      where: { userId: key },
      create: {
        userId: key,
        triggerTypes: ["missing_entry"],
        channel: "email",
        timezone: "UTC",
        language: "en",
        digestMode: "daily_digest",
        frequency: "daily",
        sendTimeLocal: "09:00"
      },
      update: {}
    });
    const payload = await prisma.reminderDispatchLog.create({
      data: {
        reminderPreferenceId: preference.id,
        recipient: key,
        trigger: "test_email",
        renderedTemplateVersion: "v1",
        deliveryStatus: "queued",
        sentAt: new Date()
      }
    });
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "test_send",
      entityType: "ReminderDispatchLog",
      entityId: payload.id,
      after: payload,
      source: req.path
    });
    res.status(202).json(payload);
  }
);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
    return;
  }

  const prismaCode =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: string }).code)
      : undefined;
  if (prismaCode === "P2002") {
    const target =
      typeof error === "object" && error !== null && "meta" in error
        ? (error as { meta?: { target?: string[] } }).meta?.target?.join(", ")
        : undefined;
    res.status(409).json({
      error: target ? `Unique constraint failed on: ${target}` : "Unique constraint failed"
    });
    return;
  }
  if (prismaCode === "P2003") {
    res.status(409).json({
      error: "Operation violates a relationship constraint"
    });
    return;
  }
  if (prismaCode === "P2025") {
    res.status(404).json({
      error: "Requested record was not found"
    });
    return;
  }

  const message = error instanceof Error ? error.message : "Internal server error";
  console.error("Unhandled API error:", error);
  res.status(500).json({ error: message });
});

export { app };
