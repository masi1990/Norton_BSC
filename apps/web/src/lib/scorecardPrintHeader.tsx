"use client";

import { formatSignatureDate } from "@/components/DigitalSignaturePad";

export type ScorecardPrintMetadata = {
  title?: string;
  /** e.g. "Moderated official record" — shown under the title on PDF exports */
  subtitle?: string;
  quarter?: string;
  userName?: string;
  department?: string;
  strategicPeriod?: string;
  fiscalYear?: string;
  employeeSignedAt?: string | null;
  employeeSignedName?: string | null;
  signatureData?: string | null;
  managerApprovedAt?: string | null;
  managerApprovedBy?: string | null;
  ceoApprovedAt?: string | null;
  ceoApprovedBy?: string | null;
};

export function ScorecardPrintHeader({ metadata }: { metadata: ScorecardPrintMetadata }) {
  const items: Array<{ label: string; value: string }> = [
    { label: "Quarter", value: metadata.quarter ?? "—" },
    { label: "User", value: metadata.userName ?? "—" },
    { label: "Department", value: metadata.department ?? "—" },
    { label: "Strategic period", value: metadata.strategicPeriod ?? "—" },
    { label: "Fiscal year", value: metadata.fiscalYear ?? "—" },
    { label: "Date printed", value: "—" }
  ];

  const hasSignature = metadata.employeeSignedAt || metadata.signatureData;

  return (
    <>
      <header data-scorecard-print-header className="hidden rounded-lg border border-slate-200 bg-slate-50 p-3 print:block">
        {metadata.title ? (
          <p data-scorecard-print-title className="text-sm font-semibold text-slate-900">
            {metadata.title}
          </p>
        ) : null}
        <dl data-scorecard-print-meta className="mt-2 grid gap-1 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.label} className="flex gap-1">
              <dt>{item.label}:</dt>
              <dd
                data-scorecard-printed-at={item.label === "Date printed" ? "" : undefined}
                className="font-medium text-slate-900"
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </header>
      {hasSignature ? (
        <div
          data-scorecard-print-signature
          className="mt-3 hidden rounded-lg border border-slate-300 bg-white p-3 print:block"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Digital signature &amp; acceptance</p>
          <div className="mt-2 grid gap-3 text-xs text-slate-700 sm:grid-cols-3">
            <div>
              <p className="font-semibold text-slate-800">Employee</p>
              <p>{metadata.employeeSignedName ?? metadata.userName ?? "—"}</p>
              <p>{metadata.department ?? "—"}</p>
              <p className="mt-1 text-slate-600">{formatSignatureDate(metadata.employeeSignedAt)}</p>
              {metadata.signatureData ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={metadata.signatureData}
                  alt="Employee signature"
                  className="mt-2 h-12 max-w-[180px] object-contain"
                />
              ) : null}
            </div>
            <div>
              <p className="font-semibold text-slate-800">Manager approval</p>
              <p>{metadata.managerApprovedBy ?? "—"}</p>
              <p className="text-slate-600">{formatSignatureDate(metadata.managerApprovedAt)}</p>
            </div>
            <div>
              <p className="font-semibold text-slate-800">CEO approval</p>
              <p>{metadata.ceoApprovedBy ?? "—"}</p>
              <p className="text-slate-600">{formatSignatureDate(metadata.ceoApprovedAt)}</p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
