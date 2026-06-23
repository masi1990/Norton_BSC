# BSC Cascade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the two-cascade Norton BSC model (Plan downward, moderated Performance upward) with matrix-org supervision, mode-aware roll-up, standards SSOT, and safe concurrent saves — per `Cascade.md`.

**Architecture:** Schema-first migrations (A→E), pure roll-up logic, API scope, then UI. Standards and concurrency build on `aggregationMode` + `isProcessOwner` patterns used for `FinancialKPIValue`.

**Tech stack:** Prisma/PostgreSQL, Express (`apps/api`), Next.js (`apps/web`), Vitest/supertest.

**Branch:** `feat/cascade-phase-1-migration-a` (Phase 0 on `main`; Phases 1+ on this branch until merge).

**Related specs:** `Cascade.md`, `Notes.md`, `implementationPlan.md`

---

## Progress summary

| Phase | Name | Status | Commit |
|-------|------|--------|--------|
| 0 | Plan vs Performance UI | ✅ Done | `d6d30b4` on `main` |
| 1 | Migration A — foundations | ✅ Done | `321996d` |
| 2 | Mode-aware roll-up | ✅ Done | `0a38236` |
| 3 | Manager scope | ✅ Done | `34361ed` |
| 4 | Corp/dept performance tabs | ✅ Done | `917ae6c` |
| 5 | Moderated official roll-up | ✅ Done | `95e044e` |
| 6 | Matrix reviewer | ✅ Done | — |
| 7 | Migration B — concurrency | ✅ Done | — |
| 8 | Standards schema (Migration C) | ✅ Done | — |
| 9 | Standards entry modal + PUT | ✅ Done | — |
| 10–12 | Pipeline, PDF, hardening | ⏳ Pending | — |

---

## Guiding principles

1. **One phase = one shippable outcome** — validate before the next phase.
2. **Backend truth before UI polish** — roll-up correctness before dashboards.
3. **Additive migrations only** — nullable columns, backfills; never `prisma migrate reset` on dev DB.
4. **Decision gates** — resolve open items at the phase that needs them (see §Open decisions).
5. **Test with unique fixtures** — upserts / active FY from dev DB; `TEST_WIPE_DB=1` only for isolated runs.

---

## Phase 0 — Training & UI clarity ✅

**Outcome:** Users see Plan vs Performance before behaviour changes.

**Files:**
- `apps/web/src/components/PlanPerformanceTabs.tsx`
- `apps/web/src/components/CascadeHelpCallout.tsx`
- `apps/web/src/app/(main)/corporate-scorecard/performance/page.tsx` (stub)
- `apps/web/src/app/(main)/department-scorecards/performance/page.tsx` (stub)
- Plan pages: `CorporateCardKpisClient.tsx`, `department-scorecards/page.tsx`, `individual-scorecard/page.tsx`, `staff/page.tsx`

**Done when:** Nav and headers say Plan vs Performance; no API/schema changes.

---

## Phase 1 — Migration A ✅

**Outcome:** Data model supports archetypes and people-based supervision.

### Schema (`apps/api/prisma/migrations/20260623120000_cascade_migration_a/`)

- `KpiAggregationMode` on `CorporateKPI` (default `IndependentWeighted`)
- `User.reportingManagerUserId`
- `IndividualKPICascaded.reviewingManagerUserId`
- Backfill: `useCanonicalFinancialValues = true` → `SharedOutcome`

### API

- `apps/api/src/kpiAggregationMode.ts` — `resolveCorporateAggregationMode`, validation helpers
- `apps/api/src/app.ts` — corporate KPI + user + assignment PATCH
- `apps/api/src/userAccount.ts` — serialize reporting manager
- `apps/api/scripts/backfill-aggregation-mode.ts`

### UI

- `apps/web/src/lib/kpiAggregationMode.ts`
- `CorporateKpiForm.tsx`, `CorporateCardKpisClient.tsx`, `StrategyHierarchyManager.tsx`
- `DashboardUserManagement.tsx`, `SetupsWorkspace.tsx` — reporting manager picker

