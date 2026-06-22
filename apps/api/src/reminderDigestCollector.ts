import type { ReminderPreference } from "@prisma/client";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import { isUserActiveForProcessing } from "./userAccount.js";
import {
  REMINDER_TRIGGER_CATALOG,
  type ReminderTriggerType,
  isReminderTriggerType
} from "./reminders.js";
import { canSubmitManagerActDecision } from "./actPerformanceDecisions.js";

export type DigestItem = {
  triggerType: ReminderTriggerType;
  label: string;
  group: "Do" | "Check" | "Act" | "Plan";
  summary: string;
  linkPath: string;
};

const lineTitle = (corporateTitle: string, initiativeTitle?: string | null) =>
  initiativeTitle ? `${corporateTitle} — ${initiativeTitle}` : corporateTitle;

const catalogByType = Object.fromEntries(
  REMINDER_TRIGGER_CATALOG.map((entry) => [entry.value, entry])
) as Record<ReminderTriggerType, (typeof REMINDER_TRIGGER_CATALOG)[number]>;

const isManagerPlus = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "CEO" || normalized === "SystemAdmin";
};

const isCeoPlus = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
};

const deriveAchievementStatus = (percent: number): "OK" | "ADDRESS" => {
  if (!Number.isFinite(percent)) return "ADDRESS";
  return percent >= 90 ? "OK" : "ADDRESS";
};

const monthField = (month: number) =>
  `month${month}` as
    | "month1"
    | "month2"
    | "month3"
    | "month4"
    | "month5"
    | "month6"
    | "month7"
    | "month8"
    | "month9"
    | "month10"
    | "month11"
    | "month12";

const pushItem = (
  items: DigestItem[],
  seen: Set<string>,
  triggerType: ReminderTriggerType,
  summary: string,
  linkPath: string
) => {
  const key = `${triggerType}::${summary}`;
  if (seen.has(key)) return;
  seen.add(key);
  const meta = catalogByType[triggerType];
  items.push({
    triggerType,
    label: meta.label,
    group: meta.group,
    summary,
    linkPath
  });
};

const loadActiveFiscalYear = async () =>
  prisma.fiscalYear.findFirst({
    where: { isActive: true, strategicPeriod: { isActive: true } },
    select: { id: true, year: true }
  });

