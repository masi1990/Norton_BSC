# BSC Cascade Model — Plan, Performance, and Matrix Organisation

This document captures the agreed cascade design for Norton BSC: what we train users on, how roll-up must work, and implementation status (`aggregationMode`, roll-up logic, manager scope, **KPI stewards**).

It complements `Notes.md` (end-to-end process) with **practical rules** for a matrix org where job descriptions overlap departments.

**Latest plan (2026-06):** Managers and executives should **not** type monthly actuals on lines they only steward. Use **KPI stewards** at corporate + initiative level (existing `responsibleUsers`) with **auto-cascade**, plus a planned **steward roll-up view** on the Individual Card (§2.1, §6.6). Executors (including cross-department staff) enter data on the owning department line; stewards and CEOs consume roll-up.

---

## 1. Two cascades (do not conflate them)

Users need to see **two distinct flows**, not one.

| Flow | Direction | Phase | Question answered |
|------|-----------|-------|-------------------|
| **KPI cascade** | Corporate → Department → Individual | **Plan** | *What are we accountable for?* (targets, weights, ownership) |
| **Performance cascade** | Individual → Department → Corporate | **Check / Act** | *How are we performing?* (moderated actuals roll up) |

### Training message

1. **Plan (once per year / when strategy changes):** Cascade *targets and weights* downward. Set **KPI stewards** (parent + per initiative) and **executors** separately.
2. **Do (monthly):** **Executors** and **process owners** capture performance at the bottom — the only places raw data is entered. **KPI stewards** and **CEO** consume roll-up (no re-typing).
3. **Check:** After submission and moderation, performance *automatically rolls up* for stewards, supervisors, and executives.
4. **Corporate scorecard** is the *result* of moderated roll-up (plus canonical facts), not a separate place to re-type numbers.

### Current system state

| Capability | Status |
|------------|--------|
| Downward cascade tables (`CorporateKPI` → `DepartmentKPICascaded` → `IndividualKPICascaded`) | Implemented |
| Upward roll-up in `scorecardGrid.ts` / `sharedKpiPerformance.ts` | Implemented — mode-aware via `aggregationMode`; official views should prefer **moderated** months (partial gap — §5) |
| Corporate / Department **setup** UIs | Implemented |
| Corporate / Department **performance** grids on main card pages | API exists (`/api/scorecards/grid?level=corporate\|department`); UI not fully wired on main cards |
| Financial SSOT (`useCanonicalFinancialValues` + `FinancialKPIValue`) | Implemented |
| `aggregationMode` (shared vs decomposed vs independent) | Implemented |
| `reportingManagerUserId` + manager API scoped to direct reports | Implemented — `/api/manager/performance-overview` |
| `reviewingManagerUserId` per assignment (matrix reviewer) | Implemented |
| KPI **responsible users** at corporate + initiative level + auto-cascade | Implemented — `CorporateKpiResponsibleUser`, `CorporateKpiInitiativeResponsibleUser`, `ensureUserIndividualCascades` |
| **KPI steward roll-up view** on Individual Card (managers/CEO read-only outcome) | **Planned** — §2.1, §6.6 |
| **Process owner → co-assignee month sync** (`SharedOutcome`) | **Implemented** — standards register + PATCH months (§2.2) |
| Standards development (TC SSOT, stages 0–7, modal in `/staff`) | Partially implemented — register + sync in progress (§10) |
| Optimistic locking on scorecard saves | Implemented |

---

## 2. Matrix organisation — why we avoid a rigid people hierarchy

### Reality in this org

- A user's **home department** (e.g. Dept A) is where they sit administratively.
- Their **manager** may also be in Dept A.
- They may be **assigned KPIs** cascaded under **Dept B** because JDs overlap.
- Department membership alone cannot define supervision or roll-up.

### Four concepts (keep separate)

| Concept | Purpose | Current field |
|---------|---------|---------------|
| **Home department** | Admin, staff tier, perspective weight policy | `User.departmentId` |
| **KPI owning department** | Accountability for the *scorecard line* | `DepartmentKPICascaded.departmentId` |
| **KPI steward** | Outcome owner for a parent KPI or initiative; card shows **rolled-up** performance (no month typing) | `CorporateKpiResponsibleUser`, `CorporateKpiInitiativeResponsibleUser` (UI: “responsible users”) |
| **People supervisor** | Reviews submissions, evidence, contribution, Act decisions | `User.reportingManagerUserId` |
| **Matrix reviewer** (optional) | Per-assignment reviewer when different from line manager | `IndividualKPICascaded.reviewingManagerUserId` |
| **Data entry owner** | Who may type official actuals on a shared line | `IndividualKPICascaded.isProcessOwner` (SharedOutcome) or executor assignment (DecomposedSum) |

### Supervision model (recommended)

**Do not** define managers only by department tree.

**Do** use four distinct roles (do not collapse into one “supervisor” field):

1. **People supervisor** (`User.reportingManagerUserId`) — general supervision, card approval, Act decisions, manager workspace scope. Follows **people**, not departments.
2. **KPI steward** (`CorporateKpiResponsibleUser` / `CorporateKpiInitiativeResponsibleUser`) — accountable for the **KPI outcome** on their card. Many stewards per parent KPI; **different stewards per initiative** (e.g. one TC manager per initiative). Setting stewards at Plan **auto-cascades** individual assignment rows via `ensureUserIndividualCascades`.
3. **Matrix reviewer** (`IndividualKPICascaded.reviewingManagerUserId`) — when the same person has different reviewers per KPI (matrix projects).
4. **Process owner** (`IndividualKPICascaded.isProcessOwner`) — exactly one official writer per `SharedOutcome` line (often TC manager, not TD).

**Executors** (staff who do the work, including cross-department) are assigned separately on the **owning department’s** cascade line. Home department does not define roll-up.

### What each role sees

| Role | Primary view | Scope | Types months? |
|------|--------------|-------|---------------|
| **Executor** (staff) | Individual Card | Own assignments (any owning department) | Yes (or contribution-only on shared lines) |
| **People supervisor** | **Team performance** (`/manager`) | Direct reports only, all KPI lines across departments | No — validates people |
| **KPI steward** (dept head, PC, TD) | Steward roll-up on Individual Card + dept performance tab | Initiatives / KPIs they steward | **No** — read-only rollup (planned §6.6) |
| **Process owner** (TC manager) | Individual Card + standards modal | One SSOT line per shared KPI | Yes — official count |
| **CEO / exec** | Corporate performance + dashboard | Enterprise roll-up | **No** on enterprise lines — consume corporate grid |

**Rules:**

- People supervisor reviews **the person**.
- Owning department reports **the KPI outcome**.
- KPI steward **does not re-type** subordinate actuals; the system rolls up from executors on the owning department line.

### 2.1 KPI stewards — auto-updating manager and CEO cards (agreed plan)

**User need:** Managers and executives (e.g. Reuben as TD, programme coordinators, CEO) want **monthly performance on their card to update automatically** from staff below them — including staff in **other departments** — without working the Individual Card like a data-entry form.

**What already works:**

| Mechanism | Behaviour |
|-----------|-----------|
| Steward at **parent KPI** | `CorporateKpiResponsibleUser` → on save, `syncCorporateKpiResponsibleUsers` → `cascadeResponsibleUsers` → materializes `IndividualKPICascaded` + scorecard row |
| Steward at **initiative** | `CorporateKpiInitiativeResponsibleUser` → same cascade; user gets **only initiatives they steward** |
| Multiple stewards | Many-to-many on parent KPI and per initiative |
| Cross-department executors | Assigned on `DepartmentKPICascaded` for **owning department**; `resolveDepartmentIdForUserCascade` uses owning dept when executor’s home dept is out of scope |
| Department / corporate grids | `rollupDepartmentKpiMonths` — true auto roll-up from all assignees on the line |
| People supervision | `/api/manager/performance-overview` — direct reports across all depts (`crossDept` flag) |

**Gap (to build):** Individual Card today reads **the steward’s own** `IndividualScorecardSelfAssessment` months for most rows. Stewards see assignment rows but still experience the card as a workbook. Department grid already shows correct roll-up; Individual Card does not yet bind steward rows to that roll-up.

**Target behaviour — steward display mode:**

```
IF user is CorporateKpiResponsibleUser OR InitiativeResponsibleUser for this line
   AND NOT isProcessOwner (SharedOutcome)
   AND NOT a DecomposedSum executor slice they must enter
THEN Individual Card performance = rollupDepartmentKpiMonths (read-only)
     UI label: "Steward view — updates from team"
ELSE existing self-entry / process-owner / executor rules
```

| Card row type | Monthly entry? | Performance source |
|---------------|----------------|-------------------|
| Executor | Yes (or contribution on shared lines) | Own scorecard |
| Process owner | Yes — SSOT | Own entry → sync to co-assignees |
| **KPI steward** | **No** | **Department line roll-up** (all assignees on owning dept line) |
| CEO on enterprise lines | **No** | **Corporate grid roll-up** |

**Setup recipe (Plan phase):**

1. Corporate KPI: set `aggregationMode`, `owningDepartmentId`, add **responsible users** (= KPI stewards).
2. Each initiative: add **responsible users** (= initiative stewards; may differ per initiative).
3. Separately cascade **executors** (any home department) onto the owning department `departmentKpiId`.
4. Set `reportingManagerUserId` on executors for people supervision.
5. For `SharedOutcome`: designate exactly one `isProcessOwner` per line (often TC manager via `designateStandardsProcessOwnerForAssignment`).

**Anti-patterns:**

| Do not | Why |
|--------|-----|
| Make every manager an executor **and** sum their months into a `SharedOutcome` parent | Double-counts |
| Multiple `isProcessOwner` on one shared line | Breaks SSOT |
| CEO manually carrying every KPI line with typed months | Demo-only; operating model is corporate roll-up + steward lines for owned slices |