### Tests

- `apps/api/tests/aggregationModeSchema.test.ts` (6 tests)

**Decision gates resolved:** D1 default `IndependentWeighted`; D2 warn + block roll-up without process owner (Phase 2).

---

## Phase 2 — Mode-aware roll-up engine ✅

**Outcome:** Department and corporate grids respect `aggregationMode`; shared KPIs no longer sum assignees blindly.

**Depends on:** Phase 1.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted). `aggregationRollup.test.ts` — 7/7 passing.

### 2.1 Core logic — `apps/api/src/sharedKpiPerformance.ts`

Add:

| Function | Purpose |
|----------|---------|
| `scorecardToMonthsForRollup(sc, signal)` | `self` or `moderated` months for roll-up |
| `rollupDepartmentKpiMonths(...)` | Mode-aware roll-up per department KPI line |
| `weightedAchievementMonths(...)` | `IndependentWeighted` algorithm |
| `validateTargetPartition(...)` | `DecomposedSum` target sum check |
| `isSharedOutcomeLine(corp)` | `SharedOutcome` or canonical financial |

**Algorithms:**

| `aggregationMode` | Roll-up |
|-------------------|---------|
| `SharedOutcome` | `FinancialKPIValue` if canonical; else process-owner months only; else `pendingProcessOwner` |
| `DecomposedSum` | Sum assignee months (Number/Currency); avg for Percentage |
| `IndependentWeighted` | Weighted average of achievement % → map to parent target |

### 2.2 Grid — `apps/api/src/scorecardGrid.ts`

- `performanceFromDepartmentKpiLine` → `rollupDepartmentKpiMonths`
- `rollupPerformance` → pass `aggregationMode`
- Individual grid: `readOnlyMonths` when `SharedOutcome` && !`isProcessOwner`
- Optional DTO: `rollupSource`, `pendingProcessOwner`

### 2.3 Enforcement — `apps/api/src/app.ts`

- `PATCH /api/scorecards/:id/months` — reject non-owner on `SharedOutcome` (non-canonical)
- `PATCH /api/kpis/assignments/individuals/:id` — one `isProcessOwner` per `departmentKpiId`; `DecomposedSum` partition validation

### 2.4 Tests — `apps/api/tests/aggregationRollup.test.ts`

- [x] `SharedOutcome` + 3 assignees same actual → corp total = SSOT, not 3×
- [x] `DecomposedSum` targets 40+35+25 → sum matches parent
- [x] `IndependentWeighted` → weighted achievement matches manual calc (`weightedAchievementMonths` unit test)
- [x] No process owner → `pendingProcessOwner: true`
- [x] `PATCH /api/scorecards/:id/months` — 403 for non-owner on `SharedOutcome`

**Done when:** All rollup tests pass. (`bscCascade.test.ts` uses isolated FY fixtures; may need `activeFiscalYearId()` pattern if dev DB strategic periods collide.)

### Files changed (Phase 2)

| File | Change |
|------|--------|
| `apps/api/src/sharedKpiPerformance.ts` | `rollupDepartmentKpiMonths`, mode algorithms, `validateTargetPartition` |
| `apps/api/src/scorecardGrid.ts` | Mode-aware roll-up in grids; `rollupSource` / `pendingProcessOwner` DTO |
| `apps/api/src/app.ts` | SharedOutcome month PATCH guard; process-owner + partition validation on assignment PATCH |
| `apps/api/tests/aggregationRollup.test.ts` | New — 7 integration/unit tests |

---

## Phase 3 — Manager scoped to direct reports ✅

**Outcome:** Supervision follows people, not departments.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted). `managerScope.test.ts` — 4/4 passing.

**Files:** `apps/api/src/app.ts` (`/api/manager/performance-overview`), `apps/web/src/app/(main)/manager/page.tsx`

- [x] Filter: `reportingManagerUserId = me` OR `reviewingManagerUserId = me`
- [x] SystemAdmin / CEO optional `?orgWide=true`
- [x] Response: `scope`, `directReportCount`, `submittedCount`, `crossDept`, `visibleViaReview`
- [x] UI: team header, org-wide toggle, cross-dept / matrix-review badges
- [x] Tests: `apps/api/tests/managerScope.test.ts`