export async function collectReminderDigestItems(input: {
  userId: string;
  role: string;
  enabledTriggers: string[];
  fiscalYearId?: string;
}): Promise<DigestItem[]> {
  if (!(await isUserActiveForProcessing(input.userId))) return [];

  const enabled = input.enabledTriggers.filter(isReminderTriggerType);
  if (enabled.length === 0) return [];

  const fiscalYear = input.fiscalYearId
    ? await prisma.fiscalYear.findUnique({
        where: { id: input.fiscalYearId },
        select: { id: true, year: true }
      })
    : await loadActiveFiscalYear();
  if (!fiscalYear) return [];

  const role = normalizeRoleName(input.role);
  const items: DigestItem[] = [];
  const seen = new Set<string>();
  const wants = (type: ReminderTriggerType) => enabled.includes(type);

  const scorecardInclude = {
    individualKpi: {
      include: {
        user: { select: { id: true, name: true } },
        departmentKpi: {
          include: {
            corporateKpi: true,
            initiative: true,
            department: true
          }
        }
      }
    }
  } as const;

  const ownScorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        userId: input.userId,
        fiscalYearId: fiscalYear.id,
        isActive: true
      }
    },
    include: scorecardInclude
  });

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const dayOfMonth = now.getDate();
  const monthKey = monthField(currentMonth);

  for (const row of ownScorecards) {
    const deptKpi = row.individualKpi.departmentKpi;
    const title = lineTitle(deptKpi.corporateKpi.title, deptKpi.initiative?.title);

    if (row.status === "Draft") {
      const monthValue = row[monthKey];
      if (wants("missing_entry") && monthValue === 0) {
        pushItem(
          items,
          seen,
          "missing_entry",
          `${title} — no entry for month ${currentMonth}`,
          "/staff"
        );
      }
      if (wants("monthly_deadline") && dayOfMonth >= 22) {
        pushItem(
          items,
          seen,
          "monthly_deadline",
          `${title} — monthly entry due by month end`,
          "/staff"
        );
      }
      if (wants("due_soon")) {
        const daysSinceUpdate = Math.floor(
          (now.getTime() - row.updatedAt.getTime()) / (1000 * 60 * 60 * 24)
        );
        if (daysSinceUpdate >= 5) {
          pushItem(
            items,
            seen,
            "due_soon",
            `${title} — draft not updated for ${daysSinceUpdate} days`,
            "/staff"
          );
        }
      }
      if (wants("overdue") && dayOfMonth >= 5) {
        pushItem(
          items,
          seen,
          "overdue",
          `${title} — previous month entry still not submitted`,
          "/staff"
        );
      }
    }

    if (wants("scorecard_moderated") && row.status === "Moderated") {
      pushItem(items, seen, "scorecard_moderated", `${title} — moderated, awaiting approval`, "/staff/check");
    }
    if (wants("scorecard_approved") && row.status === "Approved") {
      pushItem(items, seen, "scorecard_approved", `${title} — approved`, "/staff/check");
    }
    if (wants("kri_address") && deriveAchievementStatus(row.cumulativeAchieve) === "ADDRESS") {
      pushItem(
        items,
        seen,
        "kri_address",
        `${title} — achievement ${row.cumulativeAchieve.toFixed(1)}% (ADDRESS)`,
        "/staff/check"
      );
    }
  }

  if (wants("preliminary_review_open")) {
    const openReviews = await prisma.preliminaryReview.findMany({
      where: {
        status: "Open",
        scorecard: {
          individualKpi: { fiscalYearId: fiscalYear.id }
        },
        OR: [{ authorId: input.userId }, { scorecard: { individualKpi: { userId: input.userId } } }]
      },
      include: {
        scorecard: {
          include: {
            individualKpi: {
              include: {
                departmentKpi: { include: { corporateKpi: true, initiative: true } }
              }
            }
          }
        }
      }
    });
    for (const review of openReviews) {
      const deptKpi = review.scorecard.individualKpi.departmentKpi;
      const title = lineTitle(deptKpi.corporateKpi.title, deptKpi.initiative?.title);
      pushItem(items, seen, "preliminary_review_open", `${title} — open preliminary review`, "/staff/check");
    }
  }

  if (wants("individual_card_pending")) {
    const ownCard = await prisma.individualCardSignature.findFirst({
      where: { userId: input.userId, fiscalYearId: fiscalYear.id },
      include: { fiscalYear: true }
    });
    if (ownCard) {
      if (ownCard.status === "PendingEmployee" || ownCard.status === "ReturnedForAmendments") {
        pushItem(
          items,
          seen,
          "individual_card_pending",
          `FY ${ownCard.fiscalYear.year} individual scorecard card — ${ownCard.status === "ReturnedForAmendments" ? "returned for amendments" : "awaiting your signature"}`,
          "/individual-scorecard"
        );
      }
      if (ownCard.status === "EmployeeSigned") {
        pushItem(
          items,
          seen,
          "individual_card_pending",
          `FY ${ownCard.fiscalYear.year} individual scorecard card — awaiting manager approval`,
          "/individual-scorecard"
        );
      }
      if (ownCard.status === "ManagerApproved") {
        pushItem(
          items,
          seen,
          "individual_card_pending",
          `FY ${ownCard.fiscalYear.year} individual scorecard card — awaiting CEO approval`,
          "/individual-scorecard"
        );
      }
    }

    if (isManagerPlus(role)) {
      const managerQueue = await prisma.individualCardSignature.findMany({
        where: {
          fiscalYearId: fiscalYear.id,
          status: role === "CEO" || role === "SystemAdmin" ? "ManagerApproved" : "EmployeeSigned"
        },
        include: { user: true, fiscalYear: true }
      });
      for (const card of managerQueue) {
        if (card.userId === input.userId) continue;
        pushItem(
          items,
          seen,
          "individual_card_pending",
          `${card.user.name} — FY ${card.fiscalYear.year} card awaiting your approval`,
          "/individual-card-approvals"
        );
      }
    }
  }

  if (isManagerPlus(role)) {
    const submittedScorecards = await prisma.individualScorecardSelfAssessment.findMany({
      where: {
        status: "Submitted",
        individualKpi: { fiscalYearId: fiscalYear.id, isActive: true }
      },
      include: scorecardInclude
    });

    for (const row of submittedScorecards) {
      const deptKpi = row.individualKpi.departmentKpi;
      const title = lineTitle(deptKpi.corporateKpi.title, deptKpi.initiative?.title);
      const owner = row.individualKpi.user.name;

      if (wants("pending_review")) {
        pushItem(items, seen, "pending_review", `${owner} — ${title} awaiting manager review`, "/manager");
      }
      if (wants("moderation_pending")) {
        pushItem(items, seen, "moderation_pending", `${owner} — ${title} awaiting moderation`, "/moderation/employees");
      }
      if (wants("scorecard_submitted")) {
        pushItem(items, seen, "scorecard_submitted", `${owner} submitted ${title}`, "/manager");
      }
    }

    const moderatedAwaiting = await prisma.individualScorecardSelfAssessment.findMany({
      where: {
        status: "Moderated",
        individualKpi: { fiscalYearId: fiscalYear.id, isActive: true }
      },
      include: scorecardInclude
    });
    if (wants("moderation_pending") && isCeoPlus(role)) {
      for (const row of moderatedAwaiting) {
        const deptKpi = row.individualKpi.departmentKpi;
        const title = lineTitle(deptKpi.corporateKpi.title, deptKpi.initiative?.title);
        pushItem(
          items,
          seen,
          "moderation_pending",
          `${row.individualKpi.user.name} — ${title} moderated, awaiting CEO approval`,
          "/executive"
        );
      }
    }
  }

  if (wants("act_decision_pending") || wants("act_decision_adopted")) {
    const actRows = await prisma.actPerformanceDecision.findMany({
      where: { fiscalYearId: fiscalYear.id },
      include: {
        user: { include: { role: true, department: true } },
        fiscalYear: true
      }
    });

    for (const row of actRows) {
      const label = `FY ${row.fiscalYear.year} — ${row.user.name}`;
      if (
        wants("act_decision_pending") &&
        (row.status === "PendingManager" || row.status === "ReturnedForAmendments") &&
        canSubmitManagerActDecision(
          { id: input.userId, role },
          { userId: row.userId, role: row.user.role.name },
          row.status
        )
      ) {
        pushItem(items, seen, "act_decision_pending", `${label} — performance decision pending`, "/staff/act");
      }
      if (
        wants("act_decision_pending") &&
        row.status === "ManagerSubmitted" &&
        isCeoPlus(role)
      ) {
        pushItem(items, seen, "act_decision_pending", `${label} — awaiting CEO adoption`, "/staff/act");
      }
      if (
        wants("act_decision_adopted") &&
        row.status === "CeoApproved" &&
        row.userId === input.userId &&
        row.ceoApprovedAt &&
        now.getTime() - row.ceoApprovedAt.getTime() < 14 * 24 * 60 * 60 * 1000
      ) {
        pushItem(items, seen, "act_decision_adopted", `${label} — CEO adopted your performance decision`, "/staff/act");
      }
    }
  }

  const groupOrder = { Plan: 0, Do: 1, Check: 2, Act: 3 };
  return items.sort((a, b) => groupOrder[a.group] - groupOrder[b.group] || a.label.localeCompare(b.label));
}

export async function collectDigestForPreference(
  preference: ReminderPreference & {
    user: { id: string; email: string; name: string; role: { name: string } };
  }
): Promise<DigestItem[]> {
  return collectReminderDigestItems({
    userId: preference.user.id,
    role: preference.user.role.name,
    enabledTriggers: preference.triggerTypes
  });
}
