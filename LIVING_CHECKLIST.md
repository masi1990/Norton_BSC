# PMS-BSC living checklist

Derived only from `apps/api/src/app.ts` and `apps/api/prisma/schema.prisma`. Update this file when routes or models change.

**Last reviewed:** 2026-05-11

## Legend

| Symbol | Meaning |
| --- | --- |
| ✅ | Present in `schema.prisma` or registered as an HTTP route with intended behavior |
| 🟡 | Present but partial, stubbed, or behavior differs materially from long-form product specs |
| ❌ | Not in schema / no matching route in `app.ts` |

---

## 1) Prisma models and enums

All of the following exist in `apps/api/prisma/schema.prisma` (✅).

### Enums

| Enum | Status |
| --- | :---: |
| `Measure` | ✅ |
| `BalancedScorecardPerspective` | ✅ |
| `ScorecardStatus` | ✅ |
| `ReminderDigestMode` | ✅ |
| `ReminderFrequency` | ✅ |
| `ReminderDeliveryStatus` | ✅ |
| `StaffScorecardTier` | ✅ |
| `KpiApplicabilityScope` | ✅ |

### Models

| Model | Status | Typical API touchpoints |
| --- | :---: | --- |
| `Role` | ✅ | `/api/ref/roles`, `/api/auth/login` |
| `User` | ✅ | Auth, refs, assignments |
| `Department` | ✅ | `/api/ref/departments`, cascade |
| `FiscalYear` | ✅ | `/api/ref/fiscal-years`, KPIs |
| `StrategicPeriod` | ✅ | `/api/ref/strategic-periods`, goals |
| `Goal` | ✅ | `/api/ref/goals` |
| `StrategicObjective` | ✅ | `/api/ref/strategic-objectives` |
| `StrategicOutcome` | ✅ | `/api/ref/strategic-outcomes` |
| `KeyStrategicAction` | ✅ | `/api/ref/key-strategic-actions` |
| `StrategicKPI` | ✅ | `/api/ref/strategic-kpis` |
| `CorporateKPI` | ✅ | `/api/kpis/corporate` |
| `CorporateKpiInitiative` | ✅ | `/api/kpis/corporate/:id/initiatives` |
| `CorporateKpiRisk` | ✅ | `/api/kpis/corporate/:id/risks` |
| `CorporateKpiResponsibleUser` | ✅ | Corporate KPI payloads |
| `CorporateKpiApplicableDepartment` | ✅ | Applicability / cascade |
| `FinancialKPIValue` | ✅ | `/api/kpis/corporate/:id/financial-values` |
| `DepartmentKPICascaded` | ✅ | `/api/kpis/cascade/departments`, expand |
| `IndividualKPICascaded` | ✅ | `/api/kpis/cascade/individuals`, assignments |
| `IndividualScorecardSelfAssessment` | ✅ | `/api/scorecards/*`, moderation |
| `AuditLog` | ✅ | `writeAudit` on mutating routes |
| `EvidenceArtifact` | ✅ | `/api/scorecards/:id/evidence` |
| `EvidenceNarrative` | ✅ | `/api/scorecards/:id/narrative` |
| `ReminderPreference` | ✅ | `/api/reminders/preferences/me` |
| `ReminderSchedule` | ✅ | Upserted from preferences PUT |
| `ReminderDispatchLog` | ✅ | Test-email + future dispatch |

### Schema gaps (named in `implementationPlan.md` / roadmap docs, not in Prisma)

| Planned artifact | Status | Notes |
| --- | :---: | --- |
| `ModerationRecord` (separate table) | ❌ | Moderation is status + `AuditLog`; no isolated moderation row store |
| `KRIConfig` / risk-gate policy tables | ❌ | Bands derived in code (`calculation.ts` helpers), not persisted config |
| `BiasAuditMetric` | ❌ | No dedicated model |
| `FinancialAllocationRule` | ❌ | — |
| `FinancialReconciliationRun` | ❌ | — |
| Versioned KPI dictionary / formula policy tables | ❌ | Formulas live in `calculation.ts` |

---

## 2) HTTP routes (`apps/api/src/app.ts`)

Routes are ✅ if registered. Notes column captures 🟡 where relevant.

