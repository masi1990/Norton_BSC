# Workspace UI improvements implementation plan

> **Goal:** Reduce scroll fatigue on PMS-BSC scorecard pages with section jump nav, unified period tabs, search/filters, and 409 conflict UX.

**Architecture:** Shared components (`SectionJumpNav`, `ScorecardToolbar`, `VersionConflictBanner`) + `scorecardLineFilters` lib. Period tabs unified via `ROLLUP_PERIOD_TABS` and `IndividualPerformancePeriodTabs`.

**Tech stack:** Next.js App Router, React client components, existing Tailwind patterns.

---

## Completed in this iteration

- [x] `ROLLUP_PERIOD_TABS` + `ScorecardPerformanceGrid` uses `IndividualPerformancePeriodTabs`
- [x] `ScorecardToolbar` with Search button, quadrant/status filters
- [x] `SectionJumpNav` sticky on-page navigation
- [x] Staff Do workspace: filters, jump nav, `VersionConflictBanner`
- [x] Staff Check/Act: filters, jump nav, section IDs
- [x] Corporate performance: jump between half-year and year-end sections
- [x] Moderation: jump nav to filters and queue
- [x] Individual Card Plan: jump nav for filters, weights, lines, signature
- [x] Normalization design spec

## Follow-up (optional)

- [ ] Tab panel ARIA (`aria-controls` / `role="tabpanel"`)
- [ ] Department scorecard Plan page: jump nav

## Completed (2026-06-26 follow-up)

- [x] Manager workspace: jump nav per tab + unified period tabs on preliminary reviews
- [x] Executive workspace: jump nav per tab with section IDs
- [x] Moderation: unified period tabs (`REVIEW_PERIOD_TABS`) + half-year support
- [x] `reviewPerformanceView.ts` shared helpers for manager/moderation metrics

## Verification

1. `/staff` — jump links scroll to scope, search, period, quadrants, KPI lines
2. Search filters KPI rows; Search button scrolls to lines
3. Open two tabs, edit same line → amber conflict banner + reload
4. `/staff/check` — all period tabs + jump nav
5. Corporate performance — jump Half-year / Year-end
6. `/moderation` — jump Filters / Queue; half-year tab on period selector
7. `/manager` — jump nav changes per workspace tab; preliminary reviews show full period tabs
8. `/executive` — jump Overview / Decisions / Quadrants per tab
