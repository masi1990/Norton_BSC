"use client";

import { useCallback, useState } from "react";
import { apiJson } from "@/lib/api";
import {
  DigitalSignaturePad,
  formatSignatureDate,
  type IndividualCardSignatureRecord,
  SignatureImage,
  signatureStatusLabel,
  signatureStatusTone
} from "@/components/DigitalSignaturePad";
import { ApprovalWorkflowSteps } from "@/components/IndividualCardSignatureSection";

export type CorporateCardSignatureRecord = Omit<IndividualCardSignatureRecord, "userId" | "departmentName"> & {
  signedByUserId: string | null;
  signedByUser?: { id: string; name: string; email: string } | null;
  fiscalYear?: { id: string; year: number };
};

import type { PerformanceReviewPhase } from "@/lib/performanceReviewBands";

type Props = {
  fiscalYearId: string;
  fiscalYearLabel: string;
  userName: string;
  reviewPhase?: PerformanceReviewPhase;
  scopeLabel?: string;
  canSign: boolean;
  canResubmit?: boolean;
  signature: CorporateCardSignatureRecord | null;
  onSigned: (record: CorporateCardSignatureRecord) => void;
  onResubmitted?: (record: CorporateCardSignatureRecord) => void;
  onApproved?: (record: CorporateCardSignatureRecord) => void;
  printMode?: boolean;
};