#### Worked example — Reuben (TD) with cross-department executors

| Person | Home dept | Role on i(b) TC 53 line |
|--------|-----------|-------------------------|
| Reuben | Standards | KPI steward (enterprise / dept view) — **no month typing** |
| Nadine | Standards | Initiative steward (programme slice) |
| Grace | Conformity Assessment | Process owner (TC manager) — SSOT entry |
| Emmanuel | Conformity Assessment | Executor — pipeline detail + contribution |

Flow: Emmanuel enters stage events → Grace holds official TC count → Standards dept line roll-up updates → Reuben’s **steward row** and Standards **department tab** update automatically. Reuben’s **manager workspace** shows Emmanuel’s people signal (submission, contribution) via `reportingManagerUserId`.

### 2.2 Process owner month sync to co-assignees (TC manager → team)

On every `SharedOutcome` line there is **one official monthly series**. Co-assignees must see the same outcome on their Individual Card **without typing it**.

| Entry path | Who writes | Co-assignee sync |
|------------|------------|------------------|
| **Standards register** (`PUT /api/standards/tc-lines/:id/progress`) | TC manager / process owner | `syncScorecardsFromRegister` writes months to **all** assignees on the line |
| **Monthly grid** (`PATCH /api/scorecards/:id/months`) | Process owner only | `syncSharedOutcomeMonthsToCoAssignees` copies owner months to other assignees in the same transaction |
| **New assignee cascaded** | — | `alignAssigneeToProcessOwnerMonths` (non-standards) or `syncDepartmentLineScorecardsFromStandardsRegister` (standards) |
| **Canonical financial** | Finance SSOT | Read-time override from `FinancialKPIValue` — no manual sync |

**Rules:**

1. Non–process-owners on `SharedOutcome` lines: month fields **read-only**; values come from sync above.
2. Exactly one `isProcessOwner` per line (TC manager auto-designated on standards initiatives via `designateStandardsProcessOwnerForAssignment`).
3. Co-assignees differentiate via **contribution / collaboration** scoring and manager review — not by entering a different official count.

**Code:** `apps/api/src/sharedKpiPerformance.ts` (`syncSharedOutcomeMonthsToCoAssignees`), `apps/api/src/standardsSync.ts` (`syncScorecardsFromRegister`), `apps/api/src/scorecardPatch.ts` (`syncCoAssignees` on process-owner PATCH).

### How team performance updates manager performance accurately

Managers care about two different things. The cascade model must serve **both** without mixing them up.

| View | What updates | Source | Used for |
|------|--------------|--------|----------|
| **Supervisory (manager as reviewer)** | Team health, queues, at-risk lines | **People signal** — moderated scores of **direct reports** | Coaching, evidence review, Act decisions |
| **Manager's own scorecard (manager as assignee)** | Manager's KPI lines | **Outcome signal** — roll-up rules for KPIs **on their card** | Manager's personal BSC rating |

#### Supervisory accuracy (manager checks the team)

Once `reportingManagerUserId` is set:

1. Each direct report submits and moderates their **own** assignments (including cross-department KPI lines).
2. Manager workspace scopes to `user.reportingManagerUserId = me` (plus optional `reviewingManagerUserId` per assignment).
3. Manager sees **per-person** moderated achievement, weighted scores, evidence status, and submission funnel — across **all** departments on each person's card.
4. Manager does **not** re-enter team actuals; they **validate** people and contribution narratives.

This is accurate in a matrix org because supervision follows **people**, not department membership.

#### Manager's own scorecard accuracy (team outcomes on the manager's card)

When a manager is **also a KPI steward or assignee** (common for TC managers, dept heads, PCs), team performance flows into **their** card as follows:

| Manager's relationship to the line | How team work appears on their card |
|------------------------------------|-------------------------------------|
| **KPI steward** (responsible user, not process owner) | **Read-only roll-up** from department line — all executors on owning dept assignment (§2.1, §6.6) |
| `SharedOutcome` — **process owner** / TC manager | Official actual from **one SSOT entry**; team sees read-only synced values |
| `DecomposedSum` — owns a **slice** | Their partition only; parent line sums all slices |
| `IndependentWeighted` — **personal target** | Their own achievement %, not team average |
| **People supervisor only** (not steward) | Team health in `/manager` — **not** merged into personal KPI months |

**What does *not* happen (by design):** averaging or summing every team member's entry into the manager's personal line for a shared organisational KPI. That would double-count and misstate both the manager and corporate roll-up.

#### End-to-end chain (accurate upward feed)

```
Team members (Do)
  → moderated individual scores (Check)
    → People signal → Manager supervisory dashboard
    → Outcome signal (SharedOutcome / SSOT) → Department roll-up → Corporate roll-up

TC manager / process owner (Do)
  → single official stage/count entry (SSOT)
    → sync to all assignees on that line (read-only)
      → Department / Corporate standards dashboards
```

#### Prerequisites for accuracy

| Control | Why it matters |
|---------|----------------|
| `aggregationMode` set correctly at corporate setup | Prevents sum/average errors on shared Number KPIs |
| Exactly one process owner / TC manager per shared line | One writer for SSOT |
| KPI stewards set at parent + initiative (`responsibleUsers`) | Auto-cascade + steward roll-up scope (§2.1) |
| Executors cascaded on **owning department** line (any home dept) | Cross-dept work feeds correct dept roll-up |
| Moderated months for official roll-up | Bosses see calibrated numbers, not drafts |
| `reportingManagerUserId` on every active employee | Manager scope is complete |
| Separate **outcome** vs **contribution** on shared lines | Manager rates people fairly while corporate number stays single |

---

## 3. Three KPI archetypes (define at corporate setup)

**Critical:** There is no single aggregation rule for all KPIs. Every corporate KPI must be classified at setup. Wrong classification causes double-counting (especially `Number` measure with multiple assignees).

### Archetype summary

| Archetype | `aggregationMode` | Typical examples | Multiple assignees? | Parent / dept / corp roll-up |
|-----------|-------------------|------------------|---------------------|------------------------------|
| **A. Shared outcome** | `SharedOutcome` | Revenue, total complaints, org-wide compliance % | Yes — one organisational fact | **One SSOT value** — never sum or average individual actuals |
| **B. Decomposed / additive** | `DecomposedSum` | Sales quotas per rep that **must sum** to team target; unit outputs that partition the parent | Yes — disjoint slices | **Sum** individual actuals (Number/Currency); average for Percentage only if targets are split consistently |
| **C. Independent parallel** | `IndependentWeighted` | Same KPI theme, separate personal targets (e.g. training hours per person) | Yes — independent targets | **Weighted average of achievement %** — not sum of raw numbers |

### Archetype A — Shared outcome (most important for accuracy)

**Problem:** If three people each enter `100` for the same shared Number KPI, summing gives `300` — wrong.

**Rules:**

1. One **official actual** per KPI line per period.
2. Sources (in priority order):
   - `useCanonicalFinancialValues` + `FinancialKPIValue` (financial facts)
   - **Process owner** moderated months (`isProcessOwner = true`)
   - Department-approved SSOT entry on the department KPI line (future)
3. **Non-owners** on the same line:
   - Read-only outcome display synced from process owner (§2.2), **or**
   - Contribution / collaboration score only (manager review, moderation)
4. Roll-up to department and corporate uses the SSOT / process-owner value only.

**Individual differentiation** (from `Notes.md` §5):

- Shared outcome component (~40%)
- Individual contribution component (~40%)
- Collaboration / behaviour component (~20%)

People are **not** rated only by the shared number; managers document contribution with evidence.

### Archetype B — Decomposed sum

**When sum is correct:**

- Child targets are **partitioned**: e.g. Rep A: 40, Rep B: 35, Rep C: 25 → parent target 100.
- Each person enters **their slice only**, not the team total.
- System validates: `SUM(individual targets) ≈ parent target` (tolerance e.g. 0.02).

**Roll-up:** Sum assignee months for `Number` / `Currency`; for `Percentage`, use average of child achievement or combined actual vs combined target — document the rule per KPI.

### Archetype C — Independent weighted

**When people share a KPI theme but own separate targets:**

- Each assignee has their own `targetOutput` and `weight`.
- Parent achievement = `Σ(achievement_i × weight_i) / Σ(weight_i)` (weighted average of achievement %).
- **Do not** sum raw month values across assignees unless targets are explicitly decomposed (that would be Type B).

### Measure type vs aggregation mode

| | `SharedOutcome` | `DecomposedSum` | `IndependentWeighted` |
|--|-----------------|-----------------|------------------------|
| `Number` | SSOT / process owner only | Sum assignees | Weighted avg achievement |
| `Currency` | SSOT / process owner only | Sum assignees | Weighted avg achievement |
| `Percentage` | One org actual vs org target | Avg or combined logic per policy | Weighted avg achievement |

`Measure` (Number / Percentage / Currency) and `aggregationMode` are **orthogonal**. Both must be set at corporate KPI creation.

---

## 4. Two performance signals (executive and manager views)

Always report these separately for shared KPIs (`Notes.md` §14.3):

1. **Outcome signal** — shared KPI attainment → feeds department and corporate scorecards.
2. **People signal** — moderated individual contribution distribution → feeds manager supervisory view.

This prevents confusing "team result" with "individual accountability."

---

## 5. Upward cascade rules (Check phase)

1. Individuals submit actuals, narratives, evidence.
2. Reporting manager (or assignment reviewer) performs preliminary evidence review.
3. Moderation calibrates scores; **only moderated values** roll upward for official views.
4. Department and corporate aggregation use `aggregationMode` (not blind sum/average).
5. Executive dashboard shows moderated attainment, risk, evidence confidence, corrective action status.

