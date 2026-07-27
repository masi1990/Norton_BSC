# Corporate KPI initiatives — sort, search, Card ↔ Lines view

**Date:** 2026-07-27  
**Status:** Approved for implementation planning  
**Surface:** [Corporate Card — Plan KPIs](https://reports.arso-oran.org/corporate-scorecard/kpis)  
**Constraint:** Live system — no data deletions, no database resets, no destructive migrations.

## Goal

Make corporate KPI initiatives easier to scan and edit by:

1. Applying consistent display ordering for initiatives.
2. Adding search over initiatives.
3. Adding a shared **Cards ↔ Lines** toggle on the main page and in create/edit forms.
4. Enabling Excel-like inline editing of simple fields in Lines view, with full ownership editing via the existing modal.

## Non-goals

- Changing KPI line ordering (remains by **SR**).
- New API schema or persistence of view-mode preference.
- Removing existing KPI Delete actions (out of scope unless requested later).
- Deleting initiatives or resetting live data.

## Ordering rules

| Context | Order |
| --- | --- |
| Main KPI lines table | Existing **SR** order (unchanged) |
| Initiatives on a normal KPI | **A→Z by initiative title** |
| Initiatives on a Standards development KPI (`isStandardsKpi`) | **Ascending technical committee code** from Setup ([Technical committees](https://reports.arso-oran.org/setup?section=technical-committees)) |

These rules apply everywhere initiatives are listed:

- Expanded initiatives under a KPI (page Cards view)
- Flat page Lines view
- Create KPI form initiative drafts
- Edit KPI modal initiative list

For standards rows, resolve TC code from the initiative’s linked technical committee (or Setup lookup by `technicalCommitteeId`). Fall back to title A→Z only when no TC code is available.

## View modes

Shared toggle labels: **Cards** | **Lines**. Same pattern on:

1. Main page initiatives presentation
2. Create KPI — Initiatives step
3. Edit KPI modal — Initiatives section

### Page — Cards (default)

Keep today’s layout:

- KPI lines grouped by perspective
- KPI lines ordered by SR
- Expand a row to show that KPI’s child initiatives (sorted per Ordering rules)

Add initiative **search** (input + Search button). Applied search filters which initiatives appear when expanded (non-matching initiatives hidden). Parent KPI rows remain visible unless productively filtered later; v1 only filters initiative rows.

### Page — Lines

Replace the perspective KPI blocks with one **full-width** Excel-style table of all real child initiatives for the selected fiscal year.

Suggested columns:

- TC code (shown when the parent is a standards KPI / initiative has a TC)
- Initiative title (inline editable)
- Target (inline editable)
- Parent KPI (specific objective / indicator)
- Department
- Responsible (read-only summary)
- Actions: Save (when dirty), Edit (opens existing KPI edit modal)

Sort the flat list using the same rules as above (standards by TC code, otherwise title A→Z). When mixing standards and non-standards rows in one table, sort within each group consistently: prefer title A→Z globally for non-standards rows and TC code for standards rows; a single comparator that uses TC code when present else title is acceptable.

Search filters this table (title, TC code, parent KPI text).

### Create / Edit — Cards

Current stacked initiative editors (edit modal cards / create draft presentation as cards where applicable). Sorted per Ordering rules. Search filters the visible list.

### Create / Edit — Lines

Compact editable table of the same initiative fields already supported in Cards. Sorted and searchable the same way. Create drafts remain local until KPI create; edit Lines rows use existing draft state and save with the modal Save / per-initiative save paths already in the client.

## Editing model (page Lines view)

- **Inline:** title and target output only; Save per row via existing initiative PATCH (or batch) endpoints.
- **Edit button:** opens the existing KPI edit modal for ownership, assignees, supervisor, TC linkage, and other fields.
- Failed save: show existing status/error toast; leave the draft editable; do not clear unrelated edits.

## Search behavior

- UI: text input + **Search** button (explicit apply, not only live-on-every-keystroke).
- Optional: pressing Enter in the input applies the same filter.
- Clear control resets the applied query.
- Match is case-insensitive substring against initiative title; also match TC code and parent KPI label where those columns exist.
- Search applies to page Cards (expanded lists), page Lines, and create/edit initiative lists.

## Architecture

**Primary file:** `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

**Shared helper (preferred small extract):** e.g. `apps/web/src/lib/initiativeDisplaySort.ts` (or colocated pure functions if extraction is lighter)

- `sortInitiativesForDisplay(initiatives, { isStandardsKpi, technicalCommittees })`
- Pure, unit-tested

**State (client session only):**

- `initiativesViewMode: "cards" | "lines"`
- Search draft string + applied search string
- Inline edit drafts / saving flags for page Lines rows

**Data flow:**

- Build flat lines rows from loaded corporate KPI rows + `realInitiativesFor(row)` (exclude standalone placeholder initiatives).
- No new backend endpoints required.
- Inline saves reuse existing `/api/kpis/corporate/:id/initiatives/:initiativeId` (or batch) paths already used by the edit modal.

## Error handling

- Network/API failures surface through the existing status banner/toast pattern on the page.
- Invalid target values follow existing measure/percentage caps already enforced in the client.
- Standards TC uniqueness rules remain unchanged.

## Testing

- Unit tests for sort helper:
  - Normal KPI: titles A→Z
  - Standards KPI: TC codes ascending
  - Missing TC code falls back safely
- Manual smoke on live Plan KPIs page after rebuild:
  - Cards expand order
  - Lines full-width table + search
  - Inline title/target save
  - Edit opens modal
  - Create/edit form toggle + sort + search

## Deploy checklist (after implementation)

1. Rebuild frontend and backend.
2. Kill stale Node/PM2 processes for this app.
3. Restart services safely (existing PM2 helpers preferred).
4. Confirm `/corporate-scorecard/kpis` loads and initiative views work.

## Success criteria

- KPI lines still ordered by SR.
- Expanded / listed initiatives ordered by title A→Z, or by TC code for standards KPIs.
- Cards ↔ Lines toggle works on page and create/edit.
- Lines view is full-width and supports inline title/target edit plus Edit → modal.
- Initiative search works in all three surfaces.
- No live data deleted or reset.
