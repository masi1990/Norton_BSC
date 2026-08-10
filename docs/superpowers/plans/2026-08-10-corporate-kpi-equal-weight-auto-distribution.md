# Corporate KPI Equal-Weight Auto-Distribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist equal-split corporate KPI weights per quadrant (15/15/60/10), hide Weight on create, show read-only Weight on edit/lines, auto-redistribute on create/delete, and one-time repair the live FY that currently totals ~127.7 — without deleting any live data.

**Architecture:** Add a pure even-split + round helper next to existing `perspectiveWeightDistribution` math; add a thin Prisma IO wrapper that updates `CorporateKPI.weight` and syncs department cascades via `syncDepartmentCascadeWeightsFromCorporate`. Hook that wrapper after corporate create/delete and expose a manager+ repair endpoint. Frontend only changes Plan KPIs form/display.

**Tech Stack:** Express/Prisma API (`apps/api`), Next.js Plan KPIs client (`apps/web`), Vitest unit tests (`npm test`), PM2 safe restart on Windows.

## Global Constraints

- Live system — **UPDATE weights only**; no data deletions, no database resets, no destructive migrations, no `TRUNCATE` / `deleteMany` across app tables.
- Perspective targets remain Financial **15** / Customer **15** / InternalProcess **60** / LearningAndGrowth **10**.
- Treat all KPI lines in a perspective as equal (even-split). Do **not** preserve prior relative weights.
- Empty perspectives contribute 0; do **not** reallocate unused target across quadrants.
- Grand total = 100 when all four perspectives have ≥1 line; allow ≤ **100.01** as tolerance only.
- Sync department cascade weights from corporate; **do not** rewrite individual assignment weights.
- Ignore client-supplied `weight` on create/patch (server owns weights).
- Spec: `docs/superpowers/specs/2026-08-10-corporate-kpi-equal-weight-auto-distribution-design.md`

## File structure

| File | Responsibility |
| --- | --- |
| `apps/api/src/perspectiveWeightDistribution.ts` | Pure `computeEvenCorporateKpiWeights(rows)` using even prior weights + existing redistribute/round helpers |
| `apps/api/tests/perspectiveWeightDistribution.test.ts` | Unit tests for even-split math / rounding / totals |
| `apps/api/src/corporateKpiWeightRedistribution.ts` | Prisma IO: load FY KPIs → compute → update weights → sync department cascades |
| `apps/api/src/app.ts` | Hook create/delete; ignore PATCH weight; add repair endpoint |
| `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx` | Hide create Weight; read-only edit/lines Weight; stop sending editable weight |

---

### Task 1: Pure even-split weight math (TDD)

**Files:**
- Modify: `apps/api/src/perspectiveWeightDistribution.ts`
- Modify: `apps/api/tests/perspectiveWeightDistribution.test.ts`

**Interfaces:**
- Consumes: existing `PerspectiveWeightRow`, `CORPORATE_PERSPECTIVE_TARGET_WEIGHTS`, `redistributePerspectiveWeights`, `roundRedistributedWeightsForStorage`, `MAX_SCORECARD_WEIGHT`
- Produces:
  - `computeEvenCorporateKpiWeights(rows: PerspectiveWeightRow[]): Record<string, number>`
  - Behavior: ignore prior `row.weight` magnitudes; even-split each populated perspective to its corporate target; round to one decimal via largest-remainder so each perspective sums exactly to its target

- [ ] **Step 1: Write the failing tests**

Append to `apps/api/tests/perspectiveWeightDistribution.test.ts`:

