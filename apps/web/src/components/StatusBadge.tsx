const tone: Record<string, string> = {
  Draft: "bg-slate-200 text-slate-800",
  Submitted: "bg-sky-100 text-sky-900",
  Moderated: "bg-violet-100 text-violet-900",
  Approved: "bg-emerald-100 text-emerald-900",
  Locked: "bg-zinc-300 text-zinc-900"
};

/** Display labels: staff self-evaluate their scorecards, so Draft/Submitted read as self-evaluation states. */
const label: Record<string, string> = {
  Draft: "Not self evaluated",
  Submitted: "Self evaluated"
};

export const scorecardStatusLabel = (status: string) => label[status] ?? status;

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${tone[status] ?? "bg-slate-100 text-slate-700"}`}
    >
      {scorecardStatusLabel(status)}
    </span>
  );
}