export function CorporateCardSignatureSection({
  fiscalYearId,
  fiscalYearLabel,
  userName,
  reviewPhase = "YearEnd",
  scopeLabel,
  canSign,
  canResubmit = false,
  signature,
  onSigned,
  onResubmitted,
  onApproved,
  printMode = false
}: Props) {
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [acceptChecked, setAcceptChecked] = useState(false);
  const [signing, setSigning] = useState(false);
  const [approving, setApproving] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSign = useCallback(async () => {
    if (!signatureData || !acceptChecked) return;
    setSigning(true);
    setError(null);
    try {
      const payload: Record<string, string> = { fiscalYearId, signatureData };
      if (reviewPhase) payload.reviewPhase = reviewPhase;
      const record = await apiJson<CorporateCardSignatureRecord>("/api/corporate-card-signatures/sign", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      onSigned(record);
      setSignatureData(null);
      setAcceptChecked(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSigning(false);
    }
  }, [acceptChecked, fiscalYearId, onSigned, reviewPhase, signatureData]);

  const handleApprove = useCallback(async () => {
    if (!signature?.id) return;
    setApproving(true);
    setError(null);
    try {
      const record = await apiJson<CorporateCardSignatureRecord>(
        `/api/corporate-card-signatures/${signature.id}/approve`,
        { method: "POST" }
      );
      onApproved?.(record);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApproving(false);
    }
  }, [onApproved, signature?.id]);

  const handleResubmit = useCallback(async () => {
    setResubmitting(true);
    setError(null);
    try {
      const payload: Record<string, string> = { fiscalYearId };
      if (reviewPhase) payload.reviewPhase = reviewPhase;
      const record = await apiJson<CorporateCardSignatureRecord>("/api/corporate-card-signatures/resubmit", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      onResubmitted?.(record);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setResubmitting(false);
    }
  }, [fiscalYearId, onResubmitted, reviewPhase]);

  const showSignForm =
    canSign &&
    (!signature || signature.status === "PendingEmployee" || signature.status === "ReturnedForAmendments");
  const canManagerApprove = signature?.canManagerApprove === true;
  const canCeoApprove = signature?.canCeoApprove === true;
  const showApproveAction = canManagerApprove || canCeoApprove;

  return (
    <section
      data-scorecard-signature-block
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      aria-label="Corporate card signature and approval"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {scopeLabel ?? "Moderated corporate card"} — acceptance &amp; approval
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            After moderated performance rolls up from departments and individuals, a manager+ preparer signs this
            corporate card. Manager and CEO approve in sequence — same workflow as individual moderated scorecards.
          </p>
        </div>
        {signature ? (
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${signatureStatusTone[signature.status]}`}
          >
            {signatureStatusLabel[signature.status]}
          </span>
        ) : null}
      </div>

      {!printMode ? (
        <div className="mt-4">
          <ApprovalWorkflowSteps status={signature?.status ?? null} />
        </div>
      ) : null}

      {signature?.status === "ReturnedForAmendments" && signature.amendmentComments ? (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-semibold text-rose-950">Amendment feedback</p>
          <p className="mt-2 whitespace-pre-wrap text-sm text-rose-900">{signature.amendmentComments}</p>
          <p className="mt-2 text-xs text-rose-800">
            Requested by {signature.amendmentRequestedBy?.name ?? "reviewer"}
            {signature.amendmentRequestedAt
              ? ` · ${formatSignatureDate(signature.amendmentRequestedAt)}`
              : ""}
          </p>
          <p className="mt-2 text-xs font-medium text-rose-900">
            Review the moderated roll-up above, then sign again to send the revised corporate card back for approval.
          </p>
        </div>
      ) : null}

      {signature && signature.status !== "PendingEmployee" && signature.status !== "ReturnedForAmendments" ? (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Preparer</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {signature.employeeSignedName ?? signature.signedByUser?.name ?? userName}
            </p>
            <p className="text-sm text-slate-600">{fiscalYearLabel}</p>
            <p className="mt-2 text-xs text-slate-600">
              Signed:{" "}
              <span className="font-medium text-slate-900">{formatSignatureDate(signature.employeeSignedAt)}</span>
            </p>
            <div className="mt-3 border-t border-slate-200 pt-3">
              <SignatureImage
                dataUrl={signature.signatureData}
                signedName={signature.employeeSignedName}
                className="h-16 max-w-full object-contain"
              />
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Manager approval</p>
            {signature.managerApprovedAt ? (
              <>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {signature.managerApprovedBy?.name ?? "Manager"}
                </p>
                <p className="text-xs text-slate-600">{formatSignatureDate(signature.managerApprovedAt)}</p>
                <p className="mt-2 text-xs font-medium text-emerald-700">Approved</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-amber-700">Awaiting manager approval</p>
            )}
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CEO approval</p>
            {signature.ceoApprovedAt ? (
              <>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {signature.ceoApprovedBy?.name ?? "CEO"}
                </p>
                <p className="text-xs text-slate-600">{formatSignatureDate(signature.ceoApprovedAt)}</p>
                <p className="mt-2 text-xs font-medium text-emerald-700">Approved</p>
              </>
            ) : signature.status === "ManagerApproved" ? (
              <p className="mt-1 text-sm text-amber-700">Awaiting CEO approval</p>
            ) : (
              <p className="mt-1 text-sm text-slate-500">Pending manager sign-off first</p>
            )}
          </div>
        </div>
      ) : null}

      {canResubmit && signature && signature.status !== "PendingEmployee" && !printMode ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4" data-no-print>
          <p className="text-sm font-medium text-amber-950">Need to re-attest this moderated roll-up?</p>
          <p className="mt-1 text-xs text-amber-900">
            Resubmit to unlock the signature workflow. You will need to sign again when moderation is complete.
          </p>
          {error ? <p className="mt-2 text-sm text-rose-700">{error}</p> : null}
          <button
            type="button"
            onClick={() => void handleResubmit()}
            disabled={resubmitting}
            className="mt-3 rounded-md border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {resubmitting ? "Resubmitting…" : "Resubmit corporate card"}
          </button>
        </div>
      ) : null}

      {showApproveAction && !printMode ? (
        <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50 p-4" data-no-print>
          <p className="text-sm font-medium text-indigo-950">
            {canManagerApprove
              ? "This moderated corporate card is ready for your manager approval."
              : "This moderated corporate card is ready for CEO final approval."}
          </p>
          {error ? <p className="mt-2 text-sm text-rose-700">{error}</p> : null}
          <button
            type="button"
            onClick={() => void handleApprove()}
            disabled={approving}
            className="mt-3 rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {approving
              ? "Approving…"
              : canManagerApprove
                ? "Approve as manager"
                : "Approve as CEO"}
          </button>
        </div>
      ) : null}

      {showSignForm && !printMode ? (
        <div className="mt-4 space-y-4" data-no-print>
          <dl className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-600">Preparer</dt>
              <dd className="font-medium text-slate-900">{userName}</dd>
            </div>
            <div>
              <dt className="text-slate-600">Fiscal year</dt>
              <dd className="font-medium text-slate-900">{fiscalYearLabel}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-600">Date</dt>
              <dd className="font-medium text-slate-900">{formatSignatureDate(new Date().toISOString())}</dd>
            </div>
          </dl>
          <DigitalSignaturePad disabled={signing} onChange={setSignatureData} />
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={acceptChecked}
              onChange={(e) => setAcceptChecked(e.target.checked)}
              disabled={signing}
            />
            <span>
              I confirm that I have reviewed the moderated corporate balanced scorecard roll-up for {fiscalYearLabel},
              accept the official performance figures shown, and authorize this digital signature as my acknowledgement.
            </span>
          </label>
          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
          <button
            type="button"
            onClick={() => void handleSign()}
            disabled={signing || !signatureData || !acceptChecked}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {signing ? "Signing…" : "Accept & sign digitally"}
          </button>
        </div>
      ) : null}

      {!showSignForm && !signature && !showApproveAction ? (
        <p className="mt-3 text-sm text-slate-600">
          No signature on record for this fiscal year. A manager+ preparer can sign once moderated roll-up is ready.
        </p>
      ) : null}
    </section>
  );
}
