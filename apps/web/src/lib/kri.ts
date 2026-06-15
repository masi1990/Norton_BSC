/** Scorecard KRI from calculation engine (quarter pro-rata target). */
export type KriStatus = "OK" | "ADDRESS";

/** Legacy moderation bands — still used on Check/Act portals. */
export type KriBand = "Green" | "Yellow" | "Red";

export const deriveKriBand = (percentAchieve: number): KriBand => {
  if (percentAchieve >= 80) return "Green";
  if (percentAchieve >= 50) return "Yellow";
  return "Red";
};

export const kriStatusClass = (status: KriStatus): string => {
  if (status === "OK") return "bg-emerald-100 text-emerald-900";
  return "bg-red-100 text-red-900";
};

export const kriBandClass = (band: KriBand): string => {
  if (band === "Green") return "bg-emerald-100 text-emerald-900";
  if (band === "Yellow") return "bg-amber-100 text-amber-900";
  return "bg-rose-100 text-rose-900";
};

/** % achievement status: OK at or above 90%, ADDRESS at 89% or below. */
export const deriveAchievementStatus = (percent: number): KriStatus => {
  if (!Number.isFinite(percent)) return "ADDRESS";
  return percent >= 90 ? "OK" : "ADDRESS";
};

/** % achievement styling: green at or above 90%, red at 89% or below. */
export const achievementPercentClass = (percent: number): string => {
  if (!Number.isFinite(percent)) return "text-slate-500";
  return deriveAchievementStatus(percent) === "OK"
    ? "font-medium text-emerald-700"
    : "font-medium text-rose-700";
};
