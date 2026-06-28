"use client";

import type { ReactNode } from "react";
import { SectionJumpNav, type JumpSection } from "@/components/SectionJumpNav";

type WorkspacePageShellProps = {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  jumpSections?: JumpSection[];
  children: ReactNode;
  className?: string;
};

export function WorkspacePageShell({
  title,
  description,
  actions,
  jumpSections,
  children,
  className = ""
}: WorkspacePageShellProps) {
  return (
    <div className={`space-y-5 ${className}`}>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
            {description ? <div className="mt-2 text-sm text-slate-600">{description}</div> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </section>
      {jumpSections ? <SectionJumpNav sections={jumpSections} /> : null}
      {children}
    </div>
  );
}
