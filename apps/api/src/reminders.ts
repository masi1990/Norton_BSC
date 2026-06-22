import { buildWebBaseUrl, sendMailMessage } from "./email.js";

export const REMINDER_DEFAULT_TIMEZONE = "Africa/Nairobi";
export const REMINDER_DEFAULT_LANGUAGE = "en";
export const REMINDER_DEFAULT_SEND_TIME = "08:00";

export const REMINDER_TRIGGER_TYPES = [
  "missing_entry",
  "monthly_deadline",
  "due_soon",
  "overdue",
  "pending_review",
  "preliminary_review_open",
  "moderation_pending",
  "scorecard_submitted",
  "scorecard_moderated",
  "scorecard_approved",
  "kri_address",
  "individual_card_pending",
  "act_decision_pending",
  "act_decision_adopted"
] as const;

export type ReminderTriggerType = (typeof REMINDER_TRIGGER_TYPES)[number];

export type ReminderTriggerCatalogEntry = {
  value: ReminderTriggerType;
  label: string;
  description: string;
  group: "Do" | "Check" | "Act" | "Plan";
};

export const REMINDER_TRIGGER_CATALOG: ReminderTriggerCatalogEntry[] = [
  {
    value: "missing_entry",
    label: "Missing monthly update",
    description: "You have not entered performance for the current month.",
    group: "Do"
  },
  {
    value: "monthly_deadline",
    label: "Monthly entry deadline",
    description: "Reminder before the monthly scorecard entry cut-off.",
    group: "Do"
  },
  {
    value: "due_soon",
    label: "Due soon",
    description: "A scorecard action is due within the next few days.",
    group: "Do"
  },
  {
    value: "overdue",
    label: "Overdue",
    description: "A required scorecard action is past its due date.",
    group: "Do"
  },
  {
    value: "scorecard_submitted",
    label: "Scorecard submitted",
    description: "An employee has submitted a scorecard for your awareness.",
    group: "Do"
  },
  {
    value: "pending_review",
    label: "Pending manager review",
    description: "A team scorecard is waiting for manager review.",
    group: "Check"
  },
  {
    value: "preliminary_review_open",
    label: "Open preliminary review",
    description: "A preliminary review comment is still open on a scorecard line.",
    group: "Check"
  },
  {
    value: "moderation_pending",
    label: "Moderation pending",
    description: "Submitted scorecards are waiting for moderation.",
    group: "Check"
  },
  {
    value: "scorecard_moderated",
    label: "Scorecard moderated",
    description: "A scorecard has been moderated and is ready for the next step.",
    group: "Check"
  },
  {
    value: "scorecard_approved",
    label: "Scorecard approved",
    description: "A moderated scorecard has been approved.",
    group: "Check"
  },
  {
    value: "kri_address",
    label: "KRI needs attention",
    description: "Achievement is below target and flagged ADDRESS on a KPI line.",
    group: "Check"
  },
  {
    value: "individual_card_pending",
    label: "Individual card pending approval",
    description: "An individual scorecard card awaits signature or approval.",
    group: "Plan"
  },
  {
    value: "act_decision_pending",
    label: "Performance decision pending",
    description: "A PIP/IDP or CEO adoption decision is waiting.",
    group: "Act"
  },
  {
    value: "act_decision_adopted",
    label: "Performance decision adopted",
    description: "The CEO has adopted moderated results for an employee.",
    group: "Act"
  }
];

const TRIGGER_LABEL_MAP = Object.fromEntries(
  REMINDER_TRIGGER_CATALOG.map((entry) => [entry.value, entry.label])
) as Record<ReminderTriggerType, string>;

export function isReminderTriggerType(value: string): value is ReminderTriggerType {
  return (REMINDER_TRIGGER_TYPES as readonly string[]).includes(value);
}

export function defaultReminderPreferenceData() {
  return {
    enabled: true,
    channel: "email" as const,
    timezone: REMINDER_DEFAULT_TIMEZONE,
    language: REMINDER_DEFAULT_LANGUAGE,
    digestMode: "weekly_digest" as const,
    frequency: "weekly" as const,
    triggerTypes: ["missing_entry", "pending_review", "moderation_pending"],
    sendTimeLocal: REMINDER_DEFAULT_SEND_TIME
  };
}

export function formatTriggerList(triggerTypes: string[]): string {
  return triggerTypes
    .map((type) => TRIGGER_LABEL_MAP[type as ReminderTriggerType] ?? type.replaceAll("_", " "))
    .join(", ");
}

type SendReminderEmailResult = { delivered: boolean; mode: "smtp" | "console" };

/** Sends a test reminder email using the configured SMTP transport. */
export async function sendReminderTestEmail(input: {
  to: string;
  userName: string;
  timezone: string;
  language: string;
  digestMode: string;
  frequency: string;
  sendTimeLocal: string;
  triggerTypes: string[];
}): Promise<SendReminderEmailResult> {
  const portalUrl = `${buildWebBaseUrl()}/reminders`;
  const triggerSummary = formatTriggerList(input.triggerTypes);
  const subject = "ARSO Balance Scorecard — reminder test";
  const text = `Hello ${input.userName},

This is a test reminder from the ARSO Balance Scorecard portal.

Your current reminder settings:
- Timezone: ${input.timezone} (East Africa Time)
- Language: ${input.language === "en" ? "English" : input.language}
- Digest: ${input.digestMode.replaceAll("_", " ")}
- Frequency: ${input.frequency}
- Send time (local): ${input.sendTimeLocal}
- Triggers enabled: ${triggerSummary}

When a matching event occurs, you will receive email at this address according to these preferences.

Manage reminders: ${portalUrl}`;

  const html = `<p>Hello ${input.userName},</p>
<p>This is a <strong>test reminder</strong> from the ARSO Balance Scorecard portal.</p>
<ul>
  <li><strong>Timezone:</strong> ${input.timezone}</li>
  <li><strong>Language:</strong> ${input.language === "en" ? "English" : input.language}</li>
  <li><strong>Digest:</strong> ${input.digestMode.replaceAll("_", " ")}</li>
  <li><strong>Frequency:</strong> ${input.frequency}</li>
  <li><strong>Send time (local):</strong> ${input.sendTimeLocal}</li>
  <li><strong>Triggers enabled:</strong> ${triggerSummary}</li>
</ul>
<p>When a matching event occurs, you will receive email at this address according to these preferences.</p>
<p><a href="${portalUrl}">Manage reminder preferences</a></p>`;

  if (!process.env.SMTP_HOST?.trim() || !process.env.SMTP_FROM?.trim()) {
    console.info(`[email] SMTP not configured; reminder test for ${input.to}:\n${text}`);
    return { delivered: false, mode: "console" };
  }

  await sendMailMessage({ to: input.to, subject, text, html });
  return { delivered: true, mode: "smtp" };
}

// Re-export type alignment with email helpers (unused here but keeps module cohesive).
export type { SendReminderEmailResult };
