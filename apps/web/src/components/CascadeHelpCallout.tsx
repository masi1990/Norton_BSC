import Link from "next/link";

export type CascadeHelpVariant = "plan" | "do" | "check" | "act" | "general";

const variantCopy: Record<
  CascadeHelpVariant,
  { title: string; bullets: Array<{ text: string; strong?: string }> }
> = {
  general: {
    title: "How Plan and Performance differ",
    bullets: [
      { strong: "Plan (once per year):", text: "Cascade targets and weights downward." },
      {
        strong: "Do (monthly):",
        text: "Individuals capture performance at the bottom — the only place raw data is entered (with SSOT exceptions below)."
      },
      {
        strong: "Check:",
        text: "After submission and moderation, performance automatically rolls up for supervisors and executives."
      },
      {
        text: "Corporate scorecard is the result of moderated roll-up, not a separate place to re-type numbers."
      }
    ]
  },
  plan: {
    title: "Cascade hierarchy (Plan)",
    bullets: [
      {
        strong: "Corporate → Department → Individual:",
        text: "Set aggregation mode at corporate setup, then cascade targets and weights."
      },
      {
        strong: "Shared outcome:",
        text: "One official number — designate exactly one KPI owner per line on the Individual Card."
      },
      {
        strong: "Matrix org:",
        text: "Set each person’s reporting manager in Setup; override per-line reviewers on the Individual Card when needed."
      },
      {
        text: "Standards KPIs link to a Technical Committee — the KPI owner maintains official stage counts; the TC manager is configured in Setup."
      }
    ]
  },
  do: {
    title: "Capture rules (Do)",
    bullets: [
      {
        strong: "Shared outcome / standards:",
        text: "Only the KPI owner edits official months; assignees and supervisors see synced read-only values."
      },
      {
        strong: "Decomposed sum:",
        text: "Each assignee enters their slice only — targets must partition the parent."
      },
      {
        strong: "Manager workspace:",
        text: "Reviews people (direct reports + matrix assignments), not team totals on shared KPIs."
      },
      {
        text: "Attach contribution evidence on shared lines even when months are read-only — owners, assignees, and supervisors may all contribute."
      }
    ]
  },
  check: {
    title: "Roll-up and validation (Check)",
    bullets: [
      {
        strong: "Moderation:",
        text: "Official roll-up uses moderated months, not draft self-assessments."
      },
      {
        strong: "Standards pipeline:",
        text: "Reads one SSOT per TC line — never sums assignee duplicates."
      },
      {
        text: "Manager moderation validates people; department and corporate views read outcome signals."
      }
    ]
  },
  act: {
    title: "Governance loop (Act)",
    bullets: [
      {
        strong: "Executive decisions:",
        text: "Adjust strategy, weights, or ownership — then re-enter Plan for the next cycle."
      },
      {
        text: "Plan card and moderated scorecard approvals follow the reporting-manager chain before CEO adoption."
      }
    ]
  }
};

export function CascadeHelpCallout({
  className = "mt-3",
  variant = "general"
}: {
  className?: string;
  variant?: CascadeHelpVariant;
}) {
  const copy = variantCopy[variant];
  return (
    <details className={`${className} rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600`}>
      <summary className="cursor-pointer font-medium text-slate-800">{copy.title}</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {copy.bullets.map((item) => (
          <li key={item.strong ?? item.text}>
            {item.strong ? <strong>{item.strong}</strong> : null} {item.text}
          </li>
        ))}
      </ul>
      {variant === "plan" ? (
        <p className="mt-2 text-xs text-slate-500">
          Configure TC managers in{" "}
          <Link href="/setup" className="font-medium text-indigo-700 hover:underline">
            Setup hub
          </Link>
          ; designate KPI owners on{" "}
          <Link href="/individual-scorecard" className="font-medium text-indigo-700 hover:underline">
            Individual Card
          </Link>
          .
        </p>
      ) : null}
    </details>
  );
}
