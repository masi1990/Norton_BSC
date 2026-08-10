import type {
  ActPerformanceDecisionStatus,
  ActPerformanceDecisionType,
  PerformanceReviewPhase,
  Prisma
} from "#prisma";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import { assertUserActiveForProcessing } from "./userAccount.js";
import { buildQuadrantTotalsReport, type QuadrantViewKey } from "./quadrantTotalsReport.js";

/** Moderated score at or above this band → Reward (100–80). */
export const REWARD_THRESHOLD = 80;
/** Moderated score at or above this band (and below Reward) → IDP (79–60). */
export const IDP_THRESHOLD = 60;

export const PERFORMANCE_REVIEW_PHASES = ["MidYear", "YearEnd"] as const;

export const scoreViewForReviewPhase = (phase: PerformanceReviewPhase): QuadrantViewKey =>
  phase === "MidYear" ? "halfYear" : "cumulative";

export const reviewPhaseLabel = (phase: PerformanceReviewPhase) =>
  phase === "MidYear" ? "Half-year review" : "Year-end review";

export const scoreViewLabelForReviewPhase = (phase: PerformanceReviewPhase) =>
  phase === "MidYear" ? "Half-year moderated (M1–6)" : "Year-end moderated (full year)";

export const suggestDecisionFromScore = (
  moderatedScore: number
): ActPerformanceDecisionType => {
  if (moderatedScore >= REWARD_THRESHOLD) return "REWARD";
  if (moderatedScore >= IDP_THRESHOLD) return "IDP";
  return "PIP";
};

export type ActPerformanceDecisionDto = {
  id: string | null;
  userId: string;
  userName: string;
  department: string;
  fiscalYearId: string;
  reviewPhase: PerformanceReviewPhase;
  scoreViewLabel: string;
  selfCumulativeScore: number;
  moderatedCumulativeScore: number;
  suggestedDecision: ActPerformanceDecisionType;
  managerDecision: ActPerformanceDecisionType | null;
  managerFeedback: string | null;
  managerSubmittedAt: string | null;
  managerSubmittedBy: { id: string; name: string } | null;
  status: ActPerformanceDecisionStatus;
  ceoComments: string | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  amendmentRequestedAt: string | null;
  amendmentRequestedBy: { id: string; name: string } | null;
  canManagerSubmit: boolean;
  canCeoAdopt: boolean;
  canCeoReturn: boolean;
  employeeIsActive: boolean;
  processingFrozen: boolean;
  midYearDecision?: {
    managerDecision: ActPerformanceDecisionType | null;
    status: ActPerformanceDecisionStatus;
    ceoApprovedAt: string | null;
  } | null;
};

export type MidYearDecisionSummary = {
  managerDecision: ActPerformanceDecisionType | null;
  status: ActPerformanceDecisionStatus;
  ceoApprovedAt: string | null;
};

export const isMidYearAdopted = (midYear: MidYearDecisionSummary | null | undefined): boolean =>
  midYear?.status === "CeoApproved";

export const midYearGateError = () =>
  "Half-year performance decision must be CEO-adopted before year-end decisions can proceed.";

const decisionInclude = {
  user: { include: { department: true, role: true } },
  fiscalYear: true,
  managerSubmittedBy: { select: { id: true, name: true } },
  ceoApprovedBy: { select: { id: true, name: true } },
  amendmentRequestedBy: { select: { id: true, name: true } }
} satisfies Prisma.ActPerformanceDecisionInclude;

export type ActPerformanceDecisionRow = Prisma.ActPerformanceDecisionGetPayload<{
  include: typeof decisionInclude;
}>;

const isManagerRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "SystemAdmin";
};

const isCeoRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
};

const isManagerTierEmployeeRole = (role: string) => normalizeRoleName(role) === "Manager";

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "admin@example.com").trim().toLowerCase();

/** Hide SystemAdmin / bootstrap admin from Act performance decision employee lists. */
export const isHiddenFromActPerformanceDecisions = (user: {
  email?: string | null;
  roleName?: string | null;
}): boolean => {
  const role = normalizeRoleName(user.roleName ?? "");
  if (role === "SystemAdmin") return true;
  const email = (user.email ?? "").trim().toLowerCase();
  return Boolean(email) && email === ADMIN_EMAIL;
};