```ts
import { computeEvenCorporateKpiWeights } from "../src/perspectiveWeightDistribution.js";

describe("computeEvenCorporateKpiWeights", () => {
  it("even-splits Financial 15 across 4 lines (3.75 each)", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 99 },
      { id: "f2", perspective: "Financial" as const, weight: 1 },
      { id: "f3", perspective: "Financial" as const, weight: 0 },
      { id: "f4", perspective: "Financial" as const, weight: 50 }
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    expect(byId.f1).toBe(3.8);
    expect(byId.f2).toBe(3.8);
    expect(byId.f3).toBe(3.7);
    expect(byId.f4).toBe(3.7);
    // Exact tenths may differ by largest-remainder order; assert sum + equality class:
    const values = ["f1", "f2", "f3", "f4"].map((id) => byId[id] ?? 0);
    expect(values.reduce((a, b) => a + b, 0)).toBeCloseTo(15, 10);
    expect(new Set(values.map((v) => v.toFixed(1))).size).toBeLessThanOrEqual(2);
    for (const v of values) {
      expect(Math.abs(v - 3.75)).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });

  it("sums InternalProcess lines exactly to 60 for a large set", () => {
    const rows = Array.from({ length: 98 }, (_, i) => ({
      id: `i${i}`,
      perspective: "InternalProcess" as const,
      weight: 2
    }));
    const byId = computeEvenCorporateKpiWeights(rows);
    const sum = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(60, 10);
    expect(sum).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
  });

  it("four populated perspectives sum to 100 and stay within 100.01", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 10 },
      { id: "f2", perspective: "Financial" as const, weight: 10 },
      { id: "f3", perspective: "Financial" as const, weight: 10 },
      { id: "f4", perspective: "Financial" as const, weight: 10 },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `c${i}`,
        perspective: "Customer" as const,
        weight: 5
      })),
      ...Array.from({ length: 98 }, (_, i) => ({
        id: `i${i}`,
        perspective: "InternalProcess" as const,
        weight: 1
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `l${i}`,
        perspective: "LearningAndGrowth" as const,
        weight: 3
      }))
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    const sumPerspective = (p: string) =>
      rows.filter((r) => r.perspective === p).reduce((s, r) => s + (byId[r.id] ?? 0), 0);
    expect(sumPerspective("Financial")).toBeCloseTo(15, 10);
    expect(sumPerspective("Customer")).toBeCloseTo(15, 10);
    expect(sumPerspective("InternalProcess")).toBeCloseTo(60, 10);
    expect(sumPerspective("LearningAndGrowth")).toBeCloseTo(10, 10);
    const total = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(100, 10);
    expect(total).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
  });

  it("skips empty perspectives without reallocating their target", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 1 },
      { id: "c1", perspective: "Customer" as const, weight: 1 }
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    expect(byId.f1).toBeCloseTo(15, 10);
    expect(byId.c1).toBeCloseTo(15, 10);
    const total = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(30, 10);
  });

  it("is idempotent when run twice on the same equalized result shape", () => {
    const rows = [
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 7 },
      { id: "l2", perspective: "LearningAndGrowth" as const, weight: 3 }
    ];
    const first = computeEvenCorporateKpiWeights(rows);
    const second = computeEvenCorporateKpiWeights(
      rows.map((r) => ({ ...r, weight: first[r.id] ?? 0 }))
    );
    expect(second).toEqual(first);
  });
});
```

Note: For the 4-line Financial case, do **not** hard-code which ids get 3.8 vs 3.7 if largest-remainder order is id-stable — prefer the sum + near-3.75 assertions shown above. If the first test’s hard-coded 3.8/3.7 expectations fail due to id sort order, keep only the sum/near-equality assertions.

- [ ] **Step 2: Run tests to verify they fail**

Run:

```powershell
npm run -w apps/api test -- tests/perspectiveWeightDistribution.test.ts
```

Expected: FAIL — `computeEvenCorporateKpiWeights` is not exported / not defined.

- [ ] **Step 3: Implement pure helper**

In `apps/api/src/perspectiveWeightDistribution.ts`, add:

