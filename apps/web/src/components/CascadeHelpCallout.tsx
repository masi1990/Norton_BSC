export function CascadeHelpCallout({ className = "mt-3" }: { className?: string }) {
  return (
    <details className={`${className} rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600`}>
      <summary className="cursor-pointer font-medium text-slate-800">How Plan and Performance differ</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>
          <strong>Plan (once per year):</strong> Cascade targets and weights downward.
        </li>
        <li>
          <strong>Do (monthly):</strong> Individuals capture performance at the bottom — the only place raw data is
          entered.
        </li>
        <li>
          <strong>Check:</strong> After submission and moderation, performance automatically rolls up for supervisors
          and executives.
        </li>
        <li>
          <strong>Corporate scorecard</strong> is the result of moderated roll-up, not a separate place to re-type
          numbers.
        </li>
      </ul>
    </details>
  );
}
