/** Shared styles for performance / plan numeric inputs (Do, Check, Act, Plan). */

const disabledClass =
  "disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-70";

/** Monthly actual entry (Do + Moderation). */
export function performanceMonthInputClass(options?: {
  accent?: "default" | "moderation";
  saving?: boolean;
}): string {
  const accent = options?.accent ?? "default";
  const border =
    accent === "moderation" ? "border-amber-300 focus:border-amber-500 focus:ring-amber-200" : "border-slate-300 focus:border-cyan-500 focus:ring-cyan-200";
  const saving = options?.saving ? "ring-2 ring-sky-200/80" : "";
  return [
    "min-h-9 w-full min-w-[5.5rem] max-w-[8rem] rounded border bg-white px-2.5 py-1.5 text-sm tabular-nums",
    "focus:outline-none focus:ring-2",
    border,
    saving,
    disabledClass
  ].join(" ");
}

/** Plan-phase target / weight fields. */
export function performancePlanValueInputClass(options?: { invalid?: boolean; saving?: boolean }): string {
  const invalid = options?.invalid ? "border-rose-400 ring-1 ring-rose-200" : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200";
  const saving = options?.saving ? "ring-2 ring-indigo-200/80" : "";
  return [
    "w-full min-w-[5.5rem] max-w-[10rem] rounded border bg-white px-2.5 py-1.5 text-sm tabular-nums",
    "focus:outline-none focus:ring-2",
    invalid,
    saving,
    disabledClass
  ].join(" ");
}

/** Generic wider text/number field in scorecard tables. */
export function performanceTableInputClass(): string {
  return `w-full min-w-[6rem] max-w-[12rem] rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 ${disabledClass}`;
}