### Current gap

- Official department/corporate views should consistently use **moderated** months for roll-up (some paths still fall back to self).
- **KPI steward rows** on Individual Card do not yet bind to `rollupDepartmentKpiMonths` — stewards may see empty or stale personal months instead of live team roll-up (§6.6).
- UI still labels stewards as “responsible users / owners” without distinguishing **steward** vs **executor** vs **process owner**.

---

## 6. Implementation — first slice (recommended)

> **Status:** §6.1–6.3 largely **implemented**. §6.6 (KPI steward roll-up on Individual Card) is the **next priority** for manager/CEO auto-update UX.

### 6.1 Schema changes (Prisma) — implemented

```prisma
enum KpiAggregationMode {
  SharedOutcome       // one SSOT actual; process owner or canonical
  DecomposedSum       // sum assignee slices; targets must partition parent
  IndependentWeighted // weighted average of individual achievement %
}

model CorporateKPI {
  // ... existing fields ...
  aggregationMode KpiAggregationMode @default(IndependentWeighted)
  // useCanonicalFinancialValues remains; when true, implies SharedOutcome for financial lines
}

model User {
  // ... existing fields ...
  reportingManagerUserId String?
  reportingManager       User?   @relation("UserReportingLine", fields: [reportingManagerUserId], references: [id], onDelete: SetNull)
  directReports          User[]  @relation("UserReportingLine")
}

model IndividualKPICascaded {
  // ... existing fields ...
  reviewingManagerUserId String?
  reviewingManager       User?   @relation("AssignmentReviewer", fields: [reviewingManagerUserId], references: [id], onDelete: SetNull)
  // isProcessOwner already exists
}
```

**Defaults for migration:**

- Existing financial KPIs with `useCanonicalFinancialValues = true` → treat as `SharedOutcome`.
- Existing multi-assignee Number KPIs without canonical flag → review manually; default `IndependentWeighted` until classified.

### 6.2 Roll-up logic (`sharedKpiPerformance.ts` / `scorecardGrid.ts`) — implemented

Add `rollupDepartmentKpiMonths(departmentKpiId, fiscalYearId, corpKpi)`:

| `aggregationMode` | Algorithm |
|-------------------|-----------|
| `SharedOutcome` | If `useCanonicalFinancialValues` → `FinancialKPIValue` months. Else → moderated months from assignee where `isProcessOwner = true` (exactly one required). If none, flag "pending process owner". |
| `DecomposedSum` | Sum moderated months across active assignees. Validate target partition on save. |
| `IndependentWeighted` | Per assignee: compute achievement % from moderated months; return weighted average mapped back to parent target for display. |

Add `performanceSignal` to grid API: `self` | `moderated` (default `moderated` for department/corporate levels).

**Enforcement at data entry:**

- `SharedOutcome` + not process owner → month fields read-only on individual grid; months synced from owner (§2.2).
- `SharedOutcome` + process owner → editable; PATCH syncs months to all co-assignees on the line.

### 6.3 Manager scoped to direct reports — implemented

**API:** `/api/manager/performance-overview`

- Filter scorecards to `user.reportingManagerUserId = currentUser.id` OR `assignment.reviewingManagerUserId = currentUser.id`.
- SystemAdmin / CEO retain org-wide view (optional toggle).
- Add team summary: avg moderated weighted by perspective, submission queue, at-risk lines.

**UI:** Manager workspace header — "My team (N direct reports)" with drill-down to assignments; badge cross-dept KPIs ("Dept B line").

### 6.4 Corporate setup UI

On Corporate KPI form (`CorporateKpiForm.tsx`):

- **Aggregation mode** dropdown with plain-language help:
  - *Shared outcome — one number for the whole organisation; only process owner enters actuals*
  - *Decomposed — each person owns part of the target; parts must add up*
  - *Independent — each person has their own target; roll up by weighted achievement*
- When `SharedOutcome` selected → prompt to designate process owner at assignment time.
- When `DecomposedSum` selected → show target partition validator on individual assignments.

### 6.5 Tests to add

- `SharedOutcome` + 3 assignees with same actual → corporate roll-up equals single SSOT, not 3×.
- `DecomposedSum` + targets 40+35+25 → roll-up sum matches parent.
- `IndependentWeighted` → weighted achievement matches manual calculation.
- Manager API returns only direct reports' scorecards.
- Cross-dept assignee visible to reporting manager in Dept A.
- **Steward roll-up:** responsible user on initiative sees `rollupDepartmentKpiMonths` on Individual Card, read-only, updates when executor submits.
- **Steward cascade:** adding initiative responsible user materializes assignment without manual cascade API call.
- **Process owner sync:** PATCH months by process owner updates all co-assignees on SharedOutcome line.
- **Standards PUT:** TC manager register update syncs owner and member scorecards to same months.

### 6.6 KPI steward roll-up on Individual Card (planned — next slice)

**Goal:** Managers, PCs, TD, and CEO see **monthly performance auto-update** on their Individual Card for lines they steward — without typing months — including when executors sit in other departments.

**API (`scorecardGrid.ts` → `loadIndividualScorecardGrid`):**

For each assignment row, resolve steward status:

```ts
// Pseudocode — implement in scorecardGrid.ts
const isSteward =
  corp.responsibleUsers.includes(userId) ||
  initiative.responsibleUsers.includes(userId);

const isExecutorEntry =
  isProcessOwner ||
  (aggregationMode === DecomposedSum && hasPersonalSlice) ||
  aggregationMode === IndependentWeighted;

if (isSteward && !isExecutorEntry && !isProcessOwner) {
  performance = await performanceFromDepartmentKpiLine({
    departmentKpiId,
    fiscalYearId,
    corp,
    signal: officialSignal // moderated when available
  });
  readOnlyMonths = true;
  rollupSource = "steward";
}
```

**UI (`individual-scorecard/page.tsx`):**

- Badge: **Steward view** — performance rolls up from team on owning department line.
- Hide month editors for steward rows; show link to department performance / executor drill-down.
- Rename setup copy: “Responsible users” → **KPI stewards** (parent + initiative pickers in `CorporateCardKpisClient.tsx`).
- Distinguish **Add KPI steward** vs **Cascade executors** in Plan workflow help text.

**Corporate setup (`app.ts`):**

- Already implemented: `syncCorporateKpiResponsibleUsers`, `syncCorporateKpiInitiativeResponsibleUsers`, `ensureUserIndividualCascades`.
- Optional enhancement: when steward added, set assignment `weight` from initiative weight policy (today default `0` until admin sets).

**CEO rule:** Do not require CEO to carry every corporate line with manual months. CEO card shows steward roll-up for personally owned slices; enterprise totals come from **corporate performance grid**.

**Acceptance criteria:**

1. Reuben (steward, not process owner) on i(b): card shows TC roll-up total, months read-only, updates when Grace/executors post data.
2. Nadine (initiative steward on TC 53 only): card shows roll-up for TC 53 initiative only, not other TCs.
3. Emmanuel (executor, Conformity Assessment home dept, Standards owning line): enters data; does not update Reuben’s months by summing into steward row incorrectly.
4. Cross-dept executor on owning dept line included in steward roll-up.

---

## 7. Phased roadmap

| Phase | Deliverable | User outcome | Status |
|-------|-------------|--------------|--------|
| **1** | This doc + training slides; rename UI "Plan" vs "Performance" | Users understand two cascades | In progress |
| **2** | `aggregationMode` + mode-aware roll-up + process-owner enforcement | Accurate corporate numbers | **Done** |
| **3** | `reportingManagerUserId` + manager API scope | Managers supervise people, not departments | **Done** |
| **4** | Performance tabs on Corporate / Department cards | Bosses see roll-up without hidden `/staff` tabs | Partial |
| **5** | Moderated-only official roll-up + dashboard drill-down | Single source of truth for Check/Act | Partial |
| **6** | `reviewingManagerUserId` per assignment | Full matrix flexibility | **Done** |
| **7** | Standards: `StandardsEntryModal` + TC SSOT register (§10) | TC managers enter SSOT; all assignees synced read-only (§2.2) | In progress |
| **8** | **KPI steward roll-up on Individual Card** (§6.6) | Managers/CEO card auto-updates from team; no month typing for stewards | **Planned — next** |
| **9** | Steward vs executor UX in Plan setup | Clear “KPI steward” vs “cascade executors”; multi-steward per initiative | **Planned** |

---

## 8. Quick reference — decision tree at KPI setup

```
Who is involved on this KPI line?
│
├─ KPI stewards (outcome owners — card shows roll-up, no month typing)
│   └─ Set CorporateKpiResponsibleUser (parent) and/or
│       CorporateKpiInitiativeResponsibleUser (per initiative)
│       → auto-cascade assignment rows (§2.1)
│
├─ Executors (do the work — may be other departments)
│   └─ Cascade individuals on OWNING department DepartmentKPICascaded
│       Set reportingManagerUserId for people supervision
│
└─ How do executor actuals roll up?
    │
    ├─ Same organisational number for all?
    │   └─ SharedOutcome + one isProcessOwner (TC manager / SSOT)
    │
    ├─ Partitioned slices that must sum to parent?
    │   └─ DecomposedSum (validate target partition)
    │
    └─ Separate personal targets on same theme?
        └─ IndependentWeighted
```

---

## 9. Related files