---

## Phase 4 — Corporate / department performance tabs ✅

**Outcome:** Bosses see upward roll-up on main cards.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**Files:**
- `apps/web/src/components/ScorecardPerformanceGrid.tsx` — read-only roll-up grid (Q1–Q4 + cumulative)
- `apps/web/src/app/(main)/corporate-scorecard/performance/page.tsx` — wired to `GET /api/scorecards/grid?level=corporate`
- `apps/web/src/app/(main)/department-scorecards/performance/page.tsx` — wired with dept + FY selectors

- [x] Replace performance tab stubs with live grid
- [x] Perspective sections, parent/child KPI lines, quadrant weighted totals
- [x] Badges: pending process owner, financial SSOT

**Note:** Roll-up uses self-evaluated actuals until Phase 5 switches dept/corp grids to moderated signal.

---

## Phase 5 — Moderated-only official roll-up ✅

**Outcome:** Check/Act uses calibrated numbers.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**Files:** `sharedKpiPerformance.ts`, `scorecardGrid.ts`, `app.ts`, `dashboard/page.tsx`, `DashboardPerformanceOverview.tsx`, `ScorecardPerformanceGrid.tsx`

- [x] `OFFICIAL_PERFORMANCE_SIGNAL = 'moderated'` default for dept/corp grids
- [x] `performanceSignal` query param on `GET /api/scorecards/grid` (`self` | `moderated`)
- [x] Moderated roll-up uses `effectiveModeratedWeight` for `IndependentWeighted`
- [x] `officialScorecardSnapshot()` for executive dashboard aggregates
- [x] Dashboard KPI/at-risk/quarter trends use official moderated metrics
- [x] Test: moderated vs self roll-up on SharedOutcome line

**Deferred:** 40/40/20 contribution split (D4).

---

## Phase 6 — Matrix reviewer ✅

**Outcome:** Per-assignment reviewer override in UI.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**Files:** `individual-scorecard/page.tsx`, `apps/api/src/app.ts`, manager page badges (Phase 3)

- [x] `GET /api/users/:id/scorecard-weight-budget` — `targetUser.reportingManager`, assignment `reviewingManager` / `aggregationMode`
- [x] `PATCH /api/kpis/assignments/individuals/:id` — `reviewingManagerUserId` with validation; response includes `reviewingManager`
- [x] Individual scorecard: Matrix reviewer column (elevated roles), line-manager help text, error banner
- [x] Tests: `apps/api/tests/matrixReviewer.test.ts`

---

## Phase 7 — Migration B: optimistic locking ✅

**Outcome:** Concurrent month saves cannot silently overwrite each other.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**Schema:** `apps/api/prisma/migrations/20260623130000_cascade_migration_b/` — `IndividualScorecardSelfAssessment.version` (default 1)

**API:**
- `GET /api/scorecards/grid` — individual rows include `performance.version`
- `PATCH /api/scorecards/:id/months` — requires `version` in body or `If-Match: W/"{version}"`; **409** `VERSION_CONFLICT` when stale
- `recalculateScorecardRow` increments version; server-side recalcs without client version still bump version

**UI:** `staff/page.tsx` — sends version on save; on conflict reloads grid + error toast (`ApiRequestError`)

**Tests:** `apps/api/tests/optimisticLock.test.ts` (5 tests)

---

## Phase 8 — Migration C: standards SSOT schema ✅

**Outcome:** Data model for Technical Committees and the standards project register.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**Schema:** `apps/api/prisma/migrations/20260623140000_cascade_migration_c/`

| Model / enum | Purpose |
|--------------|---------|
| `TechnicalCommittee` | TC code, name, optional `tcManagerUserId` |
| `StandardsProjectProgress` | SSOT row per standard/NWIP on a department KPI line |
| `StandardsStageEvent` | Audit when a project advances stages |
| `StandardsStage` (0–7) | ARSO procedural pipeline |
| `StandardsKpiKind` | `SectorDeliverables` (i.) vs `PipelineStatus` (i(b)) |
| `CorporateKPI` | `isStandardsKpi`, `standardsKpiKind`, `technicalCommitteeId`, `parentCorporateKpiId`, `programmeScope` |

