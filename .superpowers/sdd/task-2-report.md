# Task 2 Report: Wire sort into existing initiative listings (Cards path)

## Status

DONE_WITH_CONCERNS

## Implementation

- Added the Task 1 initiative-display helper imports to `CorporateCardKpisClient.tsx`.
- Display-sorted expanded initiative rows using `sortInitiativesForDisplay`, with the KPI standards flag and loaded `technicalCommittees`.
- Added a memoized, display-only sorted view of create-form initiative drafts.
- Changed create-draft removal to filter by draft `id`, while retaining the existing target roll-up behavior (including clearing the target when the final draft is removed).
- Display-sorted edit-modal initiative cards without changing `editInitiatives` state.
- Did not change `filteredRows` or `compareSrNoThenNo` ordering.
- Did not add Cards/Lines UI, search UI, database writes, resets, or migrations.

## Verification

- `npm run -w apps/web lint` completed with exit code 0.
- ESLint reported 18 warnings and 0 errors. The target component warnings include the two imports required by this task brief (`initiativeMatchesSearch` and `resolveInitiativeTcCode`) which are reserved for later search/display wiring, plus a pre-existing unused `clampPercentageMeasureValue` import.
- `git diff --check -- "apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx"` completed successfully before committing.
- Cursor diagnostics reported no errors in `CorporateCardKpisClient.tsx`.

## Commit

- `626c598 Sort corporate initiatives by title or TC code in listings.`

## Concerns

- The required target file already had extensive uncommitted edits before this task. Per the task brief's file-level `git add` instruction, the resulting commit includes the complete staged target-file diff (203 additions, 71 deletions), not only the Task 2 sorting hunks.
- No automated component test was added because the task brief prescribed the web lint smoke check only; the pure sorting helper tests belong to Task 1.

## Review Fixes

- Normal KPI initiative lists now sort by title A→Z even when an initiative has a technical committee code. TC-code-first sorting is available only through the explicit `mode: "flat"` option for the future mixed Lines table.
- The Task 1 mixed-list regression test now uses the explicit flat option, and the normal KPI test covers initiatives that have conflicting TC codes.
- Restored `filteredRows` to its pre-Task-2 fiscal-year-filter-only behavior. Commit `626c598` introduced `compareSrNoThenNo`, so it was not pre-existing local churn.
- Removed unused `initiativeMatchesSearch`, `resolveInitiativeTcCode`, and now-unused `compareSrNoThenNo` imports from `CorporateCardKpisClient.tsx`.

## Review Fix Verification

- `npm run -w apps/api test -- tests/initiativeDisplaySort.test.ts` completed with exit code 0: 1 test file passed, 7 tests passed.
- Cursor diagnostics reported no linter errors for the three modified code/test files.