| Area | Path |
|------|------|
| Process design | `Notes.md` |
| Roll-up | `apps/api/src/sharedKpiPerformance.ts`, `apps/api/src/scorecardGrid.ts` |
| Shared KPI policy | `apps/api/src/staffTierPolicy.ts`, `apps/api/src/sharedKpiReporting.ts` |
| Corporate KPI schema | `apps/api/prisma/schema.prisma` → `CorporateKPI`, `CorporateKpiResponsibleUser`, `CorporateKpiInitiativeResponsibleUser` |
| KPI steward auto-cascade | `apps/api/src/app.ts` → `syncCorporateKpiResponsibleUsers`, `ensureUserIndividualCascades`, `resolveDepartmentIdForUserCascade` |
| Manager workspace | `apps/api/src/app.ts` → `/api/manager/performance-overview` |
| Grid API | `apps/api/src/app.ts` → `/api/scorecards/grid` |
| Steward setup UI | `apps/web/src/app/(main)/corporate-scorecard/kpis/CorporateCardKpisClient.tsx` → `ResponsibleUsersEditor` |
| Individual Card (steward view planned) | `apps/web/src/app/(main)/individual-scorecard/page.tsx` |
| Standards TC steward | `apps/api/src/standardsKpi.ts` → `enrichInitiativeResponsibleUserIds`, `designateStandardsProcessOwnerForAssignment` |
| Process owner → co-assignee sync | `apps/api/src/sharedKpiPerformance.ts` → `syncSharedOutcomeMonthsToCoAssignees`, `apps/api/src/scorecardPatch.ts`, `apps/api/src/standardsSync.ts` |
| **PDF export (vector)** | `apps/web/src/lib/scorecardPdfGenerator.ts`, `scorecardPdfBuilder.ts` |

---

## 10. Standards development KPIs (special profile)

ARSO has **two linked corporate KPIs** with a **stage-based measure** that does not fit the default monthly Number/Percentage model. They use the **`SharedOutcome` archetype** extended with a **Technical Committee (TC) data steward** — the same SSOT pattern as financial canonical values and process-owner entry.

> **Implementation status:** Stage tables and TC sync are specified in `Notes.md` §8 (`IsStandardsDevelopment`, `TC`, `standards_project_progress`). Schema and UI are **planned** — this section is the target design for build.

### 10.0.1 Canonical model: TC name + stage split (agreed)

**Both standards KPIs aggregate by Technical Committee (TC) name.** Each standard project is tagged to exactly one TC. Totals are **sums across TCs** (and TCs roll up to sector / enterprise for TD views).

| KPI line | Stages included | What is counted | Roll-up |
|----------|-----------------|-----------------|---------|
| **i(a).** Develop standards… *(published)* | **Stage 7 only** | Published standards per TC | `SUM` by TC → sector → enterprise **i.** |
| **i(b).** Status of standards under development | **Stages 0–6 only** | Pipeline inventory per TC | `SUM` by TC → enterprise **i(b)** |

```text
StandardsProjectProgress (one row per standard / NWIP)
  tcId: TC 53 | TC 54 | TC 03 | …
  proceduralStage: 0–7
       │
       ├── stage 7  ──► i(a) actual for that TC  (published)
       └── stage 0–6 ──► i(b) actual for that TC  (under development)

Corporate / PC scorecard lines = views on these sums (filter by TC set), never separate spreadsheets.
```

#### Omit strategic-plan copy-paste i(a) lines

Many cards include an **i(a)** row that is a **verbatim paste** from the strategic plan or corporate Excel — long sector titles and **process bullets** (coordinate TC, monitor progress, facilitate meetings, …). **Do not model those as Number KPIs** in the standards register.

| Manual pattern | System treatment |
|----------------|------------------|
| **i(a).** Develop standards in [sector] + paragraph of **job duties** | **Omit** as count KPI · optional **qualitative / process** KPI or evidence checklist on PC card |
| **Status under ARSO/TC {n}** {name} | **Keep** — this is the real **i(b)** line for that TC (stages 0–6) |
| **i(a)** implied by published output | **Derived**: `COUNT(stage=7)` for that TC — no duplicate entry row titled like the strategic plan |

**Setup rule:** At Plan, create **one corporate cascade line per TC** (or per PC portfolio of TCs), not one row per strategic-plan sentence.

#### Document types inside i(b) (display only)

Within each TC’s i(b) total, users still **report** FDARS, DARS, CDs, WDs, NWIPs (and US/IS) for familiarity — but the **authoritative split is stage 0–6 vs 7**, not a separate KPI row per document type at corporate level. Document type is a **dimension on the project register**, not a substitute for TC + stage.

---

This subsection records **how users report today** (spreadsheet / manual BSC) and what the system must replace.

#### Two corporate lines (real structure)

| Field | **i. Develop standards in the following sectors** | **i(b). Status of standards under development** |
|-------|---------------------------------------------------|--------------------------------------------------|
| Weight | 5 | 6 |
| Measure | No. | No. |
| Parent target | **778** | **763** |
| Responsibility | TD — Reuben Gisore (and team on cards) | TD — Reuben Gisore |
| Role in model | **Outputs** — published ARS by sector/committee | **Pipeline** — documents under development by type |

#### i. — Initiatives = sectors & committees (published ARS)

Manual initiative targets (ARS published):

| Initiative (sector / committee) | Target (No.) |
|---------------------------------|-------------|
| Agriculture and Food Products | 176 |
| Building and Civil Engineering | 10 |
| Chemistry & Chemical Engineering | 7 |
| Textiles and Leather | 27 |
| Transport and Communication | 12 |
| Environmental Management | 17 |
| Energy and Natural Resources | 10 |
| Traditional and Complementary Medicine | 39 |
| HealthCare Technology | 24 |
| Services | 25 |
| Conformity Assessment Committee (ARSO/CACO) | 5 |
| Consumer Committee (ARSO/COCO) | 2 |
| **Sum of initiatives** | **354** |

Parent target **778** ≠ sum of initiatives **354** → typical manual inconsistency (strategic total vs FY slice vs incomplete initiative list). The system must **declare which layer is authoritative** and validate partitions (§13.4).

#### i(b). — Initiatives = pipeline document types (WIP)

Manual initiative targets (standards under development):

| Initiative (document type) | Target (No.) | Maps to ARSO pipeline |
|----------------------------|-------------|------------------------|
| FDARS | 111 | Final Draft ARS |
| DARS | 322 | Draft ARS |
| CD-ARS | 341 | Committee Draft ARS |
| WD-ARS | 64 | Working Draft ARS |
| NWIPs | 36 | New Work Item Proposals |
| **Sum of initiatives** | **874** | |

Parent target **763** < sum **874** → another manual inconsistency (double-counting, overlapping categories, or targets set in different planning rounds). **SSOT + unique project register** prevents this.

#### Programme-level reporting (IP1 / IP2 — PC example, Nadine Umutoni)

Corporate lines (TD / Reuben) roll up **enterprise totals**. **Programme coordinators (PC)** often hold **scoped** KPI lines on their own cards — same measure types, finer initiative breakdown, **multiple stewards**. The system must support **both without duplicate entry**.

| IP | Strategic link | KPI line | Wt | Target | Responsibility |
|----|----------------|----------|-----|--------|----------------|
| **IP1** | SO 1-1 (ToR 4.1.3) | **i(a).** Develop standards in Agriculture, Services and Transport and Communications sectors | 10 | **119** | PC — Nadine Umutoni |
| **IP2** | SO 1-1 | **i(b).** Status of standards under development | 10 | **179** | PC Nadine · TCC Emmanuel Kirwa · ICT Dan Kithome |

**Note:** **i(a)** is a **subset** corporate KPI (named sectors only), not the full enterprise **i.** line. Same SSOT register; PC sees filtered roll-up.

##### IP1 — i(a) published / sector outputs (initiatives reconcile ✓)

| Initiative | Target | Partner / channel |
|------------|--------|-------------------|
| Agriculture and Food Products (PTB) | 28 | PTB |
| Agriculture and Food Products (UNIDO) | 11 | UNIDO |
| Transport and Communications (PTB) | 69 | PTB |
| Transport and Communications (UNIDO) | 6 | UNIDO |
| Environmental Management (UNIDO) | 5 | UNIDO |
| **Sum** | **119** | = parent target |

This is the **desired pattern**: initiative targets **partition** the parent. System enforces `DecomposedSum` or explicit FY slice with validation.

##### IP2 — i(b) pipeline (granular by sector × partner × TC × doc type)

Manual narrative (abbreviated) — each bullet is a **count** the PC tracks:

| Scope | Counts reported |
|-------|----------------|
| Agriculture (PTB) | 15 FDARS (US), 1 FDARS (IS), 4 CDs (US) |
| Agriculture (AfDB) | 17 DARS (US), 5 CDs (US) |
| Agriculture (UNIDO) | 37 CDs |
| Chemistry (**TC 22**) | 10 DARS (IS), 25 DARS (US), 10 CDs (US), 20 WDs (US), 36 NWIPs |
| Automotive (PTB) | 6 CDs (US) |
| Transport Infrastructure (UNIDO) | 9 CDs (US) |
| Research Management (SAF) | 1 DARS |
| Services (SAF) | 2 DARS |

**Countable subtotal (approx.)** ≈ **198** vs parent target **179** → manual drift again.

**Non-count activities** also listed under IP2 initiatives (must **not** be typed as Number KPI actuals):

- Monitoring ARSO SharePoint for TC 06, 07, 12, 13, 14, 29, 59
- Donor reporting compliance
- Budget reallocation, status M&E reports

→ Model as **narrative / evidence milestones** or separate **process KPIs** (Percentage or checklist), not added to standards **No.** register.

##### Extra dimensions this example requires (beyond §10.0 TD view)

