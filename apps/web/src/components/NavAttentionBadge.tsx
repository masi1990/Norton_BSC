"use client";

/** Compact count badge for sidebar / mobile nav items. */
export function NavAttentionBadge({
  count,
  active = false
}: {
  count: number;
  active?: boolean;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={`inline-flex min-w-[1.125rem] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none ${
        active
          ? "bg-rose-600 text-white ring-2 ring-white"
          : "bg-rose-600 text-white shadow-sm"
      }`}
      title={`${count} item${count === 1 ? "" : "s"} need attention`}
      aria-label={`${count} unread`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