```ts
/**
 * Corporate Plan KPIs: ignore prior weight magnitudes and even-split each
 * perspective to CORPORATE_PERSPECTIVE_TARGET_WEIGHTS, rounded for storage.
 */
export const computeEvenCorporateKpiWeights = (
  rows: PerspectiveWeightRow[]
): Record<string, number> => {
  const equalized: PerspectiveWeightRow[] = rows.map((row) => ({
    id: row.id,
    perspective: row.perspective,
    weight: 1
  }));
  const raw = redistributePerspectiveWeights(equalized, CORPORATE_PERSPECTIVE_TARGET_WEIGHTS);
  return roundRedistributedWeightsForStorage(
    equalized,
    raw,
    CORPORATE_PERSPECTIVE_TARGET_WEIGHTS
  );
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run:

```powershell
npm run -w apps/api test -- tests/perspectiveWeightDistribution.test.ts
```

Expected: PASS (all new + existing tests in that file).

- [ ] **Step 5: Commit**

```powershell
git add apps/api/src/perspectiveWeightDistribution.ts apps/api/tests/perspectiveWeightDistribution.test.ts
git commit -m "Add even-split corporate KPI weight helper with unit tests."
```

---

### Task 2: Persist redistribute + department cascade sync

**Files:**
- Create: `apps/api/src/corporateKpiWeightRedistribution.ts`

**Interfaces:**
- Consumes: `computeEvenCorporateKpiWeights`, `prisma`, `syncDepartmentCascadeWeightsFromCorporate`
- Produces:
  - `redistributeCorporateKpiWeightsEvenly(fiscalYearId: string): Promise<{ updatedCount: number; totalWeight: number }>`
  - Updates only `CorporateKPI.weight` when changed; then syncs department cascades for each updated id
  - Never deletes rows; never touches individual assignments

- [ ] **Step 1: Create the IO module**

Create `apps/api/src/corporateKpiWeightRedistribution.ts`:

```ts
import type { BalancedScorecardPerspective } from "#prisma";
import { prisma } from "./prisma.js";
import { syncDepartmentCascadeWeightsFromCorporate } from "./corporateInitiativeCascade.js";
import { computeEvenCorporateKpiWeights } from "./perspectiveWeightDistribution.js";

const WEIGHT_EPS = 0.0001;

