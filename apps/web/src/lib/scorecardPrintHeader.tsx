"use client";

export type ScorecardPrintMetadata = {
  title?: string;
  quarter?: string;
  userName?: string;
  department?: string;
  strategicPeriod?: string;
  fiscalYear?: string;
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

  return (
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
  );
}