export const canSubmitManagerActDecision = (
  viewer: { id: string; role: string },
  employee: { userId: string; role: string },
  status: ActPerformanceDecisionStatus | "PendingManager"
) => {
  if (viewer.id === employee.userId) return false;
  if (status !== "PendingManager" && status !== "ReturnedForAmendments") return false;

  const viewerRole = normalizeRoleName(viewer.role);
  if (isManagerRole(viewerRole)) return true;
  if (isCeoRole(viewerRole) && isManagerTierEmployeeRole(employee.role)) return true;
  return false;
};

export const serializeActPerformanceDecision = (
  row: ActPerformanceDecisionRow | null,
  scores: { selfCumulativeScore: number; moderatedCumulativeScore: number },
  employee: {
    userId: string;
    userName: string;
    department: string;
    employeeRole: string;
    employeeIsActive?: boolean;
  },
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  viewer: { id: string; role: string },
  midYearDecision?: MidYearDecisionSummary | null
): ActPerformanceDecisionDto => {
  const viewerRole = normalizeRoleName(viewer.role);
  const status = row?.status ?? "PendingManager";
  const moderated = scores.moderatedCumulativeScore;
  const employeeActive = employee.employeeIsActive !== false;
  const midYearOk = reviewPhase !== "YearEnd" || isMidYearAdopted(midYearDecision);

  return {
    id: row?.id ?? null,
    userId: employee.userId,
    userName: employee.userName,
    department: employee.department,
    fiscalYearId,
    reviewPhase,
    scoreViewLabel: scoreViewLabelForReviewPhase(reviewPhase),
    selfCumulativeScore: scores.selfCumulativeScore,
    moderatedCumulativeScore: moderated,
    suggestedDecision: suggestDecisionFromScore(moderated),
    managerDecision: row?.managerDecision ?? null,
    managerFeedback: row?.managerFeedback ?? null,
    managerSubmittedAt: row?.managerSubmittedAt?.toISOString() ?? null,
    managerSubmittedBy: row?.managerSubmittedBy ?? null,
    status,
    ceoComments: row?.ceoComments ?? null,
    ceoApprovedAt: row?.ceoApprovedAt?.toISOString() ?? null,
    ceoApprovedBy: row?.ceoApprovedBy ?? null,
    amendmentRequestedAt: row?.amendmentRequestedAt?.toISOString() ?? null,
    amendmentRequestedBy: row?.amendmentRequestedBy ?? null,
    canManagerSubmit:
      employeeActive &&
      midYearOk &&
      canSubmitManagerActDecision(viewer, { userId: employee.userId, role: employee.employeeRole }, status),
    canCeoAdopt:
      employeeActive &&
      midYearOk &&
      isCeoRole(viewerRole) &&
      status === "ManagerSubmitted" &&
      viewer.id !== employee.userId,
    canCeoReturn:
      employeeActive &&
      isCeoRole(viewerRole) &&
      status === "ManagerSubmitted" &&
      viewer.id !== employee.userId,
    employeeIsActive: employeeActive,
    processingFrozen: !employeeActive,
    ...(reviewPhase === "YearEnd"
      ? { midYearDecision: midYearDecision ?? null }
      : {})
  };
};

export const loadActPerformanceDecisionsForFiscalYear = async (
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  departmentId?: string
) => {
  const scoreView = scoreViewForReviewPhase(reviewPhase);
  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        fiscalYearId,
        isActive: true,
        // Filter by the employee's home department (user profile), not KPI cascade dept.
        ...(departmentId ? { user: { departmentId } } : {})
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

  const report = buildQuadrantTotalsReport(visibleScorecards, { sortView: scoreView });
  const existing = await prisma.actPerformanceDecision.findMany({
    where: { fiscalYearId, reviewPhase },
    include: decisionInclude
  });
  const byUserId = new Map(existing.map((row) => [row.userId, row]));

  return { report, byUserId, scoreView };
};