export async function redistributeCorporateKpiWeightsEvenly(fiscalYearId: string): Promise<{
  updatedCount: number;
  totalWeight: number;
}> {
  const kpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    select: { id: true, perspective: true, weight: true }
  });

  const rows = kpis.map((k) => ({
    id: k.id,
    perspective: k.perspective as BalancedScorecardPerspective,
    weight: Number(k.weight || 0)
  }));

  const byId = computeEvenCorporateKpiWeights(rows);
  let updatedCount = 0;

  for (const kpi of kpis) {
    const next = byId[kpi.id];
    if (next === undefined) continue;
    if (Math.abs(Number(kpi.weight) - next) <= WEIGHT_EPS) continue;
    await prisma.corporateKPI.update({
      where: { id: kpi.id },
      data: { weight: next }
    });
    await syncDepartmentCascadeWeightsFromCorporate(kpi.id);
    updatedCount += 1;
  }

  const totalWeight = Object.values(byId).reduce((sum, w) => sum + w, 0);
  return { updatedCount, totalWeight };
}
```

Do **not** add Prisma integration tests (writes are blocked under Vitest). Rely on Task 1 unit coverage for math.

- [ ] **Step 2: Typecheck the new module**

Run:

```powershell
npm run -w apps/api build
```

Expected: `tsc` succeeds (or at least no errors in the new file). If full build is slow/noisy from unrelated files, at minimum ensure the import graph resolves (`tsx` can import the module).

- [ ] **Step 3: Commit**

```powershell
git add apps/api/src/corporateKpiWeightRedistribution.ts
git commit -m "Persist even corporate KPI weights and sync department cascades."
```

---

### Task 3: Hook create, delete, and ignore PATCH weight

**Files:**
- Modify: `apps/api/src/app.ts` (imports; `POST /api/kpis/corporate`; `PATCH /api/kpis/corporate/:id`; `DELETE /api/kpis/corporate/:id`)

**Interfaces:**
- Consumes: `redistributeCorporateKpiWeightsEvenly(fiscalYearId)`
- Produces: create/delete always leave FY weights even-split; PATCH never persists client `weight`

- [ ] **Step 1: Import the redistributor**

Near other corporate KPI imports in `apps/api/src/app.ts`, add:

```ts
import { redistributeCorporateKpiWeightsEvenly } from "./corporateKpiWeightRedistribution.js";
```

- [ ] **Step 2: Override corporate create weight + redistribute**

In `corporateKpiInputSchema`, override weight so create may omit it:

```ts
const corporateKpiInputSchema = kpiSchema.extend({
  weight: z.number().positive().max(100).optional().default(1),
  // ...existing fields unchanged...
});
```

In `POST /api/kpis/corporate`, when building `data`, set placeholder weight (ignore client magnitude):

```ts
weight: 1,
```

After successful create (and after team/dept sync + strategic link + audit as today), **before** `res.status(201).json(...)`:

```ts
await redistributeCorporateKpiWeightsEvenly(withJoins.fiscalYearId);
const refreshed = await prisma.corporateKPI.findUniqueOrThrow({
  where: { id: withJoins.id },
  include: corporateKpiInclude
});
res.status(201).json({ ...refreshed, departmentCascadeCount, linkedStrategicKpi });
```

Keep audit `after: withJoins` as today (pre-redistribute snapshot is acceptable), or re-audit with refreshed weights if that is already the local pattern — prefer minimal change: return refreshed row so the client shows the even-split weight immediately.

- [ ] **Step 3: Ignore weight on PATCH**

In `PATCH /api/kpis/corporate/:id`, after building `data` from `rest`, strip weight:

```ts
delete data.weight;
```

Remove or bypass the existing block:

```ts
if (data.weight !== undefined) {
  data.weight = resolveCorporateKpiWeight(Number(data.weight));
}
```

so client-submitted weight is never written.

- [ ] **Step 4: Redistribute after DELETE**

In `DELETE /api/kpis/corporate/:id`, after successful delete + audit, before `res.status(204)`:

```ts
await redistributeCorporateKpiWeightsEvenly(before.fiscalYearId);
res.status(204).send();
```

If delete fails (409), do **not** redistribute.

- [ ] **Step 5: Commit**

```powershell
git add apps/api/src/app.ts
git commit -m "Auto-redistribute corporate KPI weights on create and delete."
```

---

### Task 4: Manager+ one-time repair endpoint

**Files:**
- Modify: `apps/api/src/app.ts`

**Interfaces:**
- Produces: `POST /api/kpis/corporate/redistribute-weights` (manager+)
  - Body: `{ fiscalYearId?: string }`
  - If `fiscalYearId` omitted, use the active fiscal year (`isActive: true` and active strategic period)
  - Returns `{ fiscalYearId, updatedCount, totalWeight }`

- [ ] **Step 1: Add the route near other corporate KPI routes**

Place **before** `/:id` routes if Express would otherwise capture `redistribute-weights` as an id — e.g. immediately above `app.patch("/api/kpis/corporate/:id", ...)`.

```ts
app.post(
  "/api/kpis/corporate/redistribute-weights",
  requireManagerPlus,
  async (req, res) => {
    const body = z
      .object({ fiscalYearId: z.string().min(1).optional() })
      .parse(req.body ?? {});

    let fiscalYearId = body.fiscalYearId ?? null;
    if (!fiscalYearId) {
      const active = await prisma.fiscalYear.findFirst({
        where: activeFiscalYearLineWhere,
        select: { id: true }
      });
      if (!active) {
        res.status(400).json({ error: "No active fiscal year" });
        return;
      }
      fiscalYearId = active.id;
    } else {
      const exists = await prisma.fiscalYear.findUnique({
        where: { id: fiscalYearId },
        select: { id: true }
      });
      if (!exists) {
        res.status(404).json({ error: "Fiscal year not found" });
        return;
      }
    }

    const result = await redistributeCorporateKpiWeightsEvenly(fiscalYearId);
    await writeAudit({
      prisma,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: "update",
      entityType: "CorporateKPI",
      entityId: fiscalYearId,
      after: result,
      source: req.path
    });
    res.json({ fiscalYearId, ...result });
  }
);
```

- [ ] **Step 2: Commit**

```powershell
git add apps/api/src/app.ts
git commit -m "Add manager endpoint to repair corporate KPI weight distribution."
```

---

### Task 5: Plan KPIs UI — hide create Weight; read-only elsewhere

**Files:**
- Modify: `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx`

**Interfaces:**
- Create form: no Weight field; do not send user weight (omit or send nothing — server defaults/ignores)
- Edit modal: Weight visible, disabled / read-only (no `onChange`)
- Lines/table: keep weight cell as text (already non-editable)
- Edit PATCH body: omit `weight`

- [ ] **Step 1: Remove Weight from create form UI**

In the create form measure/weight/target grid (~line 2273), delete the Weight `<label>...</label>` block entirely. Keep measure + target output.

- [ ] **Step 2: Stop sending create weight from client**

In the create `apiJson("/api/kpis/corporate", ...)` body, **remove** the `weight: resolveFormWeight(form.weight)` property so the server uses default `1` then redistributes.

- [ ] **Step 3: Make edit Weight read-only**

Replace the edit Weight input with a read-only control, e.g.:

```tsx
<label className="text-sm">
  <span className="mb-1 block text-slate-700">Weight</span>
  <input
    className="w-full rounded-md border border-slate-300 bg-slate-100 px-3 py-2 tabular-nums text-slate-800"
    type="text"
    value={editForm.weight || "—"}
    readOnly
    disabled
  />
  <span className="mt-1 block text-[11px] text-slate-500">
    Auto-distributed evenly within the perspective target.
  </span>
