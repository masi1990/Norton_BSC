# Corporate Initiatives Card/Lines View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Corporate Card Plan KPIs, sort initiatives (title A→Z or TC code for standards), add initiative search, and add a shared Cards ↔ Lines toggle with full-width Excel-style inline editing — without deleting live data.

**Architecture:** Extract pure display helpers (`sortInitiativesForDisplay`, `initiativeMatchesSearch`) under `apps/web/src/lib`, unit-test them via the API vitest harness (`@/` alias), then wire view-mode/search state and UI into `CorporateCardKpisClient.tsx` only. No API/schema changes; inline saves reuse existing initiative PATCH.

**Tech Stack:** Next.js (`apps/web`), existing Express API endpoints, Vitest unit tests, PM2 safe restart on Windows.

## Global Constraints

- Live system — no data deletions, no database resets, no destructive migrations.
- Do not change KPI line ordering (remains by **SR** via `compareSrNoThenNo`).
- Do not remove existing KPI Delete actions.
- No new backend endpoints or schema.
- View mode preference is session-only (in-memory React state).
- Spec: `docs/superpowers/specs/2026-07-27-corporate-initiatives-card-lines-view-design.md`

## File structure

| File | Responsibility |
| --- | --- |
| `apps/web/src/lib/initiativeDisplaySort.ts` | Pure sort + search match helpers |
| `apps/api/tests/initiativeDisplaySort.test.ts` | Unit tests (picked up by `npm test`) |
| `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx` | UI: toggle, search, Cards/Lines surfaces, inline save |

---

### Task 1: Pure sort + search helpers (TDD)

**Files:**
- Create: `apps/web/src/lib/initiativeDisplaySort.ts`
- Create: `apps/api/tests/initiativeDisplaySort.test.ts`

**Interfaces:**
- Produces:
  - `type InitiativeDisplaySortItem = { title: string; technicalCommitteeId?: string | null; technicalCommittee?: { code?: string | null } | null }`
  - `type TechnicalCommitteeCodeRef = { id: string; code: string }`
  - `sortInitiativesForDisplay<T extends InitiativeDisplaySortItem>(initiatives: T[], options: { isStandardsKpi?: boolean; technicalCommittees?: TechnicalCommitteeCodeRef[] }): T[]`
  - `resolveInitiativeTcCode(item: InitiativeDisplaySortItem, technicalCommittees?: TechnicalCommitteeCodeRef[]): string`
  - `initiativeMatchesSearch(haystacks: Array<string | null | undefined>, query: string): boolean`

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/initiativeDisplaySort.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  initiativeMatchesSearch,
  resolveInitiativeTcCode,
  sortInitiativesForDisplay
} from "@/lib/initiativeDisplaySort";

describe("sortInitiativesForDisplay", () => {
  it("sorts normal KPI initiatives A→Z by title", () => {
    const sorted = sortInitiativesForDisplay(
      [{ title: "Zebra" }, { title: "alpha" }, { title: "Beta" }],
      { isStandardsKpi: false }
    );
    expect(sorted.map((row) => row.title)).toEqual(["alpha", "Beta", "Zebra"]);
  });

  it("sorts standards KPI initiatives by technical committee code", () => {
    const committees = [
      { id: "tc-b", code: "TC/02" },
      { id: "tc-a", code: "TC/01" },
      { id: "tc-c", code: "TC/10" }
    ];
    const sorted = sortInitiativesForDisplay(
      [
        { title: "Second", technicalCommitteeId: "tc-b" },
        { title: "Tenth", technicalCommitteeId: "tc-c" },
        { title: "First", technicalCommitteeId: "tc-a" }
      ],
      { isStandardsKpi: true, technicalCommittees: committees }
    );
    expect(sorted.map((row) => row.title)).toEqual(["First", "Second", "Tenth"]);
  });

  it("uses nested technicalCommittee.code when present", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "B", technicalCommittee: { code: "TC/09" } },
        { title: "A", technicalCommittee: { code: "TC/02" } }
      ],
      { isStandardsKpi: true, technicalCommittees: [] }
    );
    expect(sorted.map((row) => row.title)).toEqual(["A", "B"]);
  });

  it("falls back to title when standards initiative has no TC code", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "No TC Z" },
        { title: "No TC A", technicalCommitteeId: "missing" }
      ],
      {
        isStandardsKpi: true,
        technicalCommittees: [{ id: "other", code: "TC/01" }]
      }
    );
    expect(sorted.map((row) => row.title)).toEqual(["No TC A", "No TC Z"]);
  });

  it("for flat mixed lists, prefers TC code when present else title", () => {
    const sorted = sortInitiativesForDisplay(
      [
        { title: "Zebra" },
        { title: "TC line", technicalCommittee: { code: "TC/01" } },
        { title: "alpha" }
      ],
      { isStandardsKpi: false, technicalCommittees: [] }
    );
    // Comparator: if either side has a TC code, compare by code (empty codes sort after coded rows),
    // else by title. Spec allows "TC code when present else title".
    expect(sorted.map((row) => row.title)).toEqual(["TC line", "alpha", "Zebra"]);
  });
});

