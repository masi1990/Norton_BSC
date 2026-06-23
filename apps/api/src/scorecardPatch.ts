import type { Measure, ScorecardStatus } from "#prisma";
import { prisma } from "./prisma.js";
import { lockScorecardForUpdate } from "./scorecardLock.js";
import {
  recalculateScorecardRow,
  recalculateModeratedScorecardRow,
  scorecardToMonths,
  scorecardToModeratedMonths,
  syncSharedOutcomeMonthsToCoAssignees,
  type MonthField,
  ScorecardLockedError,
  ScorecardVersionConflictError
} from "./sharedKpiPerformance.js";

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const satisfies readonly MonthField[];

export type MonthPatchInput = Partial<Record<MonthField, number>>;

export function mergeMonthPatches(
  baseMonths: number[],
  patches: MonthPatchInput,
  overrides?: MonthPatchInput
): number[] {
  const merged = [...baseMonths];
  for (const key of MONTH_KEYS) {
    const value = overrides?.[key] ?? patches[key];
    if (typeof value === "number") {
      merged[Number(key.replace("month", "")) - 1] = value;
    }
  }
  return merged;
}

/** Atomic self-performance month patch with row lock + optimistic version (safe for concurrent tabs). */
export async function patchSelfScorecardMonths(input: {
  scorecardId: string;
  clientVersion: number;
  monthPatches: MonthPatchInput;
  financialOverrides?: MonthPatchInput;
  narrative?: string;
  measure: Measure;
  currentStatus: ScorecardStatus;
  /** When set, copy merged months to all co-assignees on a SharedOutcome line (process owner SSOT). */
  syncCoAssignees?: {
    departmentKpiId: string;
    fiscalYearId: string;
  };
}) {
  return prisma.$transaction(async (tx) => {
    await lockScorecardForUpdate(tx, input.scorecardId);
    const before = await tx.individualScorecardSelfAssessment.findUnique({
      where: { id: input.scorecardId }
    });
    if (!before) {
      throw new Error("Scorecard not found");
    }
    const mergedMonths = mergeMonthPatches(
      scorecardToMonths(before),
      input.monthPatches,
      input.financialOverrides
    );
    const updated = await recalculateScorecardRow(
      input.scorecardId,
      mergedMonths,
      input.measure,
      input.currentStatus,
      {
        expectedVersion: input.clientVersion,
        client: tx,
        narrative: input.narrative
      }
    );
    if (input.syncCoAssignees) {
      await syncSharedOutcomeMonthsToCoAssignees({
        departmentKpiId: input.syncCoAssignees.departmentKpiId,
        fiscalYearId: input.syncCoAssignees.fiscalYearId,
        months: scorecardToMonths(updated),
        measure: input.measure,
        sourceScorecardId: updated.id,
        client: tx
      });
    }
    return updated;
  });
}

/** Atomic moderated month patch with row lock + optimistic version. */
export async function patchModeratedScorecardMonths(input: {
  scorecardId: string;
  clientVersion: number;
  mergedMonths: number[];
  measure: Measure;
  currentStatus: ScorecardStatus;
  moderatedWeight?: number;
  moderatedById: string;
}) {
  return prisma.$transaction(async (tx) => {
    await lockScorecardForUpdate(tx, input.scorecardId);
    return recalculateModeratedScorecardRow(
      input.scorecardId,
      input.mergedMonths,
      input.measure,
      input.currentStatus,
      {
        expectedVersion: input.clientVersion,
        client: tx,
        moderatedWeight: input.moderatedWeight,
        moderatedById: input.moderatedById
      }
    );
  });
}

export function buildModeratedMonthsFromPatch(
  before: Parameters<typeof scorecardToModeratedMonths>[0],
  parsed: MonthPatchInput & { copyFromSelf?: boolean }
): number[] {
  if (parsed.copyFromSelf) {
    return scorecardToMonths(before);
  }
  const mergedMonths = scorecardToModeratedMonths(before, { fallbackToSelf: true });
  return mergeMonthPatches(mergedMonths, parsed);
}

export { ScorecardLockedError, ScorecardVersionConflictError };
