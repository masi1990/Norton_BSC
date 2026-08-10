# Final-review fixes — corporate KPI equal-weight auto-distribution

Date: 2026-08-10

## Fixes applied

1. **PATCH `/api/kpis/corporate/:id` redistributes on perspective/FY move** — after the
   update, if `payload.perspective` differs from `before.perspective` or
   `payload.fiscalYearId` differs from `before.fiscalYearId`, calls
   `redistributeCorporateKpiWeightsEvenly` for `before.fiscalYearId` (old bucket) and,
   when the FY changed, also for the new `fiscalYearId`. Response payload is re-fetched
   after redistribution so the returned weight is current. Client-supplied `weight` is
   still always dropped.
2. **Repair endpoint requires active FY** — `POST /api/kpis/corporate/redistribute-weights`
   now validates a supplied `fiscalYearId` with `requireFiscalYearActiveForKpis` (checks
   FY active AND strategic period active), returning 400 for inactive/historical years.
   Omitting `fiscalYearId` still falls back to the active FY. Audit row `entityType`
   changed from `"CorporateKPI"` to `"FiscalYear"` since `entityId` is the FY id.
3. **Workspace summary float display** — `CorporateCardKpisClient.tsx` now renders
   `workspaceTotals.totalWeight.toFixed(1)` and `item.actual.toFixed(1)` per quadrant
   card (matches existing `toFixed(1)` convention used elsewhere in the app). Stored
   values/API payloads unchanged — display only.
4. **Create-form copy** — Step 3 description changed from "How the KPI is measured and
   weighted." to "How the KPI is measured." (weight is now server-owned, not user-set).

## Not changed (per instructions)
- No transaction/batching overhaul of `redistributeCorporateKpiWeightsEvenly` — left as
  a follow-up.

## Verification
- `npm run -w apps/api test -- tests/perspectiveWeightDistribution.test.ts` → 13/13 passed.
- `npm run -w apps/api test` (full unit suite) → 24 files, 120/120 passed.
- `npx tsc -p apps/api --noEmit` → no errors.

## Files changed
- `apps/api/src/app.ts`
- `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`