| Method | Path | Status | Primary models / notes |
| --- | --- | :---: | --- |
| GET | `/health` | ✅ | — |
| POST | `/api/auth/login` | ✅ | `User`, `Role` |
| GET | `/api/auth/me` | ✅ | `User`, `Role` |
| POST | `/api/ref/roles` | ✅ | `Role` |
| PATCH | `/api/ref/roles/:id` | ✅ | `Role` |
| DELETE | `/api/ref/roles/:id` | ✅ | `Role` |
| POST | `/api/ref/users` | ✅ | `User`, `Role` |
| PATCH | `/api/ref/users/:id` | ✅ | `User` |
| DELETE | `/api/ref/users/:id` | ✅ | `User` |
| GET | `/api/ref/roles` | ✅ | `Role` |
| GET | `/api/ref/users` | ✅ | `User` |
| GET | `/api/ref/user-options` | ✅ | `User` |
| GET | `/api/users/:id/scorecard-weight-budget` | ✅ | `IndividualKPICascaded`, `CorporateKPI` |
| GET | `/api/ref/departments` | ✅ | `Department` |
| GET | `/api/ref/fiscal-years` | ✅ | `FiscalYear`, `StrategicPeriod` |
| GET | `/api/ref/strategic-periods` | ✅ | `StrategicPeriod` |
| GET | `/api/ref/active-context` | ✅ | `FiscalYear`, `StrategicPeriod` |
| POST | `/api/ref/departments` | ✅ | `Department` |
| PATCH | `/api/ref/departments/:id` | ✅ | `Department` |
| DELETE | `/api/ref/departments/:id` | ✅ | `Department` |
| PATCH | `/api/ref/users/:id/role` | ✅ | `User`, `Role` |
| POST | `/api/ref/fiscal-years` | ✅ | `FiscalYear`, `StrategicPeriod` |
| PATCH | `/api/ref/fiscal-years/:id` | ✅ | `FiscalYear` |
| DELETE | `/api/ref/fiscal-years/:id` | ✅ | `FiscalYear` |
| POST | `/api/ref/strategic-periods` | ✅ | `StrategicPeriod` |
| PATCH | `/api/ref/strategic-periods/:id` | ✅ | `StrategicPeriod` |
| DELETE | `/api/ref/strategic-periods/:id` | ✅ | `StrategicPeriod` |
| GET | `/api/ref/goals` | ✅ | `Goal` |
| POST | `/api/ref/goals` | ✅ | `Goal` |
| PATCH | `/api/ref/goals/:id` | ✅ | `Goal` |
| DELETE | `/api/ref/goals/:id` | ✅ | `Goal` |
| GET | `/api/ref/strategic-objectives` | ✅ | `StrategicObjective` |
| POST | `/api/ref/strategic-objectives` | ✅ | `StrategicObjective` |
| PATCH | `/api/ref/strategic-objectives/:id` | ✅ | `StrategicObjective` |
| DELETE | `/api/ref/strategic-objectives/:id` | ✅ | `StrategicObjective` |
| GET | `/api/ref/strategic-outcomes` | ✅ | `StrategicOutcome` |
| POST | `/api/ref/strategic-outcomes` | ✅ | `StrategicOutcome` |
| PATCH | `/api/ref/strategic-outcomes/:id` | ✅ | `StrategicOutcome` |
| DELETE | `/api/ref/strategic-outcomes/:id` | ✅ | `StrategicOutcome` |
| GET | `/api/ref/key-strategic-actions` | ✅ | `KeyStrategicAction` |
| POST | `/api/ref/key-strategic-actions` | ✅ | `KeyStrategicAction` |
| PATCH | `/api/ref/key-strategic-actions/:id` | ✅ | `KeyStrategicAction` |
| DELETE | `/api/ref/key-strategic-actions/:id` | ✅ | `KeyStrategicAction` |
| GET | `/api/ref/strategic-kpis` | ✅ | `StrategicKPI` |
| POST | `/api/ref/strategic-kpis` | ✅ | `StrategicKPI`, `CorporateKPI` |
| PATCH | `/api/ref/strategic-kpis/:id` | ✅ | `StrategicKPI` |
| DELETE | `/api/ref/strategic-kpis/:id` | ✅ | `StrategicKPI` |
| POST | `/api/kpis/corporate` | ✅ | `CorporateKPI`, links |
| GET | `/api/kpis/corporate` | ✅ | `CorporateKPI` |
| GET | `/api/kpis/corporate/applicable-department/:departmentId` | ✅ | `CorporateKPI`, applicability |
| POST | `/api/kpis/corporate/:id/expand-departments` | ✅ | `DepartmentKPICascaded` |
| GET | `/api/kpis/corporate/:id/financial-values` | ✅ | `FinancialKPIValue` |
| PUT | `/api/kpis/corporate/:id/financial-values` | ✅ | `FinancialKPIValue`, `AuditLog` |
| GET | `/api/kpis/corporate/:id/initiatives` | ✅ | `CorporateKpiInitiative` |
| POST | `/api/kpis/corporate/:id/initiatives` | ✅ | `CorporateKpiInitiative` |
| PATCH | `/api/kpis/corporate/:id/initiatives/:initiativeId` | ✅ | `CorporateKpiInitiative` |
| DELETE | `/api/kpis/corporate/:id/initiatives/:initiativeId` | ✅ | `CorporateKpiInitiative` |
| GET | `/api/kpis/corporate/:id/risks` | ✅ | `CorporateKpiRisk` |
| POST | `/api/kpis/corporate/:id/risks` | ✅ | `CorporateKpiRisk` |
| PATCH | `/api/kpis/corporate/:id/risks/:riskId` | ✅ | `CorporateKpiRisk` |
| DELETE | `/api/kpis/corporate/:id/risks/:riskId` | ✅ | `CorporateKpiRisk` |
| PATCH | `/api/kpis/corporate/:id` | ✅ | `CorporateKPI` |
| DELETE | `/api/kpis/corporate/:id` | ✅ | `CorporateKPI` |
| POST | `/api/kpis/cascade/departments` | ✅ | `DepartmentKPICascaded` |
| POST | `/api/kpis/cascade/individuals` | ✅ | `IndividualKPICascaded`, `IndividualScorecardSelfAssessment` |
| PATCH | `/api/kpis/assignments/individuals/:id` | ✅ | `IndividualKPICascaded`, scorecard sync |
| PATCH | `/api/scorecards/:id/months` | ✅ | `IndividualScorecardSelfAssessment`; recompute + transition to `Submitted` |
| GET | `/api/scorecards/me` | ✅ | `IndividualScorecardSelfAssessment` |
| GET | `/api/scorecards/:id` | ✅ | Scorecard + `FinancialKPIValue` meta |
| POST | `/api/scorecards/:id/narrative` | ✅ | `EvidenceNarrative` |
| POST | `/api/scorecards/:id/evidence` | ✅ | `EvidenceArtifact` |
| GET | `/api/scorecards/:id/evidence` | ✅ | `EvidenceArtifact`, `EvidenceNarrative` |
| POST | `/api/moderation/:scorecardId/preliminary` | 🟡 | Audits recommendation; does not persist moderated month columns (none in schema) |
| POST | `/api/moderation/:scorecardId/finalize` | ✅ | `IndividualScorecardSelfAssessment.status` |
| GET | `/api/manager/queue` | ✅ | `Submitted` scorecards |
| GET | `/api/moderation/queue` | ✅ | `Submitted` / `Moderated` scorecards |
| GET | `/api/risk/overlays` | 🟡 | Derived overlays; no `KRIConfig` store |
| GET | `/api/reports/executive-dashboard` | ✅ | Aggregates on `IndividualScorecardSelfAssessment` |
| GET | `/api/reports/strategy-dashboard` | ✅ | Strategy hierarchy + scorecards |
| GET | `/api/reports/variance` | ✅ | Reporting slice |
| GET | `/api/reports/bias-audit` | 🟡 | Endpoint exists; depth depends on reporting helpers |
| GET | `/api/reminders/preferences/me` | ✅ | `ReminderPreference` |
| PUT | `/api/reminders/preferences/me` | ✅ | `ReminderPreference`, `ReminderSchedule` |
| POST | `/api/reminders/preferences/me/test-email` | 🟡 | Writes `ReminderDispatchLog`; no outbound mail integration in route |