export const listActPerformanceDecisions = async (
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  viewer: { id: string; role: string },
  departmentId?: string
) => {
  const { report, byUserId } = await loadActPerformanceDecisionsForFiscalYear(
    fiscalYearId,
    reviewPhase,
    departmentId
  );

  let midYearByUserId = new Map<string, ActPerformanceDecisionRow>();
  if (reviewPhase === "YearEnd") {
    const midYearRows = await prisma.actPerformanceDecision.findMany({
      where: { fiscalYearId, reviewPhase: "MidYear" },
      include: decisionInclude
    });
    midYearByUserId = new Map(midYearRows.map((row) => [row.userId, row]));
  }

  const usersById = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: report.employees.map((row) => row.userId) } },
        select: {
          id: true,
          email: true,
          isActive: true,
          role: { select: { name: true } },
          department: { select: { name: true } }
        }
      })
    ).map((user) => [user.id, user] as const)
  );

  const items = report.employees
    .filter((employee) => {
      const userRow = usersById.get(employee.userId);
      return !isHiddenFromActPerformanceDecisions({
        email: userRow?.email,
        roleName: userRow?.role.name
      });
    })
    .map((employee) => {
    const scoreView = scoreViewForReviewPhase(reviewPhase);
    const slice = employee.byView[scoreView];
    const scores = {
      selfCumulativeScore: slice.all.self,
      moderatedCumulativeScore: slice.all.moderated
    };
    const row = byUserId.get(employee.userId) ?? null;
    const userRow = usersById.get(employee.userId);
    const midYearRow = midYearByUserId.get(employee.userId);
    const midYearSummary: MidYearDecisionSummary | null | undefined =
      reviewPhase === "YearEnd"
        ? midYearRow
          ? {
              managerDecision: midYearRow.managerDecision,
              status: midYearRow.status,
              ceoApprovedAt: midYearRow.ceoApprovedAt?.toISOString() ?? null
            }
          : null
        : undefined;
    return serializeActPerformanceDecision(
      row,
      scores,
      {
        ...employee,
        department: userRow?.department?.name ?? employee.department,
        employeeRole: userRow?.role.name ?? "Employee",
        employeeIsActive: userRow?.isActive !== false
      },
      fiscalYearId,
      reviewPhase,
      viewer,
      midYearSummary
    );
  });

  return {
    fiscalYearId,
    reviewPhase,
    reviewPhaseLabel: reviewPhaseLabel(reviewPhase),
    scoreViewLabel: scoreViewLabelForReviewPhase(reviewPhase),
    count: items.length,
    decisionBands: {
      reward: { min: REWARD_THRESHOLD, max: 100, decision: "REWARD" as const },
      idp: { min: IDP_THRESHOLD, max: REWARD_THRESHOLD - 1, decision: "IDP" as const },
      pip: { min: 0, max: IDP_THRESHOLD - 1, decision: "PIP" as const }
    },
    items
  };
};

export const submitManagerActDecision = async (
  userId: string,
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  submitter: { id: string; role: string },
  payload: { decision: ActPerformanceDecisionType; feedback: string }
) => {
  const { report, byUserId } = await loadActPerformanceDecisionsForFiscalYear(
    fiscalYearId,
    reviewPhase
  );
  const employee = report.employees.find((row) => row.userId === userId);
  if (!employee) {
    return { ok: false as const, status: 404, error: "Employee not found in moderated scorecard data" };
  }

  const employeeUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: { select: { name: true } } }
  });
  if (!employeeUser) {
    return { ok: false as const, status: 404, error: "Employee not found" };
  }

  const activeCheck = await assertUserActiveForProcessing(userId);
  if (!activeCheck.ok) {
    return { ok: false as const, status: activeCheck.status, error: activeCheck.error };
  }

  const existing = byUserId.get(userId);
  const status = existing?.status ?? "PendingManager";
  if (
    !canSubmitManagerActDecision(
      submitter,
      { userId, role: employeeUser.role.name },
      status
    )
  ) {
    return {
      ok: false as const,
      status: 403,
      error:
        normalizeRoleName(submitter.role) === "CEO"
          ? "The CEO can only submit performance decisions for managers."
          : "You cannot submit a performance decision for this employee."
    };
  }

  if (existing && existing.status === "ManagerSubmitted") {
    return { ok: false as const, status: 400, error: "Decision already submitted and awaiting CEO review" };
  }
  if (existing && existing.status === "CeoApproved") {
    return { ok: false as const, status: 400, error: "CEO has already adopted this performance decision" };
  }

  if (reviewPhase === "YearEnd") {
    const midYear = await prisma.actPerformanceDecision.findUnique({
      where: {
        userId_fiscalYearId_reviewPhase: { userId, fiscalYearId, reviewPhase: "MidYear" }
      }
    });
    if (!midYear || midYear.status !== "CeoApproved") {
      return {
        ok: false as const,
        status: 400,
        error: midYearGateError(),
        code: "MIDYEAR_NOT_ADOPTED"
      };
    }
  }

  const scoreView = scoreViewForReviewPhase(reviewPhase);
  const slice = employee.byView[scoreView];
  const selfScore = slice.all.self;
  const moderatedScore = slice.all.moderated;
  const now = new Date();

  const data = {
    reviewPhase,
    selfCumulativeScore: selfScore,
    moderatedCumulativeScore: moderatedScore,
    managerDecision: payload.decision,
    managerFeedback: payload.feedback.trim(),
    managerSubmittedAt: now,
    managerSubmittedById: submitter.id,
    status: "ManagerSubmitted" as const,
    ceoComments: null,
    amendmentRequestedAt: null,
    amendmentRequestedById: null
  };

  const row = existing
    ? await prisma.actPerformanceDecision.update({
        where: { id: existing.id },
        data,
        include: decisionInclude
      })
    : await prisma.actPerformanceDecision.create({
        data: { userId, fiscalYearId, ...data },
        include: decisionInclude
      });

  return { ok: true as const, row };
};

