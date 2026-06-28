# KPI Owner, Assignees & Supervisor — Simple Design

**Date:** 2026-06-23  
**Status:** Draft — awaiting review  
**Scope:** Corporate KPI form, cascade, Individual Card, Manager workspace

---

## 1. The simple model — three roles per KPI line

| Role | How many | Enters performance? | What they see |
|------|----------|---------------------|---------------|
| **Owner** | **1** | **Yes** — only official monthly entry | Editable row on Individual Card |
| **Assignee** | 0+ | No (read-only / evidence only on shared lines) | Their row; months sync from owner |
| **Supervisor** | 0–1 | No | **Auto roll-up** on their Individual Card + **Manager workspace** for this KPI's team |

One person per line. Owner types the number. Assignees contribute. Supervisor's card updates when the team updates — without re-typing.

**Defaults:** If supervisor is blank → use the **owner's line manager** (`User.reportingManagerUserId`).

**Rule:** Owner and supervisor cannot be the same person on one line (owner already enters data; supervisor watches roll-up — pick one mode).

Matrix edge case (different reviewer than supervisor): keep existing per-assignment `reviewingManagerUserId` — out of scope for v1.

---

## 2. What changes in the UI

### Corporate KPI form (step 5 — replace "Line owners")

Three pickers:

1. **KPI owner** — single, required  
2. **Assignees** — multi, optional  
3. **Supervisor** — single, optional (defaults to owner's manager)

Same three pickers per **initiative** in step 6. Standards KPIs: TC manager pre-fills as owner.

### Individual Card

| Who | Months |
|-----|--------|
| Owner | Editable |
| Assignee | Read-only (synced from owner on shared KPIs) |
| Supervisor | Read-only roll-up badge: *"Updates from team"* |

### Manager workspace

- **Add / remove assignee** on KPIs they supervise  
- Changes **sync back** to the corporate KPI assignee list  
- Cannot change owner (corporate form only)

---

## 3. Schema — minimal

Add to `CorporateKPI` and `CorporateKpiInitiative`:

```prisma
ownerUserId      String?
owner            User?   @relation("KpiOwner", ...)
supervisorUserId String?
supervisor       User?   @relation("KpiSupervisor", ...)
```

Assignees: reuse join table, add one column:

```prisma
model CorporateKpiResponsibleUser {
  corporateKpiId String
  userId         String
  isAssignee     Boolean @default(true)  // false = legacy row being migrated away
  ...
}
```

(Same pattern on `CorporateKpiInitiativeResponsibleUser` for initiative assignees.)

**No new enum. No `assignmentRole` on individual rows.** Use existing fields:

- `isProcessOwner = true` → owner  
- `userId === supervisorUserId` → rollup display (not in roll-up sum)  
- everyone else on the line → assignee  

---

## 4. API

### Corporate KPI create/update

```typescript
ownerUserId: string          // required
assigneeUserIds: string[]    // optional
supervisorUserId?: string | null
```

Deprecate flat `responsibleUserIds` (map first user → owner, manager → supervisor, rest → assignees on migrate).

### Manager add/remove assignee

```
POST   /api/manager/kpi-lines/:departmentKpiId/assignees   { userId, fiscalYearId }
DELETE /api/manager/kpi-lines/:departmentKpiId/assignees/:userId
```

Both update corporate assignee join rows **and** materialize/deactivate individual assignments.

### Roll-up rule (unchanged logic, one filter)

```
sum inputs  = owner + assignees
supervisor  = read-only display from same roll-up (excluded from sum)
```

---

## 5. Migration

1. Add `ownerUserId`, `supervisorUserId` columns.  
2. Per existing KPI: `isProcessOwner` user → owner; first Manager+ in old `responsibleUsers` → supervisor; others → assignees.  
3. Single old responsible user → owner; supervisor = their reporting manager.

---

## 6. Build order (2 PRs)

| PR | Contents |
|----|----------|
| **1** | Schema, migration, API (corporate + cascade + roll-up filter + manager assignee endpoints) |
| **2** | Corporate form (3 pickers), Individual Card rollup for supervisor, Manager "add assignee" UI |

---

## 7. Confirmed decisions

| Decision | Answer |
|----------|--------|
| Manager-added assignees sync to corporate form | **Yes** |
| Owner = supervisor on same line | **No** |
| Supervisor separate from owner's line manager | **Optional override** — default is owner's manager |
| Manager can change owner | **No** — corporate form only |

---

## Approval

Confirm this simplified spec to proceed with implementation.