**Route count:** 84 registered handlers (including duplicates on separate lines for nested middleware patterns).

---

## 3) Representative gaps vs `implementationPlan.md` API outline

These appear in the written plan but have **no** matching route in `app.ts` (❌).

| Planned endpoint (from docs) | Status |
| --- | :---: |
| `POST /api/moderation/bulk-calibration` | ❌ |
| `POST /api/risk/kri-config` | ❌ |
| `POST /api/risk/gates` | ❌ |
| `POST /api/finance/kpi-values/import` | ❌ (financial upsert is `PUT /api/kpis/corporate/:id/financial-values`) |
| `POST /api/finance/allocation-rules` | ❌ |
| `POST /api/finance/reconciliation/run` | ❌ |
| `GET /api/finance/reconciliation/:runId` | ❌ |
| `GET /api/reminders/templates` | ❌ |

---

## 4) How to refresh this document

1. Routes: search `apps/api/src/app.ts` for `app.get(`, `app.post(`, `app.patch(`, `app.put(`, `app.delete(` and reconcile multi-line registrations (path on the line below `app.<verb>`).
2. Models: read `apps/api/prisma/schema.prisma` for `model ` and `enum ` declarations.
3. Update **Last reviewed** when you sync.

Non-goals for this file: frontend routes (`apps/web`), CI configuration, and infrastructure not reflected in the two source files above.