describe("resolveInitiativeTcCode", () => {
  it("prefers nested code then setup lookup", () => {
    expect(
      resolveInitiativeTcCode(
        { title: "X", technicalCommittee: { code: "TC/05" }, technicalCommitteeId: "tc-1" },
        [{ id: "tc-1", code: "TC/99" }]
      )
    ).toBe("TC/05");
    expect(
      resolveInitiativeTcCode({ title: "X", technicalCommitteeId: "tc-1" }, [
        { id: "tc-1", code: "TC/99" }
      ])
    ).toBe("TC/99");
  });
});

describe("initiativeMatchesSearch", () => {
  it("matches case-insensitive substring across haystacks", () => {
    expect(initiativeMatchesSearch(["Salaries", "TC/01", "Budget KPI"], "sal")).toBe(true);
    expect(initiativeMatchesSearch(["Salaries", "TC/01"], "tc/01")).toBe(true);
    expect(initiativeMatchesSearch(["Salaries"], "other")).toBe(false);
    expect(initiativeMatchesSearch(["Salaries"], "   ")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm run -w apps/api test -- tests/initiativeDisplaySort.test.ts
```

Expected: FAIL (module not found / cannot resolve `@/lib/initiativeDisplaySort`).

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/lib/initiativeDisplaySort.ts`:

```ts
export type InitiativeDisplaySortItem = {
  title: string;
  technicalCommitteeId?: string | null;
  technicalCommittee?: { code?: string | null } | null;
};

export type TechnicalCommitteeCodeRef = {
  id: string;
  code: string;
};

export function resolveInitiativeTcCode(
  item: InitiativeDisplaySortItem,
  technicalCommittees: TechnicalCommitteeCodeRef[] = []
): string {
  const nested = item.technicalCommittee?.code?.trim();
  if (nested) return nested;
  const id = item.technicalCommitteeId?.trim();
  if (!id) return "";
  return technicalCommittees.find((tc) => tc.id === id)?.code?.trim() ?? "";
}

function compareLocale(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/**
 * Display order for initiatives.
 * - Standards KPI lists: by TC code ascending, then title.
 * - Normal KPI lists: by title A→Z.
 * - Flat mixed lists (isStandardsKpi false): rows with a TC code sort by code first,
 *   then title-only rows by title (spec: TC code when present else title).
 */
export function sortInitiativesForDisplay<T extends InitiativeDisplaySortItem>(
  initiatives: T[],
  options: {
    isStandardsKpi?: boolean;
    technicalCommittees?: TechnicalCommitteeCodeRef[];
  } = {}
): T[] {
  const committees = options.technicalCommittees ?? [];
  const isStandards = Boolean(options.isStandardsKpi);

  return [...initiatives].sort((left, right) => {
    const leftCode = resolveInitiativeTcCode(left, committees);
    const rightCode = resolveInitiativeTcCode(right, committees);

    if (isStandards) {
      if (leftCode || rightCode) {
        const byCode = compareLocale(leftCode, rightCode);
        if (byCode !== 0) return byCode;
      }
      return compareLocale(left.title.trim(), right.title.trim());
    }

    // Flat / normal: prefer code when either side has one
    if (leftCode || rightCode) {
      if (leftCode && rightCode) {
        const byCode = compareLocale(leftCode, rightCode);
        if (byCode !== 0) return byCode;
        return compareLocale(left.title.trim(), right.title.trim());
      }
      if (leftCode) return -1;
      return 1;
    }

    return compareLocale(left.title.trim(), right.title.trim());
  });
}

export function initiativeMatchesSearch(
  haystacks: Array<string | null | undefined>,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return haystacks.some((value) => (value ?? "").toLowerCase().includes(needle));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```powershell
npm run -w apps/api test -- tests/initiativeDisplaySort.test.ts
```

Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/lib/initiativeDisplaySort.ts apps/api/tests/initiativeDisplaySort.test.ts
git commit -m "Add initiative display sort and search helpers."
```

---

### Task 2: Wire sort into existing initiative listings (Cards path)

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

**Interfaces:**
- Consumes: `sortInitiativesForDisplay`, `resolveInitiativeTcCode` from `@/lib/initiativeDisplaySort`

- [ ] **Step 1: Import helpers**

Near other `@/lib` imports, add:

```ts
import {
  initiativeMatchesSearch,
  resolveInitiativeTcCode,
  sortInitiativesForDisplay
} from "@/lib/initiativeDisplaySort";
```

- [ ] **Step 2: Sort expanded initiatives on the main page Cards table**

In the expanded initiatives map (~line where `realInitiatives.map` runs under an expanded KPI row), replace:

```ts
{realInitiatives.map((initiative) => (
```

with:

```ts
{sortInitiativesForDisplay(realInitiatives, {
  isStandardsKpi: row.isStandardsKpi,
  technicalCommittees
}).map((initiative) => (
```

Do **not** change `filteredRows` / SR ordering.

- [ ] **Step 3: Sort create drafts for display only**

After `const createInitiativesToSave = initiativeDrafts;`, add:

```ts
const sortedCreateInitiatives = useMemo(
  () =>
    sortInitiativesForDisplay(createInitiativesToSave, {
      isStandardsKpi: form.isStandardsKpi,
      technicalCommittees
    }),
  [createInitiativesToSave, form.isStandardsKpi, technicalCommittees]
);
```

In the create initiatives table body, map `sortedCreateInitiatives` instead of `createInitiativesToSave`.

Change `removeInitiativeDraft` usage: remove by **id**, not array index.

Replace:

```ts
onClick={() => removeInitiativeDraft(idx)}
```

with:

```ts
onClick={() => removeInitiativeDraftById(item.id)}
```

And update the remover:

```ts
const removeInitiativeDraftById = (id: string) => {
  setInitiativeDrafts((prev) => {
    const next = prev.filter((row) => row.id !== id);
    const rolledUp = rollupInitiativeTargets(
      form.measure,
      next.map((row) => row.targetOutput)
    );
    setForm((f) => ({ ...f, targetOutput: String(rolledUp) }));
    return next;
  });
};
```

Keep or delete the old index-based `removeInitiativeDraft` only if unused.

- [ ] **Step 4: Sort edit modal initiatives for display**

Where `editInitiatives.map` renders cards, use:

```ts
{sortInitiativesForDisplay(editInitiatives, {
  isStandardsKpi: editForm.isStandardsKpi,
  technicalCommittees
}).map((item) => (
```

Do not reorder `editInitiatives` state on every keystroke; display-sort only.

- [ ] **Step 5: Smoke-check TypeScript on the file**

Run:

```powershell
npm run -w apps/web lint
```

Expected: no new errors in `CorporateCardKpisClient.tsx` from these edits.

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx
git commit -m "Sort corporate initiatives by title or TC code in listings."
```

---

### Task 3: Shared Cards/Lines toggle + page search chrome

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

**Interfaces:**
- Produces component-local state:
  - `pageInitiativesViewMode: "cards" | "lines"` (default `"cards"`)
  - `pageInitiativeSearchDraft: string`
  - `pageInitiativeSearchApplied: string`
  - Same pattern later for create/edit (Task 5–6), or shared helpers for the chrome UI

- [ ] **Step 1: Add lucide icons**

Extend lucide import:

```ts
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Search,
  X
} from "lucide-react";
```

- [ ] **Step 2: Add page view/search state**

Near other `useState` hooks:

```ts
const [pageInitiativesViewMode, setPageInitiativesViewMode] = useState<"cards" | "lines">("cards");
const [pageInitiativeSearchDraft, setPageInitiativeSearchDraft] = useState("");
const [pageInitiativeSearchApplied, setPageInitiativeSearchApplied] = useState("");
```

- [ ] **Step 3: Add a small inline toolbar helper component in the same file**

Place above the main export (or inside the file before the component):

```tsx
function InitiativesViewToolbar(props: {
  viewMode: "cards" | "lines";
  onViewModeChange: (mode: "cards" | "lines") => void;
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  onSearch: () => void;
  onClearSearch: () => void;
  appliedSearch: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between ${props.className ?? ""}`}>
      <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-sm">
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 ${
            props.viewMode === "cards" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"
          }`}
          onClick={() => props.onViewModeChange("cards")}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Cards
        </button>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 ${
            props.viewMode === "lines" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"
          }`}
          onClick={() => props.onViewModeChange("lines")}
        >
          <List className="h-3.5 w-3.5" />
          Lines
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2 sm:justify-end">
        <label className="min-w-[12rem] flex-1 text-sm sm:max-w-xs">
          <span className="mb-1 block font-medium text-slate-700">Search initiatives</span>
          <input
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
            value={props.searchDraft}
            onChange={(e) => props.onSearchDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                props.onSearch();
              }
            }}
            placeholder="Title, TC code, parent KPI…"
          />
        </label>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          onClick={props.onSearch}
        >
          <Search className="h-3.5 w-3.5" />
          Search
        </button>
        {props.appliedSearch.trim() ? (
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            onClick={props.onClearSearch}
          >
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Put the toolbar above the KPI lines section**

In the section headed `KPI lines by perspective` (`~line 2428`), update the header to include the toolbar and adjust description based on mode:

```tsx
<section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
  <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
    <h2 className="text-lg font-semibold text-slate-900">
      {pageInitiativesViewMode === "lines" ? "Initiatives — Lines view" : "KPI lines by perspective"}
    </h2>
    <p className="mt-0.5 text-sm text-slate-600">
      {pageInitiativesViewMode === "lines"
        ? "Full-width Excel-style list of initiatives for the selected fiscal year. Edit title and target inline, or open Edit for ownership."
        : "Existing lines grouped by BSC quadrant. Expand initiatives inline or use Edit for changes."}
    </p>
    <InitiativesViewToolbar
      className="mt-4"
      viewMode={pageInitiativesViewMode}
      onViewModeChange={setPageInitiativesViewMode}
      searchDraft={pageInitiativeSearchDraft}
      onSearchDraftChange={setPageInitiativeSearchDraft}
      appliedSearch={pageInitiativeSearchApplied}
      onSearch={() => setPageInitiativeSearchApplied(pageInitiativeSearchDraft)}
      onClearSearch={() => {
        setPageInitiativeSearchDraft("");
        setPageInitiativeSearchApplied("");
      }}
    />
  </div>
  {/* body: Task 4 branches cards vs lines */}
</section>
```

- [ ] **Step 5: Filter expanded Card initiatives by applied search**

When mapping expanded initiatives, filter after sort:

```ts
const displayedInitiatives = sortInitiativesForDisplay(realInitiatives, {
  isStandardsKpi: row.isStandardsKpi,
  technicalCommittees
}).filter((initiative) =>
  initiativeMatchesSearch(
    [
      initiative.title,
      resolveInitiativeTcCode(initiative, technicalCommittees),
      row.specificObjective,
      row.strategicObjective
    ],
    pageInitiativeSearchApplied
  )
);
```

Render `displayedInitiatives`. If search is applied and `displayedInitiatives.length === 0` but `realInitiatives.length > 0`, show a short empty note: `No initiatives match this search.`

Parent KPI rows stay visible (spec v1).

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx
git commit -m "Add Cards/Lines toolbar and initiative search on Plan KPIs."
```

---

### Task 4: Page Lines view — full-width editable table

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

**Interfaces:**
- Consumes: existing `openEditModal(row)`, `apiJson` PATCH path used by `patchInitiativeEdit` / `saveExistingInitiative`
- Produces: flat rows memo + inline draft state

- [ ] **Step 1: Add flat rows memo + inline draft state**

```ts
type FlatInitiativeLine = {
  key: string;
  corporateKpiId: string;
  initiativeId: string;
  title: string;
  targetOutput: number;
  parentLabel: string;
  departmentName: string;
  isStandardsKpi: boolean;
  measure: CorporateKpiRow["measure"];
  tcCode: string;
  initiative: Initiative;
  parentRow: CorporateKpiRow;
};

const [linesInlineDrafts, setLinesInlineDrafts] = useState<
  Record<string, { title: string; targetOutput: string }>
>({});
const [savingLinesKey, setSavingLinesKey] = useState<string | null>(null);

const flatInitiativeLines = useMemo(() => {
  const lines: FlatInitiativeLine[] = [];
  for (const row of filteredRows) {
    for (const initiative of realInitiativesFor(row)) {
      lines.push({
        key: `${row.id}:${initiative.id}`,
        corporateKpiId: row.id,
        initiativeId: initiative.id,
        title: initiative.title,
        targetOutput: Number(initiative.targetOutput ?? 0),
        parentLabel: row.specificObjective || row.strategicObjective,
        departmentName:
          initiative.department?.name ??
          row.owningDepartment?.name ??
          row.applicableDepartments?.[0]?.department.name ??
          "—",
        isStandardsKpi: Boolean(row.isStandardsKpi),
        measure: row.measure,
        tcCode: resolveInitiativeTcCode(initiative, technicalCommittees),
        initiative,
        parentRow: row
      });
    }
  }
  const sorted = sortInitiativesForDisplay(
    lines.map((line) => ({
      ...line,
      technicalCommittee: line.tcCode ? { code: line.tcCode } : null,
      technicalCommitteeId: line.initiative.technicalCommitteeId ?? null
    })),
    { isStandardsKpi: false, technicalCommittees }
  );
  return sorted.filter((line) =>
    initiativeMatchesSearch(
      [line.title, line.tcCode, line.parentLabel],
      pageInitiativeSearchApplied
    )
  );
}, [filteredRows, technicalCommittees, pageInitiativeSearchApplied]);
```

Note: after `sortInitiativesForDisplay`, the objects still carry `FlatInitiativeLine` fields because of the spread.

- [ ] **Step 2: Inline save handler**

```ts
const saveFlatInitiativeLine = async (line: FlatInitiativeLine) => {
  const draft = linesInlineDrafts[line.key] ?? {
    title: line.title,
    targetOutput: String(line.targetOutput)
  };
  const title = draft.title.trim();
  if (!title) {
    setStatus({ kind: "error", message: "Initiative title is required." });
    return;
  }
  setSavingLinesKey(line.key);
  setStatus({ kind: "loading", message: "Saving initiative…" });
  try {
    const team = teamFromRow(line.initiative);
    await apiJson(`/api/kpis/corporate/${line.corporateKpiId}/initiatives/${line.initiativeId}`, {
      method: "PATCH",
      body: JSON.stringify({
        title,
        targetOutput: capTargetOutputForMeasure(line.measure, Number(draft.targetOutput || 0)),
        departmentId: line.initiative.departmentId ?? line.parentRow.departmentId ?? null,
        technicalCommitteeId:
          line.initiative.technicalCommitteeId ?? line.initiative.technicalCommittee?.id ?? null,
        details: line.initiative.details ?? null,
        ...teamPayload(team)
      })
    });
    await refreshRows(); // use the existing reload helper already in this file (same as after edit saves)
    setLinesInlineDrafts((prev) => {
      const next = { ...prev };
      delete next[line.key];
      return next;
    });
    setStatus({ kind: "success", message: "Initiative updated." });
  } catch (err) {
    setStatus({
      kind: "error",
      message: err instanceof Error ? err.message : "Failed to save initiative."
    });
  } finally {
    setSavingLinesKey(null);
  }
};
```

If the file’s refresh helper has a different name (e.g. `loadRows` / `reloadCorporateKpis`), call that exact function — do not invent a new fetch path.

- [ ] **Step 3: Branch section body on view mode**

Wrap the existing perspective `space-y-4 p-5` block so it only renders when `pageInitiativesViewMode === "cards"`.

When `pageInitiativesViewMode === "lines"`, render full-width table:

```tsx
{pageInitiativesViewMode === "lines" ? (
  <div className="w-full p-0">
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px] table-fixed text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2.5 font-semibold">TC</th>
            <th className="px-3 py-2.5 font-semibold">Initiative</th>
            <th className="px-3 py-2.5 font-semibold">Target</th>
            <th className="px-3 py-2.5 font-semibold">Parent KPI</th>
            <th className="px-3 py-2.5 font-semibold">Department</th>
            <th className="px-3 py-2.5 font-semibold">Responsible</th>
            {canManageKpis ? <th className="px-3 py-2.5 font-semibold">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {flatInitiativeLines.length === 0 ? (
            <tr>
              <td className="px-3 py-6 text-slate-500" colSpan={canManageKpis ? 7 : 6}>
                No initiatives match the current fiscal year / search.
              </td>
            </tr>
          ) : (
            flatInitiativeLines.map((line) => {
              const draft = linesInlineDrafts[line.key] ?? {
                title: line.title,
                targetOutput: String(line.targetOutput)
              };
              const dirty =
                draft.title !== line.title || draft.targetOutput !== String(line.targetOutput);
              return (
                <tr key={line.key} className="border-b border-slate-100 align-top hover:bg-slate-50/60">
                  <td className="px-3 py-2 tabular-nums text-slate-700">{line.tcCode || "—"}</td>
                  <td className="px-3 py-2">
                    {canManageKpis ? (
                      <input
                        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                        value={draft.title}
                        disabled={line.isStandardsKpi}
                        onChange={(e) =>
                          setLinesInlineDrafts((prev) => ({
                            ...prev,
                            [line.key]: { ...draft, title: e.target.value }
                          }))
                        }
                      />
                    ) : (
                      <span className="font-medium text-slate-900">{line.title}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {canManageKpis ? (
                      <input
                        type="number"
                        min={0}
                        step="any"
                        className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-sm tabular-nums"
                        value={draft.targetOutput}
                        onChange={(e) =>
                          setLinesInlineDrafts((prev) => ({
                            ...prev,
                            [line.key]: { ...draft, targetOutput: e.target.value }
                          }))
                        }
                      />
                    ) : (
                      <span className="tabular-nums text-slate-800">{line.targetOutput}</span>
                    )}
                  </td>
                  <td className="break-words px-3 py-2 text-slate-700">{line.parentLabel}</td>
                  <td className="break-words px-3 py-2 text-slate-700">{line.departmentName}</td>
                  <td className="break-words px-3 py-2 text-slate-700">
                    <ResponsibilitySummary
                      responsibility={resolveResponsibility(line.initiative, users)}
                    />
                  </td>
                  {canManageKpis ? (
                    <td className="px-3 py-2">
                      <div className="inline-flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          disabled={!dirty || savingLinesKey === line.key}
                          onClick={() => void saveFlatInitiativeLine(line)}
                        >
                          {savingLinesKey === line.key ? "Saving…" : "Save"}
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                          onClick={() => openEditModal(line.parentRow)}
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  </div>
) : (
  /* existing perspective cards body unchanged */
)}
```

- [ ] **Step 4: Manual sanity**

Confirm Cards mode still shows perspective tables; Lines mode shows one full-width table; Save + Edit work for a manager session.

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx
git commit -m "Add full-width Lines view with inline initiative editing."
```

---

### Task 5: Create form — Cards ↔ Lines + search

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

- [ ] **Step 1: Add create-local view/search state**

```ts
const [createInitiativesViewMode, setCreateInitiativesViewMode] = useState<"cards" | "lines">("lines");
const [createInitiativeSearchDraft, setCreateInitiativeSearchDraft] = useState("");
const [createInitiativeSearchApplied, setCreateInitiativeSearchApplied] = useState("");
```

Default **lines** because create already used a table; Cards becomes the alternate stacked layout.

- [ ] **Step 2: Filter sorted create drafts**

```ts
const visibleCreateInitiatives = useMemo(
  () =>
    sortedCreateInitiatives.filter((item) =>
      initiativeMatchesSearch(
        [
          item.title,
          resolveInitiativeTcCode(item, technicalCommittees),
          technicalCommittees.find((tc) => tc.id === item.technicalCommitteeId)?.code
        ],
        createInitiativeSearchApplied
      )
    ),
  [sortedCreateInitiatives, technicalCommittees, createInitiativeSearchApplied]
);
```

- [ ] **Step 3: Insert toolbar in FormSection step 6 (Initiatives)**

Inside the Initiatives `FormSection`, above the add controls / list:

```tsx
<InitiativesViewToolbar
  viewMode={createInitiativesViewMode}
  onViewModeChange={setCreateInitiativesViewMode}
  searchDraft={createInitiativeSearchDraft}
  onSearchDraftChange={setCreateInitiativeSearchDraft}
  appliedSearch={createInitiativeSearchApplied}
  onSearch={() => setCreateInitiativeSearchApplied(createInitiativeSearchDraft)}
  onClearSearch={() => {
    setCreateInitiativeSearchDraft("");
    setCreateInitiativeSearchApplied("");
  }}
/>
```

- [ ] **Step 4: Render Cards vs Lines for drafts**

- **Lines:** keep the existing create initiatives `<table>`, but map `visibleCreateInitiatives`.
- **Cards:** render stacked cards:

```tsx
<ul className="space-y-2">
  {visibleCreateInitiatives.map((item) => (
    <li key={item.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
      <p className="font-medium text-slate-900">{item.title}</p>
      <p className="mt-1 text-xs text-slate-600">Target: {item.targetOutput || "0"}</p>
      <div className="mt-2">
        <ResponsibilitySummary responsibility={resolveResponsibilityFromTeam(item, users)} />
      </div>
      <button
        type="button"
        className="mt-2 text-xs font-medium text-rose-700 hover:text-rose-900"
        onClick={() => removeInitiativeDraftById(item.id)}
      >
        Remove
      </button>
    </li>
  ))}
</ul>
```

(Create cards are summary/remove only — editing a draft before create remains “remove + re-add” unless fields are already editable elsewhere; do not invent a second draft editor.)

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx
git commit -m "Add Cards/Lines toggle and search to create-KPI initiatives."
```

---

### Task 6: Edit modal — Cards ↔ Lines + search

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

- [ ] **Step 1: Add edit-local view/search state**

```ts
const [editInitiativesViewMode, setEditInitiativesViewMode] = useState<"cards" | "lines">("cards");
const [editInitiativeSearchDraft, setEditInitiativeSearchDraft] = useState("");
const [editInitiativeSearchApplied, setEditInitiativeSearchApplied] = useState("");
```

Reset search when opening the modal inside `openEditModal`:

```ts
setEditInitiativeSearchDraft("");
setEditInitiativeSearchApplied("");
setEditInitiativesViewMode("cards");
```

- [ ] **Step 2: Visible sorted edit list**

```ts
const visibleEditInitiatives = useMemo(
  () =>
    sortInitiativesForDisplay(editInitiatives, {
      isStandardsKpi: editForm.isStandardsKpi,
      technicalCommittees
    }).filter((item) => {
      const draftTitle = initiativeEdits[item.id]?.title ?? item.title;
      return initiativeMatchesSearch(
        [
          draftTitle,
          resolveInitiativeTcCode(
            {
              title: draftTitle,
              technicalCommitteeId:
                initiativeEdits[item.id]?.technicalCommitteeId ??
                item.technicalCommitteeId ??
                item.technicalCommittee?.id,
              technicalCommittee: item.technicalCommittee
            },
            technicalCommittees
          )
        ],
        editInitiativeSearchApplied
      );
    }),
  [
    editInitiatives,
    editForm.isStandardsKpi,
    technicalCommittees,
    initiativeEdits,
    editInitiativeSearchApplied
  ]
);
```

- [ ] **Step 3: Toolbar in edit Initiatives fieldset**

Above the list:

```tsx
<InitiativesViewToolbar
  className="mb-3"
  viewMode={editInitiativesViewMode}
  onViewModeChange={setEditInitiativesViewMode}
  searchDraft={editInitiativeSearchDraft}
  onSearchDraftChange={setEditInitiativeSearchDraft}
  appliedSearch={editInitiativeSearchApplied}
  onSearch={() => setEditInitiativeSearchApplied(editInitiativeSearchDraft)}
  onClearSearch={() => {
    setEditInitiativeSearchDraft("");
    setEditInitiativeSearchApplied("");
  }}
/>
```

- [ ] **Step 4: Cards mode uses existing stacked editors on `visibleEditInitiatives`**

Replace `editInitiatives.map` with `visibleEditInitiatives.map` for the card list.

- [ ] **Step 5: Lines mode — compact editable table**

When `editInitiativesViewMode === "lines"`, render a table whose cells bind to `initiativeEdits[item.id]` the same way the cards do (title, target, TC select for standards). Keep per-row **Save initiative** calling `saveExistingInitiative(item.id)`. Include team editors in an expanded row or keep a note: “Use Cards view or Save on the KPI to manage ownership” **only if** team fields cannot fit — prefer including a compact `KpiTeamFieldsEditor` under each lines row (same as cards) so ownership remains editable in Lines mode.

Minimal acceptable Lines row fields: TC (if standards), Title, Target, Save, plus the existing `KpiTeamFieldsEditor` block beneath the row (full ownership still available without leaving Lines).

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx
git commit -m "Add Cards/Lines toggle and search to edit-KPI initiatives."
```

---

### Task 7: Verify, rebuild, kill stale processes, restart

**Files:** none (ops only). Do **not** run db reset commands.

- [ ] **Step 1: Run unit tests**

```powershell
npm run -w apps/api test -- tests/initiativeDisplaySort.test.ts
```

Expected: PASS.

- [ ] **Step 2: Build API + web**

```powershell
npm run build
npm run build:web
```

Expected: both succeed.

- [ ] **Step 3: Kill stale processes and restart safely**

Prefer the existing safe script (stops apps, frees orphan port listeners, resurrects):

```powershell
npm run pm2:restart:safe
```

If that script is unavailable, fall back to:

```powershell
npm run pm2:stop
# free listeners on known app ports if needed via scripts/pm2-port-utils.ps1 helpers
npm run build
npm run build:web
npm run pm2:start
npm run pm2:save
```

Do **not** truncate DB tables, run `db:reset-app-data`, or delete KPI/initiative rows.

- [ ] **Step 4: Smoke-check live page**

Open `https://reports.arso-oran.org/corporate-scorecard/kpis` and confirm:

1. KPI lines still ordered by SR.
2. Expand initiatives → title A→Z (or TC code on standards KPIs).
3. Cards ↔ Lines toggle on page; Lines is full width; inline title/target Save works; Edit opens modal.
4. Search filters initiatives (page + create + edit).
5. Create/edit forms have the same Cards/Lines + search pattern.

- [ ] **Step 5: Final commit only if ops docs/scripts changed**

If no code changes in this task, skip commit.

---

## Spec coverage self-check

| Spec requirement | Task |
| --- | --- |
| KPI lines stay SR-ordered | Task 2 (explicit non-change) |
| Normal initiatives A→Z title | Tasks 1–2 |
| Standards initiatives by TC code | Tasks 1–2 |
| Page Cards + search | Tasks 3 |
| Page Lines full-width + inline title/target + Edit modal | Task 4 |
| Create Cards/Lines + search | Task 5 |
| Edit Cards/Lines + search | Task 6 |
| No live deletions / no schema | Global + Task 7 |
| Rebuild + kill stale + restart | Task 7 |
| Unit tests for sort helper | Task 1 |

## Placeholder scan

No TBD/TODO placeholders remain in task steps.
