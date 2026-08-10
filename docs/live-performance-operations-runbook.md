# Live Performance Operations Runbook

This system is live. Do not reset, truncate, reseed, or delete application data unless leadership explicitly approves a maintenance window and database backup.

## Global Performance Sync

- Use the dashboard **Sync all performance** button after financial canonical changes, standards register changes, process-owner corrections, or moderation recalibration.
- Only one sync can run per fiscal year at a time. If the dashboard reports that a sync is already running, wait and retry after it finishes.
- After sync, verify dashboard performance, financial matrix, standards pipeline, corporate performance, moderation, and staff views for the same fiscal year.
- Treat sync as reconciliation. It should not replace normal user save flows or be run repeatedly to mask unclear ownership or target setup.

## Concurrent Saves

- Version conflicts mean another save won the race. Reload the latest row, review the values, then save again.
- Do not manually overwrite conflict errors by editing database rows.
- For financial KPIs, canonical months are the source of truth and sync over KPI-owner and assignee scorecard months.
- For standards KPIs, the standards register is the source of truth and syncs monthly stage counts to scorecards.

## Moderation Rules

- Moderators may save moderated values while a row is Submitted or Moderated.
- Once a KPI is Approved, it is locked for normal moderators.
- CEO/SystemAdmin override is allowed for approved moderated performance and should include a clear rationale.
- Use bulk approval only after reviewing expanded KPI details for the affected rows.

## Release Checklist

- Run API unit tests with `npm test`.
- Run targeted web lint/type checks for edited files.
- Export sample PDFs for corporate performance, staff/check, moderation, standards, and the financial matrix.
- Manually test a concurrent-save conflict using two browser sessions before live rollout.
- Confirm no destructive database commands were run.

## Process Improvements

- Assign one owner for each financial canonical line and standards register line.
- Review KPI lines with many initiatives monthly and collapse/archive inactive initiative rows during planning.
- Keep a short incident log for sync conflicts, approval overrides, and financial canonical corrections.
- Schedule a weekly admin check of dashboard sync results and standards/financial SSOT drift.
