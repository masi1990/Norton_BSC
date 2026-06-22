import type { ReminderFrequency } from "@prisma/client";
import { prisma } from "./prisma.js";
import { buildWebBaseUrl, sendMailMessage } from "./email.js";
import { collectDigestForPreference, type DigestItem } from "./reminderDigestCollector.js";

const GROUP_ORDER = ["Plan", "Do", "Check", "Act"] as const;

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
};

export const getZonedParts = (date: Date, timeZone: string): ZonedParts => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short"
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday ?? ""
  };
};

const weekKey = (date: Date, timeZone: string) => {
  const parts = getZonedParts(date, timeZone);
  const jan1 = new Date(Date.UTC(parts.year, 0, 1));
  const dayOfYear = Math.floor((date.getTime() - jan1.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  const week = Math.ceil((dayOfYear + jan1.getUTCDay()) / 7);
  return `${parts.year}-W${week}`;
};

export const shouldSendDigestNow = (input: {
  timezone: string;
  frequency: ReminderFrequency;
  sendTimeLocal: string;
  now?: Date;
}): boolean => {
  const now = input.now ?? new Date();
  const parts = getZonedParts(now, input.timezone);
  const [hourText, minuteText] = input.sendTimeLocal.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false;
  if (parts.hour !== hour || parts.minute !== minute) return false;

  if (input.frequency === "daily") return true;
  if (input.frequency === "weekly" || input.frequency === "custom") {
    return parts.weekday === "Mon";
  }
  if (input.frequency === "monthly") return parts.day === 1;
  return false;
};

const digestTriggerKey = (frequency: ReminderFrequency) => {
  if (frequency === "daily") return "daily_digest";
  if (frequency === "monthly") return "monthly_digest";
  return "weekly_digest";
};

export const alreadySentThisPeriod = async (input: {
  reminderPreferenceId: string;
  frequency: ReminderFrequency;
  timezone: string;
  now?: Date;
}): Promise<boolean> => {
  const trigger = digestTriggerKey(input.frequency);
  const last = await prisma.reminderDispatchLog.findFirst({
    where: {
      reminderPreferenceId: input.reminderPreferenceId,
      trigger,
      deliveryStatus: "sent",
      sentAt: { not: null }
    },
    orderBy: { sentAt: "desc" }
  });
  if (!last?.sentAt) return false;

  const now = input.now ?? new Date();
  if (input.frequency === "daily") {
    const lastParts = getZonedParts(last.sentAt, input.timezone);
    const nowParts = getZonedParts(now, input.timezone);
    return (
      lastParts.year === nowParts.year &&
      lastParts.month === nowParts.month &&
      lastParts.day === nowParts.day
    );
  }
  if (input.frequency === "monthly") {
    const lastParts = getZonedParts(last.sentAt, input.timezone);
    const nowParts = getZonedParts(now, input.timezone);
    return lastParts.year === nowParts.year && lastParts.month === nowParts.month;
  }
  return weekKey(last.sentAt, input.timezone) === weekKey(now, input.timezone);
};

const groupItems = (items: DigestItem[]) => {
  const grouped = new Map<string, DigestItem[]>();
  for (const group of GROUP_ORDER) grouped.set(group, []);
  for (const item of items) {
    grouped.get(item.group)?.push(item);
  }
  return grouped;
};

export const renderDigestEmail = (input: {
  userName: string;
  items: DigestItem[];
  language: string;
}) => {
  const portalUrl = buildWebBaseUrl();
  const grouped = groupItems(input.items);
  const total = input.items.length;
  const subject =
    total === 1
      ? "ARSO Balance Scorecard — 1 item needs your attention"
      : `ARSO Balance Scorecard — ${total} items need your attention`;

  const textSections: string[] = [];
  const htmlSections: string[] = [];

  for (const group of GROUP_ORDER) {
    const rows = grouped.get(group) ?? [];
    if (rows.length === 0) continue;
    textSections.push(`${group}:`);
    htmlSections.push(`<h3 style="margin:16px 0 8px;font-size:14px;color:#0f172a;">${group}</h3><ul style="margin:0;padding-left:20px;">`);
    for (const row of rows) {
      textSections.push(`  • [${row.label}] ${row.summary}`);
      const href = `${portalUrl}${row.linkPath}`;
      htmlSections.push(
        `<li style="margin-bottom:6px;"><strong>${row.label}:</strong> ${row.summary} <a href="${href}">Open</a></li>`
      );
    }
    htmlSections.push("</ul>");
  }

  const text = `Hello ${input.userName},

Here is your consolidated ARSO Balance Scorecard reminder (${total} item${total === 1 ? "" : "s"}):

${textSections.join("\n")}

Manage reminder preferences: ${portalUrl}/reminders`;

  const html = `<p>Hello ${input.userName},</p>
<p>Here is your <strong>consolidated reminder</strong> from the ARSO Balance Scorecard portal (${total} item${total === 1 ? "" : "s"}):</p>
${htmlSections.join("\n")}
<p style="margin-top:20px;"><a href="${portalUrl}/reminders">Manage reminder preferences</a></p>`;

  return { subject, text, html };
};

export const sendDigestEmail = async (input: {
  to: string;
  userName: string;
  language: string;
  items: DigestItem[];
}) => {
  const rendered = renderDigestEmail(input);
  return sendMailMessage({
    to: input.to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html
  });
};

export const dispatchReminderDigestForPreference = async (
  preferenceId: string,
  options?: { force?: boolean }
) => {
  const preference = await prisma.reminderPreference.findUnique({
    where: { id: preferenceId },
    include: {
      user: { include: { role: true } }
    }
  });
  if (!preference?.enabled || !preference.user.email) {
    return { skipped: true as const, reason: "disabled_or_no_email" };
  }

  if (preference.digestMode === "single") {
    return { skipped: true as const, reason: "single_mode" };
  }

  const now = new Date();
  if (
    !options?.force &&
    (!shouldSendDigestNow({
      timezone: preference.timezone,
      frequency: preference.frequency,
      sendTimeLocal: preference.sendTimeLocal,
      now
    }) ||
      (await alreadySentThisPeriod({
        reminderPreferenceId: preference.id,
        frequency: preference.frequency,
        timezone: preference.timezone,
        now
      })))
  ) {
    return { skipped: true as const, reason: "not_due" };
  }

  const items = await collectDigestForPreference(preference);
  if (items.length === 0) {
    return { skipped: true as const, reason: "nothing_to_send" };
  }

  const trigger = digestTriggerKey(preference.frequency);
  const dispatch = await prisma.reminderDispatchLog.create({
    data: {
      reminderPreferenceId: preference.id,
      recipient: preference.user.email,
      trigger,
      renderedTemplateVersion: "digest-v1",
      deliveryStatus: "queued"
    }
  });

  try {
    const result = await sendDigestEmail({
      to: preference.user.email,
      userName: preference.user.name,
      language: preference.language,
      items
    });
    await prisma.reminderDispatchLog.update({
      where: { id: dispatch.id },
      data: {
        deliveryStatus: result.delivered ? "sent" : "failed",
        sentAt: new Date()
      }
    });
    return {
      skipped: false as const,
      delivered: result.delivered,
      itemCount: items.length,
      dispatchId: dispatch.id
    };
  } catch (error) {
    await prisma.reminderDispatchLog.update({
      where: { id: dispatch.id },
      data: { deliveryStatus: "failed", sentAt: new Date() }
    });
    throw error;
  }
};

export const runReminderDigestTick = async () => {
  const preferences = await prisma.reminderPreference.findMany({
    where: { enabled: true, channel: "email" },
    select: { id: true }
  });

  let sent = 0;
  let skipped = 0;
  for (const preference of preferences) {
    try {
      const result = await dispatchReminderDigestForPreference(preference.id);
      if (result.skipped) skipped += 1;
      else sent += 1;
    } catch (error) {
      console.error(`[reminders] digest failed for preference ${preference.id}:`, error);
    }
  }
  return { checked: preferences.length, sent, skipped };
};

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let tickInFlight = false;

export const startReminderScheduler = () => {
  if (process.env.REMINDER_SCHEDULER_ENABLED === "false") {
    console.info("[reminders] scheduler disabled (REMINDER_SCHEDULER_ENABLED=false)");
    return;
  }

  const intervalMs = Number(process.env.REMINDER_SCHEDULER_INTERVAL_MS ?? 60_000);
  if (schedulerTimer) clearInterval(schedulerTimer);

  const tick = async () => {
    if (tickInFlight) return;
    tickInFlight = true;
    try {
      const result = await runReminderDigestTick();
      if (result.sent > 0) {
        console.info(`[reminders] digest tick: sent ${result.sent}, skipped ${result.skipped}`);
      }
    } catch (error) {
      console.error("[reminders] digest tick failed:", error);
    } finally {
      tickInFlight = false;
    }
  };

  void tick();
  schedulerTimer = setInterval(() => void tick(), intervalMs);
  console.info(`[reminders] scheduler started (every ${intervalMs}ms)`);
};

export const stopReminderScheduler = () => {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
};
