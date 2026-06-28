/** Shared labels for KPI line roles and staff / modal copy. */

export const KPI_OWNER_LABEL = "KPI owner";
export const TC_MANAGER_LABEL = "TC manager";
export const ASSIGNEES_LABEL = "Assignees";
export const SUPERVISOR_LABEL = "Supervisor";
export const CONTRIBUTOR_LABEL = "Contributor";

export const EVIDENCE_ACTION_LABEL = "Evidence";
export const STANDARDS_REGISTER_LABEL = "Standards register";

export const KPI_OWNER_MONTH_ENTRY_HINT =
  "Only the KPI owner enters official monthly performance on shared-outcome and standards lines.";

export const STANDARDS_REGISTER_READ_ONLY =
  "Read-only — only the KPI owner may edit the standards register. Everyone on the line can view projects and attachments.";

export const EVIDENCE_LOCKED_MESSAGE =
  "This scorecard is locked — evidence cannot be changed. Contribution narratives and attachments from earlier in the cycle remain visible.";

export function evidenceViewOnlyMessage(viewingOtherEmployee?: string | null): string {
  if (viewingOtherEmployee) {
    return `Read-only — viewing ${viewingOtherEmployee}'s scorecard. Team evidence is visible; only the assigned employee can add or edit their own contributions.`;
  }
  return "Read-only — you can view evidence from everyone on this KPI line. Add or edit contributions on your own scorecard when you are assigned to the line.";
}

export const EVIDENCE_CONTRIBUTION_HINT =
  "Owners, assignees, and supervisors on this line can each add contribution evidence — even when monthly performance is read-only.";