| Dimension | Example values | Stored on |
|-----------|----------------|-----------|
| **Reporting scope** | Enterprise `i.` / `i(b)` vs programme `i(a)` | `CorporateKPI` + link to parent corp line |
| **Sector** | Agriculture, Transport, Chemistry, Services | `StandardsProjectProgress.sectorId` |
| **Partner / donor** | PTB, UNIDO, AfDB, SAF | `fundingPartner` enum or FK |
| **Technical committee** | TC 22, TC 06, … | `TechnicalCommittee` FK |
| **Document type** | FDARS, DARS, CD, WD, NWIP | `documentType` (maps to i(b) buckets) |
| **Study status** | **US** (under study), **IS** (in study) — confirm ARSO glossary | `studyStatus` on project |
| **Data steward** | PC (Nadine), TCC (Emmanuel), ICT (Dan) | `isProcessOwner` **per scope** — see below |

##### Multiple stewards — who may enter what

IP2 lists **three** responsible names. SSOT still means **one official writer per scope**, not three people typing the same total.

| Scope | Suggested process owner | Others on card |
|-------|----------------------|----------------|
| Pipeline for TC 22 (Chemistry) | TCC or designated TC secretary | PC read-only roll-up; members contribution |
| Agriculture / Transport programme counts | **PC (Nadine)** | TCC / ICT validate evidence |
| SharePoint / donor / M&E items | **ICT or PC** on separate **non-count** KPI or narrative | Not in standards register |

```text
StandardsProjectProgress (one row per standard project)
  sector, partner, tcId, documentType, studyStatus, stage 0–7
       │
       ├── roll-up → IP2 i(b) for Nadine (filtered: her sectors/programme)
       ├── roll-up → enterprise i(b) for Reuben (TD)
       └── on publish → IP1 i(a) sector/partner line + enterprise i. sector line
```

**Rule:** PC enters projects in **their programme scope**; TD enterprise lines are **derived aggregates**, never re-keyed.

#### Programme-level reporting — Textiles & leather (IP1-x — PC Clementine)

**Preferred pattern:** **one i(b) KPI row per TC**; omit strategic-plan **i(a)** duty paragraphs as Number KPIs.