**API:**
- `GET/POST/PATCH /api/ref/technical-committees`
- Corporate KPI create/patch accepts standards fields; `isStandardsKpi` → `SharedOutcome`
- `apps/api/src/standardsKpi.ts` — validation + stage/kind helpers

**Tests:** `apps/api/tests/standardsSchema.test.ts` (7 tests)

**Deferred to Phase 9:** `StandardsEntryModal`, transactional PUT, scorecard month sync from register. ✅ Done — see Phase 9.

---

## Phase 9 — Standards entry modal + transactional PUT ✅

**Outcome:** TC managers update the standards register from `/staff`; months sync to all assignees in one transaction.

**Status:** Implemented on `feat/cascade-phase-1-migration-a` (uncommitted).

**API:**
- `GET /api/standards/tc-lines/:departmentKpiId/progress?fiscalYearId=`
- `PUT /api/standards/tc-lines/:departmentKpiId/progress` — upsert register, derive months, sync scorecards (process owner only)
- `apps/api/src/standardsSync.ts` — `deriveStandardsMonths`, `saveStandardsTcLineProgress`

**UI:**
- `StandardsEntryModal.tsx` — pipeline/deliverable project register
- `staff/page.tsx` — “Manage standards” / “View standards” on standards KPI rows; grid exposes `isStandardsKpi`, `isProcessOwner`, `technicalCommittee`

**Tests:** `apps/api/tests/standardsSync.test.ts` (4 tests)

**Deferred to Phase 10:** `StandardsProgressUpdated` notifications, `/standards/pipeline` dashboard.

---

## Phases 9–12 (summary)

| Phase | Deliverable |
|-------|-------------|
| 9 | `StandardsEntryModal` in `/staff` + transactional PUT |
| 10 | Standards pipeline dashboard + notifications ✅ |
| 11 | PDF exports (corp/dept/moderated/standards) ✅ |
| 12 | Indexes, reconciliation job, Migration D cleanup ✅ |

See `Cascade.md` §10–18 for standards, concurrency, and PDF detail.

---

## Open decisions

| # | Decision | Phase | Recommendation |
|---|----------|-------|----------------|
| 1 | Default migrated mode | 1 | `IndependentWeighted` ✅ |
| 2 | SharedOutcome without owner | 2 | Warn + block official roll-up ✅ |
| 3 | CEO/SystemAdmin scope | 3 | Org-wide toggle |
| 4 | 40/40/20 contribution | 5+ | Defer |
| 5 | Standards snapshot vs cumulative | 8 | Period-end snapshot ✅ (schema; sync in Phase 9) |
| 6 | i(b) targets | 8 | Tracking-only first ✅ |
| 7 | TC manager field | 8 | `TechnicalCommittee.tcManagerUserId` ✅ |
| 8 | Version conflict UX | 7 | Auto-reload ✅ |
| 9 | Denormalized months | 12 | Keep as cache |
| 10 | PDF margins | 11 | 8mm until print proof |

---

## Key file map

| Area | Path |
|------|------|
| Cascade spec | `Cascade.md` |
| Roll-up | `apps/api/src/sharedKpiPerformance.ts`, `scorecardGrid.ts` |
| Aggregation policy | `apps/api/src/kpiAggregationMode.ts` |
| Schema | `apps/api/prisma/schema.prisma` |
| Manager API | `apps/api/src/app.ts` → `/api/manager/performance-overview` |
| Grid API | `apps/api/src/app.ts` → `/api/scorecards/grid` |
| Plan UI | `PlanPerformanceTabs.tsx`, `CascadeHelpCallout.tsx` |

---

*Last updated: 2026-06-23 — Phases 0–12 complete. Added integrity hardening: row locks, CHECK constraints, moderation versioning.*
