"use client";

const fmt = (value: number) => (Number.isFinite(value) ? value.toFixed(2) : "—");

const fmtDiff = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
};

const diffClass = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "text-slate-500";
  if (value > 0) return "text-emerald-700";
  return "text-rose-700";
};

type Variant = "halfYear" | "yearEnd";

const VARIANT_COPY: Record<
  Variant,
  {
    title: string;
    description: string;
    periodLabel: string;
    border: string;
    gradient: string;
    accent: string;
  }
> = {
  halfYear: {
    title: "Half-year score (live)",
    description:
      "Objective Q1 + Q2 weighted total. Refreshes automatically when self-evaluations or moderated values change.",
    periodLabel: "M1–6",
    border: "border-amber-300",
    gradient: "from-amber-50 via-white to-white",
    accent: "text-amber-800"
  },
  yearEnd: {
    title: "Year-end score (live)",
    description:
      "Full-year cumulative weighted total. Refreshes automatically when self-evaluations or moderated values change.",
    periodLabel: "Full year",
    border: "border-emerald-300",
    gradient: "from-emerald-50 via-white to-white",
    accent: "text-emerald-800"
  }
};

type Props = {
  variant?: Variant;
  selfWeighted: number;
  moderatedWeighted: number;
  refreshing?: boolean;
  refreshedAt: Date | null;
};

export function HalfYearLiveSummary({
  variant = "halfYear",
  selfWeighted,
  moderatedWeighted,
  refreshing = false,
  refreshedAt
}: Props) {
  const copy = VARIANT_COPY[variant];
  const delta = moderatedWeighted - selfWeighted;

  return (
    <section
      className={`rounded-xl border ${copy.border} bg-gradient-to-br ${copy.gradient} p-5 shadow-sm`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={`text-xs font-semibold uppercase tracking-wide ${copy.accent}`}>{copy.title}</p>
          <p className="mt-1 text-sm text-slate-600">{copy.description}</p>
        </div>
        <p className="text-xs text-slate-500" aria-live="polite">
          {refreshing ? "Updating…" : refreshedAt ? `Last updated ${refreshedAt.toLocaleTimeString()}` : null}
        </p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Self-evaluated</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{fmt(selfWeighted)}</p>
          <p className="mt-1 text-xs text-slate-500">Weighted score ({copy.periodLabel})</p>
        </div>
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-violet-700">Moderated</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-violet-900">{fmt(moderatedWeighted)}</p>
          <p className="mt-1 text-xs text-violet-700">Official calibrated total</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Difference</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${diffClass(delta)}`}>{fmtDiff(delta)}</p>
          <p className="mt-1 text-xs text-slate-500">Moderated minus self</p>
        </div>
      </div>
    </section>
  );
}