export const ceoAdoptActDecisions = async (
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  ceoId: string,
  userIds: string[],
  comments?: string
) => {
  const rows = await prisma.actPerformanceDecision.findMany({
    where: { fiscalYearId, reviewPhase, userId: { in: userIds } },
    include: decisionInclude
  });

  if (rows.length !== userIds.length) {
    return { ok: false as const, status: 404, error: "One or more performance decisions were not found" };
  }

  for (const row of rows) {
    const activeCheck = await assertUserActiveForProcessing(row.userId);
    if (!activeCheck.ok) {
      return { ok: false as const, status: activeCheck.status, error: activeCheck.error };
    }
  }

  if (reviewPhase === "YearEnd") {
    const midYearRows = await prisma.actPerformanceDecision.findMany({
      where: { fiscalYearId, reviewPhase: "MidYear", userId: { in: userIds } }
    });
    const midYearByUser = new Map(midYearRows.map((r) => [r.userId, r]));
    const blocked = userIds.filter((id) => midYearByUser.get(id)?.status !== "CeoApproved");
    if (blocked.length > 0) {
      return {
        ok: false as const,
        status: 400,
        error: midYearGateError(),
        code: "MIDYEAR_NOT_ADOPTED"
      };
    }
  }

  const invalid = rows.filter((row) => row.status !== "ManagerSubmitted");
  if (invalid.length > 0) {
    return {
      ok: false as const,
      status: 400,
      error: "All selected employees must have manager-submitted decisions awaiting CEO adoption"
    };
  }

  const now = new Date();
  const updated: ActPerformanceDecisionRow[] = [];

  for (const row of rows) {
    const next = await prisma.actPerformanceDecision.update({
      where: { id: row.id },
      data: {
        status: "CeoApproved",
        ceoApprovedAt: now,
        ceoApprovedById: ceoId,
        ceoComments: comments?.trim() || null
      },
      include: decisionInclude
    });
    updated.push(next);
  }

  return { ok: true as const, rows: updated };
};

export const ceoReturnActDecisionsForAmendments = async (
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase,
  ceoId: string,
  entries: Array<{ userId: string; comments: string }>
) => {
  const userIds = entries.map((entry) => entry.userId);
  const rows = await prisma.actPerformanceDecision.findMany({
    where: { fiscalYearId, reviewPhase, userId: { in: userIds } },
    include: decisionInclude
  });

  if (rows.length !== userIds.length) {
    return { ok: false as const, status: 404, error: "One or more performance decisions were not found" };
  }

  for (const row of rows) {
    const activeCheck = await assertUserActiveForProcessing(row.userId);
    if (!activeCheck.ok) {
      return { ok: false as const, status: activeCheck.status, error: activeCheck.error };
    }
  }

  const invalid = rows.filter((row) => row.status !== "ManagerSubmitted");
  if (invalid.length > 0) {
    return {
      ok: false as const,
      status: 400,
      error: "All selected employees must have manager-submitted decisions awaiting CEO review"
    };
  }

  const commentsByUser = new Map(entries.map((entry) => [entry.userId, entry.comments.trim()]));
  const missingComments = entries.filter((entry) => !entry.comments.trim());
  if (missingComments.length > 0) {
    return { ok: false as const, status: 400, error: "Comments are required when returning for amendments" };
  }

  const now = new Date();
  const updated: ActPerformanceDecisionRow[] = [];

  for (const row of rows) {
    const next = await prisma.actPerformanceDecision.update({
      where: { id: row.id },
      data: {
        status: "ReturnedForAmendments",
        ceoComments: commentsByUser.get(row.userId) ?? null,
        amendmentRequestedAt: now,
        amendmentRequestedById: ceoId,
        ceoApprovedAt: null,
        ceoApprovedById: null
      },
      include: decisionInclude
    });
    updated.push(next);
  }

  return { ok: true as const, rows: updated };
};

