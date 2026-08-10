# Live UX & calculation stability fixes — design

**Date:** 2026-07-14  
**Status:** Approved  
**Constraint:** No deletion of users, KPIs, scorecards, or application database data.

## Goals

1. Decisions pages show each employee’s **home department** (user profile).
2. Hide **ARSO admin** from decisions lists (`SystemAdmin` **or** `ADMIN_EMAIL`).
3. Percentage-measure KPIs **average** (not sum) consistently across API/UI/PDF/financial paths.
4. **% achievement** capped at **100** for all measures (incl. moderated); UI shows capped main value and **Actual: X%** below when uncapped > 100.
5. Sort KPIs by display **`srNo`** (natural numeric) when present, else integer **`no`**, on individual workspace/card and Plan/Check/Act.
6. Stabilize quadrant totals on monthly performance UIs (no flicker/race during refresh).

## Non-goals

- Database resets or bulk deletes
- Redesign of decisions workflow
- Full aggregation SSOT rewrite (only known inconsistent call sites)

## Design decisions

| Topic | Decision |
|-------|----------|
| Department | `User.department` (home), not first KPI cascade department |
| Admin hide | Exclude if role is `SystemAdmin` **or** email equals `ADMIN_EMAIL` |
| % aggregation | Percentage → average; Number/Currency → sum |
| Achievement cap | Cap at 100 for **all** measures (`allowOverachievement: false` on live paths) |
| Achievement UI | Main = capped; subtitle `Actual: {uncapped}%` only when uncapped > capped |
| Sort | `srNo` natural numeric first, fallback `no` |
| Flicker | Keep previous totals during silent refresh; ignore stale loads; refresh parent rollups after child saves |

## Surfaces

- API: `actPerformanceDecisions`, `quadrantTotalsReport`, `calculation` callers, shared/financial % paths
- Web: `ScorecardAchievementPercent`, decisions panel (list from API), sort helpers, staff/check/corporate performance grids, pro-rata/KRI/PDF fallbacks

## Verification

- Unit tests for department source, admin filter, % average fallbacks, achievement display labels, srNo sort
- Manual: decisions list, one % KPI period total, achievement >100%, sorted grids, quadrant cards after month save
- Clean rebuild of API + web; clear stale Node/PM2 processes on app ports (no DB wipe)
