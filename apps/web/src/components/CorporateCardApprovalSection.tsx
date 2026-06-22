"use client";

import { formatSignatureDate } from "@/components/DigitalSignaturePad";

export type CorporateModeratedCardApprovalStatus =
  | "PendingManager"
  | "ManagerApproved"
  | "CeoApproved";

export type CorporateModeratedCardApprovalRecord = {
  id: string;
  fiscalYearId: string;
  status: CorporateModeratedCardApprovalStatus;
  managerApprovedAt: string | null;
  managerApprovedBy: { id: string; name: string } | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  fiscalYear: { id: string; year: number };
  canManagerApprove: boolean;
  canCeoApprove: boolean;
};

const STEPS = [
  { key: "manager", label: "Manager approval" },
  { key: "ceo", label: "CEO approval" }
] as const;

function stepState(
  status: CorporateModeratedCardApprovalStatus | null | undefined,
  step: (typeof STEPS)[number]["key"]
): "complete" | "current" | "upcoming" {
  if (!status || status === "PendingManager") {
    return step === "manager" ? "current" : "upcoming";
  }
  if (status === "ManagerApproved") {
    if (step === "manager") return "complete";
    return "current";
  }
  return "complete";
}

export function CorporateCardApprovalWorkflow({
  status
}: {
  status: CorporateModeratedCardApprovalStatus | null | undefined;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {STEPS.map((step, index) => {
        const state = stepState(status, step.key);
        return (
          <li key={step.key} className="flex items-center gap-2">
            {index > 0 ? <span className="text-slate-300" aria-hidden="true">→</span> : null}
            <span
              className={`rounded-full border px-2.5 py-1 font-medium ${
                state === "complete"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : state === "current"
                    ? "border-violet-200 bg-violet-50 text-violet-900"
                    : "border-slate-200 bg-slate-50 text-slate-500"
              }`}
            >
              {step.label}
              {state === "complete" ? " ✓" : state === "current" ? " · pending" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function CorporateCardApprovalDetails({
  approval
}: {
  approval: CorporateModeratedCardApprovalRecord | null;
}) {
  if (!approval) return null;
  return (
    <dl className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
      <div>
        <dt className="font-medium text-slate-700">Manager</dt>
        <dd>
          {approval.managerApprovedBy?.name ?? "—"}
          {approval.managerApprovedAt ? (
            <span className="text-slate-500"> · {formatSignatureDate(approval.managerApprovedAt)}</span>
          ) : null}
        </dd>
      </div>
      <div>
        <dt className="font-medium text-slate-700">CEO</dt>
        <dd>
          {approval.ceoApprovedBy?.name ?? "—"}
          {approval.ceoApprovedAt ? (
            <span className="text-slate-500"> · {formatSignatureDate(approval.ceoApprovedAt)}</span>
          ) : null}
        </dd>
      </div>
    </dl>
  );
}

export function corporateApprovalStatusLabel(status: CorporateModeratedCardApprovalStatus) {
  switch (status) {
    case "PendingManager":
      return "Awaiting manager approval";
    case "ManagerApproved":
      return "Awaiting CEO approval";
    case "CeoApproved":
      return "CEO adopted";
    default:
      return status;
  }
}
