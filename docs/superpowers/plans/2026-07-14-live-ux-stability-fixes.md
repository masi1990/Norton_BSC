# Live UX & calculation stability fixes — Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox syntax.

**Goal:** Ship approved live UX/calc fixes without deleting application data, then cleanly rebuild API and web.

**Architecture:** Targeted fixes on existing decision aggregation, percentage rollups, achievement display/calc, KPI sort, and grid refresh sequencing. Prefer small shared helpers over broad refactors.

**Tech Stack:** Express/Prisma API, Next.js web, existing vitest/unit tests, PM2 on Windows.

---

### Task 1: Decisions — home department + hide admin

**Files:**
- Modify: `apps/api/src/actPerformanceDecisions.ts`
- Modify: `apps/api/src/quadrantTotalsReport.ts` (or decisions-only enrichment)
- Test: `apps/api/tests/actPerformanceDecisions.test.ts` (extend unit coverage where pure)

- [ ] Enrich decision list employees with `user.department?.name`
- [ ] Filter out SystemAdmin and ADMIN_EMAIL from list payload
- [ ] Department filter should use home department when filtering decisions list
- [ ] Run API unit tests for touched modules

### Task 2: Percentage average consistency

**Files:**
- Modify: `apps/web/src/lib/proRataPerformanceDisplay.ts`
- Modify: `apps/web/src/lib/kri.ts`
- Modify: `apps/web/src/lib/scorecardPdfBuilder.ts`
- Modify: `apps/api/src/financialKpi.ts`, `financialCanonicalReport.ts` as needed
- Test: existing web/api unit tests for these modules

- [ ] Percentage period/cumulative fallbacks average quarter/month slices (never sum averages)
- [ ] Financial month combine respects measure
- [ ] Run related unit tests

### Task 3: Achievement cap + Actual label

**Files:**
- Modify: `apps/api/src/calculation.ts` live allowOverachievement defaults/call sites
- Modify: `apps/web/src/components/ScorecardAchievementPercent.tsx`
- Modify: callers passing uncapped values (moderation included)

- [ ] Cap % achievement at 100 for all measures on live calc paths
- [ ] UI: main capped; `Actual: X%` when uncapped > 100
- [ ] Tests for achieve() / component wording

### Task 4: Sort by srNo then no

**Files:**
- Add/modify shared sort helper (web and/or API scorecardGrid)
- Modify: individual scorecard page, staff do/check, corporate plan as in scope

- [ ] Shared natural `srNo` compare + `no` fallback
- [ ] Apply on individual workspace, card, plan/check/act listings

### Task 5: Stabilize quadrant totals

**Files:**
- Modify: `apps/web/src/app/(main)/staff/page.tsx`, `staff/check/page.tsx`, `ScorecardPerformanceGrid.tsx`

- [ ] Request generation / ignore stale responses
- [ ] Keep prior quadrant cards during silent refresh
- [ ] After child performance save, ensure parent rollup refresh before relying on aggregates

### Task 6: Verify, clean rebuild, clear stale processes

- [ ] Run API (and relevant web) unit tests
- [ ] Stop stale processes on app ports / PM2 app names
- [ ] Delete build artifacts (`dist`, `.next`, etc.) — **not** database
- [ ] Rebuild API + web; restart cleanly via existing PM2 safe scripts if that is how production is run