| IP | KPI line (manual title) | Wt | Target | System type | TC |
|----|-------------------------|-----|--------|-------------|-----|
| IP1 | i(a). Develop standards — Textiles and leather | 20 | 40 | **Omit as count** — 9 duty bullets only | — |
| IP1-1 | Status under ARSO/**TC 53** Textiles… | 4 | 11 | **i(b)** stages 0–6 | TC 53 |
| IP1-2 | Status under **TC 54** Leather… | 4 | 16 | **i(b)** | TC 54 |
| IP1-3 | Status under **TC 55** Footwear… | 4 | 13 | **i(b)** | TC 55 |
| IP1-4 | i(b). … under **PC 05** | 4 | 2 reports | **Milestone** (anthropometry study) | PC 05 |
| IP1-5 | i(b). … under **TC 03** | 2 | — | **i(b)** | TC 03 |
| IP1-6 | i(b). … under **TC 04** | 2 | — | **i(b)** | TC 04 |

**IP1 duties (not standards counts):** coordinate TC work plan, monitor deliverables, source materials, guide meetings, interpretation, stakeholders, expert payments, grant disbursements, weekly harmonisation reports.

**Pipeline counts (manual, for context):**

| TC | FDARS / FDRS | DARS | CDs | WDs | Manual sum |
|----|--------------|------|-----|-----|------------|
| TC 53 | 13 FDARS | 13 | 14 | 6 | 46 |
| TC 54 | — | 2 | 9 | 8 | 19 |
| TC 55 | — | 10 | 6 | — | 16 |
| TC 03 | 3 (US) | 42 (US) | 5 (US) | 11 (US) | 61 |
| TC 04 | 9 FDRS | 10 (US) | 25 (US) | 16 (US) | 60 |

**i(a) for each TC** = count at **stage 7** only (derived when projects publish). **i(b)** = stages **0–6** (one total per TC; doc types are UI breakdown).

```text
TC 53 → i(b) row (wt 4) ← SUM(stage 0–6)
      → i(a) published ← COUNT(stage 7)
(same for TC 54, 55, 03, 04)
IP1 strategic paste → qualitative / process KPI only
IP1-4 → 2 reports milestone (KNBS study), not standards register
```

---

#### Document types vs stages (both KPIs use TC name)

1. **Primary aggregation:** **TC name** — sum projects per TC (§10.0.1).
2. **Stage split:** **0–6 → i(b)** · **7 → i(a)** — authoritative for which KPI line gets the count.
3. **Document type** (FDARS, DARS, CD, WD, NWIP, US/IS) — **display / filter** in the Manage standards modal, not a separate corporate KPI row per type.

When a project publishes: stage **6 → 7** ⇒ leaves TC **i(b)** total, joins TC **i(a)** total.

#### Manual fragmentation — challenges users reported

| Challenge | What goes wrong manually | SSOT fix |
|-----------|--------------------------|----------|
| **Multiple reporters** | TC members or PC/TCC/ICT each type a number on their card | **One writer per scope** (`isProcessOwner` on programme line or TC); others read-only + contribution |
| **Enterprise vs programme double entry** | Nadine types 119; Reuben re-types agriculture total | Programme lines = **filtered roll-up** from same register; TD is **KPI steward** with read-only roll-up (§2.1, §6.6) — never re-keys |
| **Two KPIs, same work** | Same standard counted in i(b) and i. | Stage transition rule: publish removes from pipeline, adds to sector on i. |
| **Initiative sums ≠ parent** | 354 vs 778; 874 vs 763 | Partition validation at Plan; FY slice wizard; block save if out of tolerance |
| **Sector vs TC overlap** | Agriculture TC vs Agriculture sector line confusion | `TechnicalCommittee` entity linked to sector initiative; projects tagged once |
| **Period drift** | Counts from different months combined | Fiscal year + `asOf` date on pipeline snapshot |
| **No audit trail** | “Who changed 322 DARS?” | `StandardsProjectProgress` + `StandardsStageEvent` + `AuditLog` |
| **Non-standard bullets in i(b)** | SharePoint, donor reports mixed with FDARS counts | **Count** vs **milestone** KPI types; only counts in `StandardsProjectProgress` |
| **Strategic-plan i(a) paste** | Clementine IP1 duty list under i(a) | **Omit** as Number KPI; use TC i(a) = stage 7 sum only |
| **US / IS variants** | FDARS (US) vs (IS) on same TC line | `studyStatus` on project row; still one register entry per standard |

#### SSOT target state (one picture)

```text
StandardsProjectProgress  ← ONE register per standard project (tcId + stage 0–7)
    │
    ├── Clementine (PC) → Manage standards modal per TC 53/54/55/03/04
    ├── Nadine (PC) → modal filtered to her TC / programme set
    ├── Reuben (TD) → enterprise totals = Σ all TC i(b) and Σ all TC i(a)  [steward roll-up — no manual entry]
    │
    ├──► i(b) per TC = COUNT(stage 0–6)     [IP1-1, IP1-2, …]
    ├──► i(a) per TC = COUNT(stage 7)       [published — derived, no duty-list row]
    ├──► Enterprise i. / i(b) = sum across TCs
    │
    └──► sync read-only → assignees; doc-type breakdown in modal only
```

**Training message:** *“Enter each standard once, tagged to a TC and stage. i(b) is stages 0–6; i(a) is stage 7 published. Sum by TC name. Do not re-type strategic-plan paragraphs as numbers.”*

---

### 10.1 The two corporate KPIs (TC roll-up)

**Canonical rule (§10.0.1):** initiatives at corporate level are **TC names** (TC 53, TC 54, …). **i(a)** = stage **7** per TC summed; **i(b)** = stages **0–6** per TC summed. Sector / enterprise totals (Reuben TD view) are **sums of TC lines**, not separate manual entry.

Legacy Excel sometimes shows **sector** or **document-type** columns (FDARS, DARS, …) — those are **report dimensions** inside each TC’s i(b) line, not a replacement for TC + stage.

| KPI line | Stages | Aggregation | Example manual title |
|----------|--------|-------------|----------------------|
| **i(a).** / enterprise **i.** (published) | **7** | `SUM` published per TC → sector | *(derived — omit strategic-plan duty rows)* |
| **i(b).** (under development) | **0–6** | `SUM` pipeline per TC | Status under ARSO/**TC 53** … |

| Corporate KPI | Purpose | Initiatives (target system) | Stages |
|---------------|---------|----------------------------|--------|
| **i. / i(a).** Develop standards… | Published standards | **One initiative per TC** (or sector = sum of TCs) | **7** only |
| **i(b).** Status under development | Pipeline WIP | **One KPI row per TC** (Clementine IP1-1…IP1-6 pattern) | **0–6** only |

**Relationship:**

```
Per TC (e.g. TC 53 Textiles):
├── i(b) line  → COUNT(projects where stage ∈ {0,1,2,3,4,5,6})
│                 (FDARS/DARS/CD/WD/NWIP shown as breakdown in modal UI)
└── i(a) line  → COUNT(projects where stage = 7)  [published]

Enterprise i(b) (target 763) = Σ i(b) across all TCs
Enterprise i.   (target 778) = Σ i(a) across all TCs / sectors

On publish: project stage 6 → 7  ⇒  decrements TC i(b), increments TC i(a)
```

**Do not create:** extra **i(a)** corporate rows that only restate strategic-plan wording without TC linkage (Clementine IP1 pattern — §10.0).

### 10.2 Stage definitions (0–7) — drives i(a) vs i(b) split

| Stage | Name | Counted on **i(b)**? | Counted on **i(a)**? |
|-------|------|------------------------|----------------------|
| **0** | Preliminary | Yes | No |
| **1** | Proposal | Yes | No |
| **2** | Preparatory | Yes | No |
| **3** | Committee | Yes | No |
| **4** | Enquiry | Yes | No |
| **5** | Ballot | Yes | No |
| **6** | Approval | Yes | No |
| **7** | Published Standard | **No** — leaves pipeline | **Yes** — only stage on i(a) |

Stage workflow detail:

| Stage | Description |
|-------|-------------|
| **0** | Preliminary — initial assessment of need and scope |
| **1** | Proposal — formal proposal and regional relevance |
| **2** | Preparatory — initial working draft |
| **3** | Committee — TC review and consensus |
| **4** | Enquiry — public consultation |
| **5** | Ballot — member-country voting |
| **6** | Approval — final TC approval before publication |
| **7** | Published — distribution to public (**i(a)** only) |

### 10.3 Multi-year strategic targets split by fiscal year

Standards projects run **3 months to 24 months**. Strategic-plan targets span multiple fiscal years.

| Layer | Rule |
|-------|------|
| **Strategic period** (e.g. 5 years) | Total agreed target per deliverable / sector (planning reference) |
| **Corporate KPI per fiscal year** | `targetOutput` = **this year's slice** of the strategic target (not the full multi-year total) |
| **Initiative targets** | Partition the FY corporate target across deliverables or stages |
| **Carry-over** | Standards still in stages 0–6 at FY end remain in pipeline; FY target for **published (Stage 7)** counts only what publishes **in that FY** |

**Example:** Strategic plan agrees 20 ARS over 2 years → FY1 corporate target = 8, FY2 = 12. i(b) pipeline tracks work-in-progress; i. counts ARS **completed** each FY.

### 10.4 Technical Committee (TC) — one manager, many assignees

Harmonisation work involves **many employees** on the same TC KPI line, but **only one TC manager** may update performance.

| Role | On individual card | Can edit official counts? |
|------|-------------------|---------------------------|
| TC members (employees) | KPI visible for accountability / contribution | **No** — read-only synced outcome |
| **TC manager** | Same KPI line; `isProcessOwner = true` | **Yes** — sole SSOT writer |
| Reporting manager (may be in another dept) | Reviews **people** (evidence, contribution) | No — does not edit TC counts |

**Configuration per TC line:**

```text
aggregationMode     = SharedOutcome
isStandardsKpi      = true
technicalCommittee  = TC code (e.g. TC 123)
tcManagerUserId     = single user (process owner)
```

**Sync behaviour** (from `Notes.md` §8):

1. TC manager updates `standards_project_progress` rows (per stage / deliverable).
2. System aggregates stage values into monthly series.
3. Writes to TC manager's scorecard; **syncs read-only** to all other assignees on same `TC` + fiscal year + corporate KPI.
4. Department and corporate roll-up read **one** SSOT — never sum across assignees.

This is the standards equivalent of `useCanonicalFinancialValues` + `FinancialKPIValue`.

### 10.5 Measure model for standards (not plain months)

Standards KPIs need a **stage register** in addition to (or instead of) naive Month1–12 entry:

| Data | Stored in | Used for |
|------|-----------|----------|
| Per-project / per-standard stage counts | `standards_project_progress` (planned) | Pipeline dashboard, stage funnel |
| Aggregated monthly actuals | Derived → scorecard months | BSC achievement % and weighted score |
| Published count (Stage 7) | Parent KPI i. initiatives | Deliverable attainment vs FY target |

**Suggested `standards_project_progress` fields:**

- `technicalCommittee`, `corporateKpiId`, `fiscalYearId`
- `stage` (0–7) or `deliverableType` (ARS, FDARS, …)
- `projectRef`, `title`, `enteredAt`, `publishedAt` (nullable)
- `monthlyCounts` or event log for when items advance stages

### 10.6 Roll-up rules (standards-specific)

| KPI | `aggregationMode` | Corporate / dept roll-up |
|-----|-----------------|--------------------------|
| i. Develop standards | `SharedOutcome` per deliverable initiative; parent sums **published** child initiatives | Sum deliverable actuals where each deliverable is a distinct count type |
| i(b). Under development | `SharedOutcome` per TC | Per stage: count of standards **currently in** that stage (snapshot or period-end) |
| Both | TC manager SSOT | Never sum individuals — read TC manager / canonical progress table |

**Stage transition rule:** When a standard reaches **Stage 7 (Published)**:

1. Remove (or close) from i(b) pipeline counts for stages 0–6.
2. Increment appropriate deliverable on **i.** (e.g. ARS count).
3. Sync all affected assignees and dashboards.

### 10.7 Standards development dashboard (required)

A dedicated **Standards Pipeline** view (executive + TC managers):

| Panel | Content |
|-------|---------|
| **Funnel** | Count per stage 0–6 (i(b)), plus Stage 7 published (i.) |
| **By TC** | Pipeline and published totals per technical committee |
| **By deliverable** | ARS / FDARS / … actual vs FY target (i.) |
| **By sector** | If initiatives map to sectors |
| **Aging** | Standards stuck in a stage beyond policy threshold |
| **FY progress** | Cumulative published this FY vs FY target; link to strategic-period total |
| **SSOT audit** | Last updated by TC manager, sync status to assignees |

Drill-down: Corporate i. or i(b) line → TC → stage → project list → evidence.

### 10.8 Assignment at setup (Plan)

1. Create corporate KPI **i.** with deliverable initiatives (ARS, etc.); set FY `targetOutput` slice.
2. Create corporate KPI **i(b).** with stage 0–6 initiatives; pipeline targets optional (capacity / WIP limits).
3. Per TC: cascade to department → assign **all TC members** + designate **one TC manager** (`isProcessOwner`).
4. Set `aggregationMode = SharedOutcome`, `isStandardsKpi = true`, `technicalCommittee` code.
5. Split multi-year strategic targets into **per-FY** corporate targets during annual planning.

### 10.9 Decision tree — standards vs generic shared KPI

```
Is this a standards development / TC harmonisation KPI?
│
├─ NO → use generic archetype decision tree (§8)
│
└─ YES
    ├─ Measuring completed deliverables (ARS, published standards)?
    │   └─ Corporate KPI i. — initiatives = deliverables; Stage 7 counts here
    │
    ├─ Measuring work-in-progress through stages 0–6?
    │   └─ Corporate KPI i(b). — initiatives = stages 0–6
    │
    └─ Multiple assignees on same TC?
        └─ SharedOutcome + TC manager as sole isProcessOwner + sync to members
```

### 10.10 Implementation additions (extends §6)

**Schema (planned):**

```prisma
enum StandardsStage {
  Preliminary          // 0
  Proposal             // 1
  Preparatory          // 2
  Committee            // 3
  Enquiry              // 4
  Ballot               // 5
  Approval             // 6
  PublishedStandard    // 7 — parent KPI i. only
}

model CorporateKPI {
  isStandardsKpi      Boolean @default(false)
  technicalCommittee  String? // TC code when standards KPI
  standardsKpiKind    StandardsKpiKind? // SectorDeliverables | PipelineStatus
}

enum StandardsKpiKind {
  SectorDeliverables   // i. / i(a) — published outputs
  PipelineStatus       // i(b) — under development
}

enum StandardsStudyStatus {
  UnderStudy   // US — confirm ARSO glossary
  InStudy      // IS
}

enum FundingPartner {
  PTB
  UNIDO
  AfDB
  SAF
  Internal
  Other
}

model CorporateKPI {
  isStandardsKpi       Boolean @default(false)
  standardsKpiKind     StandardsKpiKind?
  parentCorporateKpiId String?  // i(a) programme line → rolls into enterprise i.
  programmeScope       String?  // e.g. "Agriculture, Services, Transport"
}

model StandardsProjectProgress {
  id                   String @id @default(cuid())
  projectRef           String  // unique standard / NWIP identifier
  fiscalYearId         String
  sectorId             String?
  technicalCommitteeId String?
  fundingPartner       FundingPartner?
  documentType         String   // FDARS, DARS, CD, WD, NWIP
  studyStatus          StandardsStudyStatus?
  proceduralStage      StandardsStage  // 0–7
  title                String?
  publishedAt          DateTime?
  enteredByUserId      String   // process owner who last updated
  // Roll-ups are computed views — not stored separately per KPI line
  @@unique([projectRef, fiscalYearId])
}
```

**API / UI:**

- **TC standards entry in My workspace (`/staff`)** — primary surface; see §12.1 (modal, not a separate silo).
- Optional read-only **Standards pipeline** page (`/standards/pipeline`) for exec dashboard funnel.
- Auto-sync to member scorecards (read-only months).
- `/api/reports/standards-pipeline` for dashboard panels in §10.7.
- Fiscal-year target split wizard on corporate KPI setup.

**Tests:**

- TC manager updates stage → all members show same rolled months; corporate roll-up equals SSOT, not N × members.
- Stage 6 → 7 transition increments i. deliverable and removes from i(b) pipeline.
- FY target slice: published count respects FY boundary dates.

---

## 12. TC standards entry in My workspace (modal)

TC managers should **not** need a separate hidden route. Standards entry lives inside **My workspace** (`/staff`) — the same place employees use for monthly updates — with role-gated actions.

### 12.1 UX pattern

| User | On a standards KPI row in `/staff` |
|------|--------------------------------------|
| **TC manager** (`isProcessOwner`) | Row shows **“Manage standards”** button → opens `StandardsEntryModal` |
| **TC member** (assignee, not owner) | Months **read-only**; **“Add contribution”** → evidence/narrative modal (existing `EvidenceModal`) |
| **Manager** (reporting line, elevated view) | Read-only outcome + link to member’s contribution reviews |

### 12.2 `StandardsEntryModal` (new component)

Reuse the same pattern as `EvidenceModal` on `staff/page.tsx` — local state, fiscal year context, refresh grid on close.

**Modal sections:**

1. **Header** — KPI title, TC code, fiscal year, `SharedOutcome` / SSOT badge.
2. **Pipeline (i(b))** — stages 0–6: add/move projects, stage counts for this period.
3. **Deliverables (i.)** — ARS / etc.: published (Stage 7) counts vs FY target slice.
4. **Audit strip** — “Last updated by {name} at {time} · syncs to {n} assignees”.
5. **Actions** — Save (atomic API) · Cancel.

**Row affordances on the grid:**

```text
[Standards KPI row]
  TC manager:  [Manage standards]  [Evidence]
  TC member:   (read-only months)  [My contribution]
```

### 12.3 API (modal backend)

Single write endpoint — avoid N parallel scorecard PATCHes from the client:

```http
PUT /api/standards/tc-lines/:departmentKpiId/progress
```

Body: stage movements, deliverable counts, fiscal year id.

Server in **one transaction**:

1. Validate caller is `isProcessOwner` for that line (or SystemAdmin).
2. Upsert `StandardsProjectProgress` (SSOT — §13.2).
3. Derive aggregated months for the KPI line.
4. Update process-owner scorecard months + recalculate metrics.
5. Sync read-only months to all other assignees on same `departmentKpiId` + fiscal year.
6. If Stage 6 → 7 transition: update parent KPI i. deliverable counts.
7. Notify TC members (`StandardsProgressSynced` — §12.4).
8. Write audit log.

Members never POST month values for shared standards lines; they only POST contribution evidence.

### 12.4 Notifications (standards)

| Type | Recipient | Deep link |
|------|-----------|-----------|
| `StandardsProgressUpdated` | TC members on line | `/staff` (row highlighted) |
| `StandardsPublished` | TC manager, exec | `/standards/pipeline` or corp performance tab |
| `StandardsSyncFailed` | TC manager, admin | Modal retry with error detail |

### 12.5 Why modal vs separate page

- TC managers are also employees — one **Do** workspace reduces training friction.
- Same grid context: see personal weights, neighbouring KPIs, submission status.
- Members see immediately when manager saves (toast + read-only refresh).
- Executive pipeline dashboard remains aggregate; detail entry stays in workspace.

---

## 13. Database migrations — normalization, integrity, phases

Migrations should be **small, reversible, and ordered**. Goal: **one SSOT per fact**, fewer duplicated writes, safe concurrent saves.

### 13.1 Current redundancy (to address)

| Issue | Today | Target |
|-------|--------|--------|
| Shared KPI actuals | Copied into every assignee’s `month1`–`month12` | SSOT table + optional cached copy on scorecard |
| `targetOutput` / `weight` | On `IndividualKPICascaded` **and** `IndividualScorecardSelfAssessment` | Assignment is source of truth; scorecard snapshots at init / cascade change only |
| Standards counts | Not in schema yet | `StandardsProjectProgress` + derived months (mirror `FinancialKPIValue`) |
| Financial actuals | `FinancialKPIValue` ✓ | Keep; extend pattern for standards |
| Moderated vs self months | 24+ float columns per scorecard | Acceptable for reporting speed; **writes** go through single recalc path |
| TC code | Planned string on KPI | `TechnicalCommittee` entity + FK |

### 13.2 Target SSOT model (normalized core)

```text
CorporateKPI (definition, aggregationMode, isStandardsKpi)
    │
    ├── FinancialKPIValue          [corporateKpiId, month] UNIQUE  ← financial SSOT
    │
    ├── StandardsProjectProgress   [departmentKpiId, projectRef, stage, …]  ← standards SSOT
    │
    └── DepartmentKPICascaded
            └── IndividualKPICascaded (weight, target, isProcessOwner, reviewingManagerUserId)
                    └── IndividualScorecardSelfAssessment
                            ├── month* / moderatedMonth*  ← derived cache for grid & PDF
                            ├── version (optimistic lock)
                            └── status (workflow)
```

**Rule:** Roll-up and dashboards read **SSOT or process-owner cache**, not sum of all assignee caches.

### 13.3 Migration phases

#### Migration A — `aggregationMode` + reporting line (low risk)

```sql
-- Prisma: KpiAggregationMode enum on CorporateKPI
-- User.reportingManagerUserId (nullable FK → User)
-- IndividualKPICascaded.reviewingManagerUserId (nullable FK → User)
-- Backfill: useCanonicalFinancialValues = true → aggregationMode = SharedOutcome
```

#### Migration B — Optimistic concurrency (race fix)

```sql
ALTER TABLE "IndividualScorecardSelfAssessment"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
```

API: `PATCH /api/scorecards/:id/months` requires `If-Match: W/"{version}"` or body `{ version }`; reject with **409 Conflict** if stale.

#### Migration C — `TechnicalCommittee` + standards SSOT

```sql
-- TechnicalCommittee (id, code, name, tcManagerUserId optional)
-- CorporateKPI: isStandardsKpi, standardsKpiKind, technicalCommitteeId
-- StandardsProjectProgress (see §10.10)
-- StandardsStageEvent (optional audit: project moved from stage X to Y at timestamp)
```

Backfill: create TC rows from existing initiative metadata; set one `isProcessOwner` per TC line.

#### Migration D — Scorecard weight/target denormalization cleanup (careful)

1. Add DB trigger or app rule: on assignment weight/target change → update linked scorecard **only if status = Draft**.
2. Long-term: drop duplicate columns from scorecard **or** rename to `snapshotWeight` / `snapshotTarget` to make intent explicit.

#### Migration E — Indexes for hot paths

```sql
CREATE INDEX ON "IndividualKPICascaded" ("departmentKpiId", "fiscalYearId", "isActive");
CREATE INDEX ON "IndividualKPICascaded" ("userId", "fiscalYearId", "isActive");
CREATE INDEX ON "IndividualScorecardSelfAssessment" ("status");
CREATE INDEX ON "User" ("reportingManagerUserId");
CREATE INDEX ON "StandardsProjectProgress" ("departmentKpiId", "fiscalYearId", "stage");
```

### 13.4 Data integrity constraints (apply in migrations)

| Constraint | Purpose |
|------------|---------|
| `@@unique([departmentKpiId, userId, fiscalYearId])` | Already on assignments — keep |
| Partial unique: one `isProcessOwner = true` per `departmentKpiId` + FY where `aggregationMode = SharedOutcome` | One SSOT writer (enforce in app + DB partial index where supported) |
| `FinancialKPIValue @@unique([corporateKpiId, month])` | Already — keep |
| `StandardsProjectProgress @@unique([departmentKpiId, projectRef, fiscalYearId])` | No duplicate projects |
| FK `onDelete: Restrict` on fiscal year when scorecards exist | Prevent orphan performance data |
| Check: `month` between 1 and 12 on financial / standards period fields | Valid calendar |
| `User.reportingManagerUserId` ≠ `User.id` | No self-manager |

### 13.5 Reliability rules

1. **Immutability after lock** — `Locked` scorecards: DB + API reject writes (already partial).
2. **Status transitions** — only via defined edges (`Draft` → `Submitted` → …); never skip in one hop without role.
3. **Audit every SSOT write** — `AuditLog` for standards sync, financial publish, moderation.
4. **Idempotent sync** — TC `PUT` with same payload twice = same end state (use upsert keys).
5. **Reconciliation job** (nightly) — compare assignee cached months to SSOT; flag drift for admin.

---

## 14. Concurrency — avoiding race conditions on save

### 14.1 Known race today

`PATCH /api/scorecards/:id/months` flow:

1. `findUnique` (read)
2. merge months in memory
3. `recalculateScorecardRow` → `findUnique` again → `update`

Two tabs or auto-save + manual save can **lost-update** each other. TC sync to many scorecards without a transaction can leave **partial sync**.

### 14.2 Required patterns

| Pattern | Where |
|---------|--------|
| **`prisma.$transaction`** | TC standards save, moderation batch, cascade materialization |
| **Optimistic locking** (`version` column) | Individual month PATCH, narrative PATCH |
| **`SELECT … FOR UPDATE`** | Serialize TC sync for one `departmentKpiId` |
| **Single SSOT write** | TC manager writes `StandardsProjectProgress` once; fan-out to scorecards inside same transaction |
| **Client debounce** | `staff/page.tsx` save timers — keep; add version conflict toast + reload |
| **Idempotency-Key header** | Optional on PUT standards progress for double-click safety |

### 14.3 Example: safe month PATCH (target)

```typescript
await prisma.$transaction(async (tx) => {
  const row = await tx.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId }
  });
  if (!row || row.version !== clientVersion) throw new ConflictError();
  if (row.status === "Locked") throw new LockedError();
  // merge months, recalc metrics
  return tx.individualScorecardSelfAssessment.update({
    where: { id: scorecardId, version: clientVersion },
    data: { ...metrics, version: { increment: 1 } }
  });
});
```

### 14.4 Example: safe TC standards save (target)

```typescript
await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT id FROM "DepartmentKPICascaded" WHERE id = ${id} FOR UPDATE`;
  // upsert StandardsProjectProgress rows
  // recompute derived months
  // update owner scorecard + sync assignees in same tx
});
```

### 14.5 Frontend coordination

- Grid load returns `version` per scorecard row.
- PATCH sends `version`; on **409** show “Updated elsewhere — reload?” and refresh row.
- `StandardsEntryModal`: disable Save while in flight; single PUT, no per-month PATCH loop.
- After TC save, server returns `{ syncedScorecardIds, version }` for grid patch.

---

## 15. Other database considerations

| Topic | Recommendation |
|-------|----------------|
| **Connection pooling** | PgBouncer / Prisma pool limits in production; avoid long transactions |
| **Read replicas** | Dashboard/report queries read-only; writes always primary |
| **Soft delete** | `User.isActive`, `IndividualKPICascaded.isActive` ✓ — extend to assignments instead of hard delete where history matters |
| **Partitioning** (future) | `AuditLog`, `AppNotification` by `createdAt` if volume grows |
| **JSON columns** | Prefer typed tables for standards stages; use JSON only for `AuditLog` before/after |
| **Enum migrations** | Add `KpiAggregationMode`, `StandardsKpiKind`, `StandardsStage` via Prisma migrate; never raw manual enum drift |
| **Backup / PITR** | Point-in-time recovery before each migration phase |
| **Migration testing** | `prisma migrate deploy` on staging copy of prod; run parity tests on roll-up totals |
| **Formula version** | Optional `calculationVersion` on scorecard row when formulas change — aids audit |
| **Check constraints** | PostgreSQL CHECK for `weight` 0–100, `targetOutput >= 0` |
| **Notification dedup** | Unique partial index on `(userId, type, scorecardId, createdAt::date)` for noisy events (optional) |

---

## 16. Frontend & notifications roadmap (summary)

Full page-by-page UI plan for next sessions (PDCA-aligned). TC standards uses **§12 modal** inside `/staff` rather than a standalone Do route.

| Session | Focus |
|---------|--------|
| **S1** | Plan \| Performance tabs; corp/dept performance grids |
| **S2** | PDCA personalised queue; page headers; shell badges |
| **S3** | Manager team scope; cross-dept badges |
| **S4** | Notifications filters + standards sync types |
| **S5** | Dashboard cascade health + roll-up explainer |
| **S6** | `StandardsEntryModal` in `/staff` + `PUT` transactional API (§12–14) |
| **S7** | Shared KPI contributor UI (read-only outcome + evidence) |
| **S8** | PDF: corp/dept/standards/moderated builders; thin margin preset (§18) |

**Nav change:** drop separate “TC standards entry” sidebar item; add in-app discoverability via row button + PDCA Do queue (“You have 1 TC line to update”).

---

## 18. PDF generation and printing (vector tables — not screenshots)

Official scorecard PDFs are **generated from structured data in code**, not by capturing HTML screenshots (`html2canvas`, browser “Print to PDF” of the live grid, or DOM snapshots). Tables use **jsPDF + jspdf-autotable** with **landscape A4**, **thin margins**, and **`overflow: linebreak`** so long objectives and responsibility text wrap inside cells.

### 18.1 Architecture (three layers)

```text
Page (Export PDF button)
    │
    ▼
scorecardPdfBuilder.ts     ← maps API grid / assignments → PdfTableSection[] + weight summary
    │
    ▼
scorecardPdfGenerator.ts   ← jsPDF landscape + autoTable (vector text & grid lines)
    │
    ▼
  *.pdf download (client-side)
```

| File | Role |
|------|------|
| `apps/web/src/lib/scorecardPdfGenerator.ts` | **Core engine** — `downloadScorecardPdf()`: A4 landscape, headers, metadata block, autotable per BSC quadrant, signatures, page footers |
| `apps/web/src/lib/scorecardPdfBuilder.ts` | **Data adapters** — `buildStaffScorecardPdfSections`, `buildIndividualCardPdfSections`, `downloadStaffScorecardPdf`, `downloadIndividualCardPdf` |
| `apps/web/src/lib/scorecardPdfExport.tsx` | **UI** — `ScorecardPdfExportButton` (loading state, `data-no-print`) |
| `apps/web/src/lib/scorecardPrintHeader.tsx` | **Screen + metadata type** — `ScorecardPrintMetadata`; optional `print:block` header on page (browser print fallback only) |

**Dependencies:** `jspdf`, `jspdf-autotable` (see `apps/web/src/types/jspdf-autotable.d.ts`).

**Explicitly not used for export:** `html2canvas`, `puppeteer`, canvas snapshots, or photographing the on-screen table.

### 18.2 Where users export PDFs today

| Page | Route | Export function | Content |
|------|-------|-----------------|---------|
| **Individual workspace** | `/staff` | `downloadStaffScorecardPdf` | Performance grid by perspective (individual / department / corporate tab), selected quarter |
| **Individual card (Plan)** | `/individual-scorecard` | `downloadIndividualCardPdf` | Assignment lines, weights, objectives, signatures |

**Not yet implemented (planned):**

| Page | Planned export |
|------|----------------|
| `/staff/check` | Moderated scorecard PDF (same engine, moderated columns) |
| Corporate / Department performance tabs | Enterprise roll-up PDF |
| `/standards/pipeline` | TC stage funnel + project register PDF |
| `/manager` | Team summary PDF |

All future exports should call the **same** `downloadScorecardPdf()` engine — new builders only, no new snapshot libraries.

### 18.3 Layout standards (current + target)

| Setting | Current (`scorecardPdfGenerator.ts`) | Policy |
|---------|--------------------------------------|--------|
| Orientation | `new jsPDF({ orientation: "landscape", format: "a4" })` | **Always landscape** for scorecard tables |
| Horizontal margin | `PDF_MARGIN_X = 8` mm | **Thin margins** (8 mm; may tighten to 5–6 mm if board requests) |
| Table width | `pageWidth - 2 × PDF_MARGIN_X` | Full printable width |
| Cell wrap | `overflow: "linebreak"`, `valign: "top"` on all body cells | **Required** for strategic/specific objective and responsibility columns |
| Line weight | `lineWidth: 0.1`, grid theme | Thin borders |
| Font size | 6–7 pt auto-reduced when column count > 14 | Keeps 12 month columns readable |
| Column widths | `buildColumnStyles()` — strategic/specific columns absorb extra width | Long text wraps in objective columns |
| Page breaks | `rowPageBreak: "auto"`, `showHead: "everyPage"` | Headers repeat; rows never clipped mid-cell without wrap |
| Signatures | Vector block + embedded PNG/JPEG data URL | Not a screenshot of the sign pad |

### 18.4 Data flow (staff export example)

1. User clicks **Export PDF** on `/staff` (`ScorecardPdfExportButton`).
2. `handleExportPdf` → `downloadStaffScorecardPdf({ grid, metadata, performanceTab, fiscalYear })`.
3. `buildStaffScorecardPdfSections` groups `grid.rows` by BSC perspective; builds headers via `performanceHeaders(tab)` (Q1–Q4, all months, or cumulative).
4. Each row → `cells: string[]` (trimmed; empty → `"—"`); parent KPI rows `emphasis: true` (bold fill).
5. `compactPdfSections` shortens cell text only where needed for layout — **not** image compression.
6. `downloadScorecardPdf` draws ARSO header, metadata, weight summary, then one **autoTable** per perspective.

Individual card export follows the same path via `buildIndividualCardPdfSections` (assignment-based rows, tier weight summary).

### 18.5 Browser print vs PDF export

| Method | Use |
|--------|-----|
| **Export PDF** (button) | **Official** artefact — vector tables, consistent margins, filename download |
| **Browser Print** (`Ctrl+P`) | Optional; `ScorecardPrintHeader` has `print:block` for a simple header — **not** the primary deliverable |

Train users: *“Use **Export PDF** for submissions and records; do not use screen capture or Print Screen.”*

### 18.6 Planned improvements (Act / reporting phase)

1. **Shared `PdfExportToolbar`** component on every scorecard view (staff, check, corp/dept performance, standards).
2. **Moderated PDF** — duplicate builder with moderated month columns and “Moderated official” watermark.
3. **Standards pipeline PDF** — TC rows from `StandardsProjectProgress` (stage 0–6 / 7 columns per §10.0.1).
4. **Margin preset** — `thin` (6 mm) / `standard` (8 mm) in generator constants only; no per-user hack.
5. **Server-side PDF** (optional later) — `POST /api/reports/scorecard-pdf` for email attachments; still jsPDF or PDFKit tables, **never** headless Chrome screenshots.
6. **Unit tests** — snapshot PDF text extraction or row-count assertions on `buildStaffScorecardPdfSections`.

### 18.7 Related files

| Path | Note |
|------|------|
| `apps/web/src/lib/scorecardPdfGenerator.ts` | Change margins, fonts, table styles here |
| `apps/web/src/lib/scorecardPdfBuilder.ts` | Add corp/dept/standards section builders here |
| `apps/web/src/app/(main)/staff/page.tsx` | Staff export wiring |
| `apps/web/src/app/(main)/individual-scorecard/page.tsx` | Individual card export wiring |

---

## 17. Open decisions (confirm before build)

1. **Default `aggregationMode` for migrated KPIs** — recommend `IndependentWeighted` + manual classification workshop for shared Number lines.
2. **Exactly one process owner required** for `SharedOutcome` — enforce at assignment or allow interim "unassigned"?
3. **CEO / SystemAdmin** — always org-wide, or also have a reporting line for their own team?
4. **Contribution scoring** — implement full 40/40/20 split now, or phase 2 after outcome accuracy is fixed?
5. **Standards stage counts** — snapshot (standards in stage at month-end) vs cumulative movements (entered stage this month)?
6. **i(b) targets** — set WIP limits per stage, or pipeline KPI is tracking-only with targets only on i. deliverables?
7. **TC manager** — always `isProcessOwner`, or separate `tcManagerUserId` on `TechnicalCommittee` entity?
8. **Scorecard `version` conflict UX** — auto-reload vs merge non-conflicting months?
9. **Denormalized months on assignees** — keep as cache forever vs eventual view-only read from SSOT?
10. **PDF horizontal margin** — 6 mm (thinner) vs 8 mm (current) after physical printer proof?

---

*Last updated: June 2026 — cascade architecture, standards TC model, migrations, DB concurrency, vector PDF specification (§18).*
