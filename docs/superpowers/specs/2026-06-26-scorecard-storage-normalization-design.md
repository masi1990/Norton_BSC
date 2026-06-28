# Scorecard performance storage — normalization vs denormalization

**Date:** 2026-06-26  
**Status:** Approved direction (hybrid retained; optional future migration)

## Context

`IndividualScorecardSelfAssessment` stores:

- **Source inputs:** 12 self months + 12 moderated months, weight, target, status, `version`
- **Derived cache:** Q1–Q4 totals, achievement %, weighted scores, cumulative fields (self + moderated)

All grid, PDF, and roll-up views read these cached columns for speed.

## Recommendation: keep hybrid (current)

| Approach | Pros | Cons |
|----------|------|------|
| **Fully normalized** (months only) | Smaller rows, single formula path | Every grid row needs compute or materialized view; higher read latency |
| **Fully denormalized** (current) | Fast reads, simple SQL aggregates | Write path must always recalculate; drift risk if bypassed |
| **Hybrid + guards** (recommended now) | Fast UX + integrity via `sharedKpiPerformance` | Wider table schema |

## Integrity rules (must hold)

1. All month patches go through `patchSelfScorecardMonths` / `patchModeratedScorecardMonths` with `FOR UPDATE` + `version`.
2. `calculateScorecard()` in `calculation.ts` is the only formula implementation (v2.0.0).
3. Frontend period metrics use `periodMetricsFromPerformance()` — never ad-hoc quarter math in new UI.
4. API returns `version` on grid rows; UI sends it on PATCH.

## Optional future migration (not in scope now)

If read performance allows:

1. Add DB view `scorecard_performance_computed` joining months + KPI metadata.
2. Migrate grids to read from view; drop redundant columns in phases.
3. Keep moderated month columns; drop only derived quarter columns after validation period.

## Success criteria

- Half-year weighted = Q1 weighted + Q2 weighted (per line and roll-up).
- Year-end weighted = cumulative from formula, not sum of achievement percentages.
- Concurrent tab edits produce HTTP 409 with `VERSION_CONFLICT` and UI recovery.
