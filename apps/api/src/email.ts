import nodemailer from "nodemailer";

/** Normalize email for storage and lookup (case-insensitive sign-in). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function buildWebBaseUrl(): string {
  return (
    process.env.WEB_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.APP_BASE_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function buildPasswordResetUrl(token: string): string {
  return `${buildWebBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
}

type SendPasswordResetResult = { delivered: boolean; mode: "smtp" | "console" };

function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT ?? 587);
  const secure =
    process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1" || port === 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth:
      process.env.SMTP_USER?.trim()
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS ?? ""
          }
        : undefined
  });
}

/** Sends a password-reset email when SMTP is configured; otherwise logs the link for local dev. */
export async function sendPasswordResetEmail(
  to: string,
  resetUrl: string
): Promise<SendPasswordResetResult> {
  const subject = "Reset your ARSO Balance Scorecard password";
  const text = `You requested a password reset for the ARSO Balance Scorecard (BSC) portal.

Open this link to set a new password (valid for 1 hour):
${resetUrl}

If you did not request this, you can ignore this email.`;

  const html = `<p>You requested a password reset for the ARSO Balance Scorecard (BSC) portal.</p>
<p><a href="${resetUrl}">Set a new password</a> (link valid for 1 hour)</p>
<p>If you did not request this, you can ignore this email.</p>`;

  if (!smtpConfigured()) {
    console.info(`[email] SMTP not configured; password reset link for ${to}: ${resetUrl}`);
    return { delivered: false, mode: "console" };
  }

  const transport = createTransport();
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject,
    text,
    html
  });
  return { delivered: true, mode: "smtp" };
}

type SendActDecisionEmailInput = {
  to: string;
  employeeName: string;
  fiscalYearLabel: string;
  decisionLabel: string;
  selfScore: number;
  moderatedScore: number;
  managerFeedback: string;
  ceoComments?: string | null;
};

/** Sends the CEO-adopted performance decision to the employee. */
export async function sendActPerformanceDecisionEmail(
  input: SendActDecisionEmailInput
): Promise<SendPasswordResetResult> {
  const portalUrl = `${buildWebBaseUrl()}/staff/act`;
  const subject = `Performance decision for ${input.fiscalYearLabel}`;
  const ceoNote = input.ceoComments?.trim()
    ? `\n\nMessage from the CEO:\n${input.ceoComments.trim()}`
    : "";

  const text = `Dear ${input.employeeName},

The CEO has adopted your moderated performance results for ${input.fiscalYearLabel}.

Self-evaluated cumulative score: ${input.selfScore.toFixed(2)}%
Moderated cumulative score: ${input.moderatedScore.toFixed(2)}%

Decision: ${input.decisionLabel}

Manager feedback:
${input.managerFeedback.trim()}${ceoNote}

View your moderated scorecard:
${portalUrl}`;

  const html = `<p>Dear ${input.employeeName},</p>
<p>The CEO has adopted your moderated performance results for <strong>${input.fiscalYearLabel}</strong>.</p>
<ul>
  <li>Self-evaluated cumulative score: <strong>${input.selfScore.toFixed(2)}%</strong></li>
  <li>Moderated cumulative score: <strong>${input.moderatedScore.toFixed(2)}%</strong></li>
  <li>Decision: <strong>${input.decisionLabel}</strong></li>
</ul>
<p><strong>Manager feedback:</strong><br/>${input.managerFeedback.trim().replace(/\n/g, "<br/>")}</p>
${input.ceoComments?.trim() ? `<p><strong>Message from the CEO:</strong><br/>${input.ceoComments.trim().replace(/\n/g, "<br/>")}</p>` : ""}
<p><a href="${portalUrl}">View your moderated scorecard</a></p>`;

  if (!smtpConfigured()) {
    console.info(`[email] SMTP not configured; Act performance decision for ${input.to}:\n${text}`);
    return { delivered: false, mode: "console" };
  }

  const transport = createTransport();
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: input.to,
    subject,
    text,
    html
  });
  return { delivered: true, mode: "smtp" };
}

export type SendMailResult = { delivered: boolean; mode: "smtp" | "console" };

/** Sends a plain HTML + text email when SMTP is configured. */
export async function sendMailMessage(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<SendMailResult> {
  if (!smtpConfigured()) {
    console.info(`[email] SMTP not configured; message for ${input.to}:\n${input.text}`);
    return { delivered: false, mode: "console" };
  }

  const transport = createTransport();
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html
  });
  return { delivered: true, mode: "smtp" };
}
