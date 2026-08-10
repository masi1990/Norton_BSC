# Corporate KPI equal-weight auto-distribution

**Date:** 2026-08-10  
**Status:** Approved for implementation planning  
**Surface:** [Corporate Card — Plan KPIs](https://reports.arso-oran.org/corporate-scorecard/kpis)  
**Related behavior:** [Corporate performance](https://reports.arso-oran.org/corporate-scorecard/performance) (display-time redistribute; this change **persists** even-split weights)  
**Constraint:** Live system — update weights only; no data deletions, no database resets, no destructive migrations.

## Goal

Make corporate KPI line weights fully automatic so each BSC quadrant stays within its target share and the four quadrants total **100%** (rounding tolerance ≤ **100.01**).

1. Hide Weight on the **Create KPI line** form.
2. Show Weight **read-only** on edit and in lines/table views.
3. Even-split each perspective’s target across all KPI lines in that perspective.
4. Auto-redistribute after create and delete.
5. One-time repair for the live fiscal year currently totaling ~127.7.

## Non-goals

- Changing perspective target shares (remain Financial 15 / Customer 15 / Internal process 60 / Learning & growth 10).
- Manual weight override on create or edit.
- Rewriting individual scorecard assignment weights.
- Reallocating unused target from empty perspectives into other quadrants.
- Deleting KPIs, initiatives, evidence, or performance data.
- Changing Performance page display logic (already redistributes for display).

## Weight rules

| Rule | Behavior |
| --- | --- |
| Targets | `CORPORATE_PERSPECTIVE_TARGET_WEIGHTS`: 15 / 15 / 60 / 10 |
| Equal split | For each perspective with ≥1 line: every line gets the same share of that perspective’s target (`target / lineCount`) |
| Empty perspective | Skipped; contributes 0; unused target is **not** moved to other quadrants |
| Rounding | Persist with existing 0.1% largest-remainder helper (`roundRedistributedWeightsForStorage`) so each populated perspective sums **exactly** to its target |
| Grand total | = 100 when all four perspectives have ≥1 line; allow ≤ 100.01 as floating-point / display tolerance only |
| Ownership | Server owns weights; client-supplied `weight` on create/patch is **ignored** (no error) so older clients do not break |

## UI

| Surface | Weight field |
| --- | --- |
| Create KPI line form | **Hidden** (not sent by client; server redistributes after create) |
| Edit KPI modal | **Visible, read-only** |
| KPI lines / table | **Visible, read-only** (column stays) |
| Workspace summary | Continues to show stored totals; after repair/redistribute they match targets |

Primary client file: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

## Architecture

### Shared API helper

Add something like `redistributeCorporateKpiWeightsEvenly(fiscalYearId)` (in or next to `apps/api/src/perspectiveWeightDistribution.ts` / a small dedicated module):

1. Load all `CorporateKPI` rows for the fiscal year.
2. Build even-split weights per perspective against `CORPORATE_PERSPECTIVE_TARGET_WEIGHTS` (treat all lines equal — do **not** preserve prior relative weights).
3. Apply `roundRedistributedWeightsForStorage` so each perspective hits its target at 0.1% precision.
4. `UPDATE` each corporate KPI’s `weight` only when the value changed.
5. For each updated corporate KPI, call existing `syncDepartmentCascadeWeightsFromCorporate(id)`.
6. Do **not** rewrite individual cascaded assignment weights.

Idempotent: re-running produces the same weights.

### Hook points

| Event | Behavior |
| --- | --- |
| `POST /api/kpis/corporate` | Create with a placeholder weight (e.g. existing `resolveCorporateKpiWeight` default), then run redistribute for that FY |
| `DELETE /api/kpis/corporate/:id` | After successful delete, redistribute remaining KPIs in that FY |
| One-time repair | Manager+ `POST` endpoint that runs the same helper for a given (or active) fiscal year; invoke once after deploy |

### PATCH

On `PATCH /api/kpis/corporate/:id`, **ignore** client `weight` (do not persist the submitted value) so manual override cannot return.

## Data flow

```text
Create/Delete/Repair
  → redistributeCorporateKpiWeightsEvenly(fiscalYearId)
  → UPDATE CorporateKPI.weight (even-split + round)
  → syncDepartmentCascadeWeightsFromCorporate (per changed KPI)
  → Individual assignments unchanged
```

## Error handling

- If redistribute fails after create, surface a clear API error; client uses existing status/toast pattern. Prefer keeping create + redistribute consistent (transactional where practical without risking broader data loss).
- Repair/redistribute never deletes rows.
- Validation: after redistribute, each populated perspective sum equals its target (within storage precision); grand total ≤ 100.01.

## Testing

**Unit**

- Even-split: 4 Financial lines → 3.75 each (sum 15).
- Large Internal set (e.g. 98 lines) sums exactly to 60 after rounding.
- Four populated perspectives sum to 100.
- Empty perspective skipped.
- Idempotent second run.

**Manual smoke (live, after rebuild)**

- Create KPI → perspective weights rebalance; summary ≤ 100.01.
- Delete KPI → remaining lines rebalance.
- Create form has no Weight field.
- Edit + lines show weight read-only.
- Department cascade weights match updated corporate weights for touched lines.
- No KPI/initiative rows removed.

## Deploy / repair checklist

1. Ship API + web changes.
2. Run one-time repair for the live fiscal year (same helper).
3. Confirm Plan KPIs workspace: Total weight ≈ 100; each quadrant weight = target when it has lines.
4. Spot-check department cascade weights for a few corporate lines.

## Success criteria

- Create form hides Weight.
- Edit and lines show Weight read-only.
- Each quadrant’s stored corporate weights sum to its target when it has lines.
- Grand total is 100 (≤ 100.01 allowed).
- Create and delete auto-redistribute; one-time repair fixes the current over-100 total.
- Department cascades sync from corporate; individual assignments untouched.
- No live data loss.
