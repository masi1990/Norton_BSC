import { KpiAggregationMode } from "#prisma";
import { prisma } from "./prisma.js";

export function resolveCorporateAggregationMode(input: {
  aggregationMode?: KpiAggregationMode;
  useCanonicalFinancialValues?: boolean;
  isStandardsKpi?: boolean;
  hasRealInitiatives?: boolean;
}): KpiAggregationMode {
  if (input.isStandardsKpi) {
    return KpiAggregationMode.SharedOutcome;
  }
  if (input.useCanonicalFinancialValues) {
    return input.hasRealInitiatives
      ? KpiAggregationMode.DecomposedSum
      : KpiAggregationMode.SharedOutcome;
  }
  return input.aggregationMode ?? KpiAggregationMode.IndependentWeighted;
}

export async function validateReportingManagerAssignment(
  userId: string,
  reportingManagerUserId: string | null | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (reportingManagerUserId == null || reportingManagerUserId === "") {
    return { ok: true };
  }
  if (reportingManagerUserId === userId) {
    return { ok: false, error: "User cannot be their own reporting manager" };
  }
  const manager = await prisma.user.findUnique({ where: { id: reportingManagerUserId } });
  if (!manager) {
    return { ok: false, error: "Reporting manager not found" };
  }
  return { ok: true };
}

export async function validateReviewingManagerAssignment(
  reviewingManagerUserId: string | null | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (reviewingManagerUserId == null || reviewingManagerUserId === "") {
    return { ok: true };
  }
  const manager = await prisma.user.findUnique({ where: { id: reviewingManagerUserId } });
  if (!manager) {
    return { ok: false, error: "Reviewing manager not found" };
  }
  return { ok: true };
}