export const loadActPerformanceDecisionById = async (id: string) =>
  prisma.actPerformanceDecision.findUnique({
    where: { id },
    include: decisionInclude
  });

export const decisionTypeLabel = (decision: ActPerformanceDecisionType) => {
  if (decision === "REWARD") return "Reward";
  if (decision === "PIP") return "Performance Improvement Plan (PIP)";
  return "Individual Development Plan (IDP)";
};

export type AdoptedActScorecardDto = {
  adopted: boolean;
  fiscalYearId: string;
  reviewPhase: PerformanceReviewPhase;
  reviewPhaseLabel: string;
  userId: string;
  fiscalYear: { id: string; year: number } | null;
  user: { id: string; name: string; department: string | null } | null;
  decision: {
    id: string;
    managerDecision: ActPerformanceDecisionType;
    managerFeedback: string;
    managerSubmittedAt: string | null;
    managerSubmittedBy: { id: string; name: string } | null;
    ceoComments: string | null;
    ceoApprovedAt: string;
    ceoApprovedBy: { id: string; name: string } | null;
    selfCumulativeScore: number;
    moderatedCumulativeScore: number;
    scoreViewLabel: string;
  } | null;
};

export const loadAdoptedActScorecard = async (
  userId: string,
  fiscalYearId: string,
  reviewPhase: PerformanceReviewPhase = "YearEnd"
): Promise<AdoptedActScorecardDto> => {
  const row = await prisma.actPerformanceDecision.findUnique({
    where: { userId_fiscalYearId_reviewPhase: { userId, fiscalYearId, reviewPhase } },
    include: decisionInclude
  });

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { department: true }
  });

  const fiscalYear = await prisma.fiscalYear.findUnique({
    where: { id: fiscalYearId },
    select: { id: true, year: true }
  });

  const phaseLabel = reviewPhaseLabel(reviewPhase);
  const scoreLabel = scoreViewLabelForReviewPhase(reviewPhase);

  if (!row || row.status !== "CeoApproved" || !row.managerDecision || !row.managerFeedback) {
    return {
      adopted: false,
      fiscalYearId,
      reviewPhase,
      reviewPhaseLabel: phaseLabel,
      userId,
      fiscalYear: fiscalYear ? { id: fiscalYear.id, year: fiscalYear.year } : null,
      user: user
        ? { id: user.id, name: user.name, department: user.department?.name ?? null }
        : null,
      decision: null
    };
  }

  return {
    adopted: true,
    fiscalYearId,
    reviewPhase,
    reviewPhaseLabel: phaseLabel,
    userId,
    fiscalYear: fiscalYear ? { id: fiscalYear.id, year: fiscalYear.year } : null,
    user: user
      ? { id: user.id, name: user.name, department: user.department?.name ?? null }
      : null,
    decision: {
      id: row.id,
      managerDecision: row.managerDecision,
      managerFeedback: row.managerFeedback,
      managerSubmittedAt: row.managerSubmittedAt?.toISOString() ?? null,
      managerSubmittedBy: row.managerSubmittedBy,
      ceoComments: row.ceoComments,
      ceoApprovedAt: row.ceoApprovedAt!.toISOString(),
      ceoApprovedBy: row.ceoApprovedBy,
      selfCumulativeScore: row.selfCumulativeScore,
      moderatedCumulativeScore: row.moderatedCumulativeScore,
      scoreViewLabel: scoreLabel
    }
  };
};