</label>
```

- [ ] **Step 4: Omit weight from edit PATCH**

In the edit save `apiJson` body, remove `weight: resolveFormWeight(editForm.weight)`.

- [ ] **Step 5: Confirm lines/table weight column stays display-only**

The KPI table cell `{row.weight}` is already non-editable — leave it. No action unless a different lines surface has an editable weight input (there should be none).

- [ ] **Step 6: Optional cleanup**

If `resolveFormWeight` / create `form.weight` are unused after the above, remove dead form field usage carefully (keep `editForm.weight` for display). Do not drive a large unrelated cleanup.

- [ ] **Step 7: Commit**

```powershell
git add "apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx"
git commit -m "Hide create KPI weight and show read-only auto weights."
```

---

### Task 6: Verify, repair live FY, rebuild

**Files:** none new (ops + verification)

- [ ] **Step 1: Run unit tests**

```powershell
npm test
```

Expected: API unit tests pass, including `perspectiveWeightDistribution` even-split cases.

- [ ] **Step 2: Rebuild API + web (no DB reset)**

Use the project’s normal build path. Do **not** run `db:reset-app-data`, `prisma migrate reset`, or truncate scripts.

- [ ] **Step 3: Restart services safely**

Prefer existing helpers, e.g. `scripts/pm2-restart-all-safe.ps1` / project PM2 config. Kill only stale Node processes for this app if needed.

- [ ] **Step 4: Run one-time repair against live FY**

As a manager+ user (or via authenticated curl against the API), call:

`POST /api/kpis/corporate/redistribute-weights`

Body: `{}` (active FY) or `{ "fiscalYearId": "<live-fy-id>" }`.

Expected JSON roughly:

```json
{
  "fiscalYearId": "...",
  "updatedCount": <number > 0 on first run>,
  "totalWeight": 100
}
```

`totalWeight` must be ≤ 100.01 and ≈ 100 when all four quadrants have lines.

Re-run once: `updatedCount` should be `0` (idempotent).

- [ ] **Step 5: Manual smoke on Plan KPIs**

On https://reports.arso-oran.org/corporate-scorecard/kpis :

1. Workspace summary Total weight ≈ 100; each quadrant weight equals its target when it has lines.
2. Create form has **no** Weight field; after create, new line weight is the even share and totals stay at targets.
3. Edit modal Weight is read-only; lines/table Weight is display-only.
4. Delete an unused KPI (only if safe / allowed) → remaining weights rebalance. If delete is blocked by performance, skip and rely on create + repair evidence.
5. Spot-check a department cascade row for an updated corporate KPI: `weight` matches corporate.

- [ ] **Step 6: Commit any leftover docs/ops notes only if changed**

If you added a short note to an existing runbook, commit that alone. Otherwise no further commit.

---

## Spec coverage checklist

| Spec requirement | Task |
| --- | --- |
| Even-split to 15/15/60/10 | Task 1 |
| Rounding / ≤ 100.01 | Task 1 |
| Persist + department cascade sync | Task 2 |
| Auto on create/delete | Task 3 |
| Ignore PATCH weight | Task 3 |
| One-time repair endpoint | Task 4 |
| Hide create Weight | Task 5 |
| Read-only edit + lines Weight | Task 5 |
| Live repair + smoke / no data loss | Task 6 |
| Individual assignments untouched | Task 2 (explicit non-write) |

## Self-review notes

- No placeholders / TBD left in steps.
- Pure math is unit-tested; Prisma IO is intentionally not integration-tested (writes blocked in Vitest).
- `computeEvenCorporateKpiWeights` equalizes via `weight: 1` then reuses existing redistribute + storage rounding — matches “treat all KPIs equal.”
- Repair route registered before `/:id` to avoid path capture.
