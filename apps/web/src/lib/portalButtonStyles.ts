/** Shared portal tab/button tokens — light active fills with visible colored borders. */

export type PortalAccent = "plan" | "do" | "check" | "act" | "neutral";

export const PORTAL_ACCENT: Record<
  PortalAccent,
  {
    tabActive: string;
    tabInactive: string;
    chipActive: string;
    chipInactive: string;
    primaryBtn: string;
    focusRing: string;
  }
> = {
  plan: {
    tabActive:
      "border-2 border-indigo-500 bg-indigo-50 text-indigo-950 shadow-sm ring-2 ring-indigo-200/60",
    tabInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-950",
    chipActive: "border-2 border-indigo-500 bg-indigo-50 text-indigo-950",
    chipInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60",
    primaryBtn:
      "border-2 border-indigo-600 bg-indigo-600 text-white hover:border-indigo-700 hover:bg-indigo-700",
    focusRing: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
  },
  do: {
    tabActive:
      "border-2 border-cyan-600 bg-cyan-50 text-cyan-950 shadow-sm ring-2 ring-cyan-200/60",
    tabInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-cyan-400 hover:bg-cyan-50/50 hover:text-cyan-950",
    chipActive: "border-2 border-cyan-600 bg-cyan-50 text-cyan-950",
    chipInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-cyan-400 hover:bg-cyan-50/60",
    primaryBtn:
      "border-2 border-cyan-700 bg-cyan-700 text-white hover:border-cyan-800 hover:bg-cyan-800",
    focusRing: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2"
  },
  check: {
    tabActive:
      "border-2 border-amber-600 bg-amber-50 text-amber-950 shadow-sm ring-2 ring-amber-200/60",
    tabInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:bg-amber-50/50 hover:text-amber-950",
    chipActive: "border-2 border-amber-600 bg-amber-50 text-amber-950",
    chipInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:bg-amber-50/60",
    primaryBtn:
      "border-2 border-amber-700 bg-amber-700 text-white hover:border-amber-800 hover:bg-amber-800",
    focusRing: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
  },
  act: {
    tabActive:
      "border-2 border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm ring-2 ring-emerald-200/60",
    tabInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 hover:text-emerald-950",
    chipActive: "border-2 border-emerald-600 bg-emerald-50 text-emerald-950",
    chipInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/60",
    primaryBtn:
      "border-2 border-emerald-700 bg-emerald-700 text-white hover:border-emerald-800 hover:bg-emerald-800",
    focusRing: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
  },
  neutral: {
    tabActive:
      "border-2 border-slate-600 bg-slate-100 text-slate-900 shadow-sm ring-2 ring-slate-200/80",
    tabInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900",
    chipActive: "border-2 border-slate-600 bg-slate-100 text-slate-900",
    chipInactive:
      "border-2 border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50",
    primaryBtn:
      "border-2 border-slate-800 bg-slate-800 text-white hover:border-slate-900 hover:bg-slate-900",
    focusRing: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
  }
};

export function portalTabClass(accent: PortalAccent, isActive: boolean): string {
  const tokens = PORTAL_ACCENT[accent];
  return `${isActive ? tokens.tabActive : tokens.tabInactive} ${tokens.focusRing} rounded-lg px-3 py-2 text-sm font-semibold transition`;
}

export function portalChipClass(accent: PortalAccent, isActive: boolean): string {
  const tokens = PORTAL_ACCENT[accent];
  return `${isActive ? tokens.chipActive : tokens.chipInactive} ${tokens.focusRing} rounded-lg px-2.5 py-1.5 text-xs font-medium transition`;
}

export function portalPrimaryBtnClass(accent: PortalAccent): string {
  const tokens = PORTAL_ACCENT[accent];
  return `${tokens.primaryBtn} ${tokens.focusRing} rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50`;
}
