export const NAV_BADGES_REFRESH_EVENT = "bsc:refresh-nav-badges";

export function refreshNavBadges() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NAV_BADGES_REFRESH_EVENT));
}
