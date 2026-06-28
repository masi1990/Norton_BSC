"use client";

import { useCallback, useEffect, useState } from "react";
import { type PortalAccent, portalChipClass } from "@/lib/portalButtonStyles";
import { highlightJumpTarget } from "@/lib/sectionJumpHighlight";

export type JumpSection = {
  id: string;
  label: string;
  badge?: string;
};

type SectionJumpNavProps = {
  sections: JumpSection[];
  className?: string;
  ariaLabel?: string;
  accent?: PortalAccent;
};

export function SectionJumpNav({
  sections,
  className = "",
  ariaLabel = "Jump to section",
  accent = "neutral"
}: SectionJumpNavProps) {
  const [activeId, setActiveId] = useState<string | null>(sections[0]?.id ?? null);

  useEffect(() => {
    if (sections.length === 0) return;

    const observers: IntersectionObserver[] = [];
    const visible = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (!id) continue;
          if (entry.isIntersecting) {
            visible.set(id, entry.intersectionRatio);
          } else {
            visible.delete(id);
          }
        }
        if (visible.size === 0) return;
        let bestId = sections[0].id;
        let bestRatio = 0;
        for (const section of sections) {
          const ratio = visible.get(section.id) ?? 0;
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = section.id;
          }
        }
        if (bestRatio > 0) setActiveId(bestId);
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] }
    );

    for (const section of sections) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }
    observers.push(observer);

    return () => observer.disconnect();
  }, [sections]);

  const handleClick = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.focus({ preventScroll: true });
      highlightJumpTarget(id);
      setActiveId(id);
    }
  }, []);

  if (sections.length === 0) return null;

  return (
    <nav
      className={`sticky top-0 z-30 -mx-1 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/80 ${className}`}
      aria-label={ariaLabel}
    >
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">On this page</p>
      <div className="flex flex-wrap gap-1.5">
        {sections.map((section) => {
          const isActive = activeId === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => handleClick(section.id)}
              aria-current={isActive ? "true" : undefined}
              className={`inline-flex items-center gap-1.5 ${portalChipClass(accent, isActive)}`}
            >
              {section.label}
              {section.badge ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                    isActive ? "bg-white/80 text-slate-800" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {section.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
