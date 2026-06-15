# PMS-BSC Detailed Implementation Plan

This implementation plan translates the approved PMS-BSC architecture into a practical delivery roadmap for engineering, product, and governance teams.

Scope includes:
- complete backend and frontend delivery
- KPI top-down cascade and moderated bottom-up roll-up
- evidence-based and risk-based performance controls
- CIA-aligned security model
- bias-resistant moderation and calculation controls
- user-configurable email reminders portal
- quantitative-only KPI model (all KPIs measurable by numeric definitions)
- financial KPI single-source-of-truth controls for shared project teams

## 1) Implementation Objectives

1. Build a reliable strategy-to-performance platform aligned with Norton-Kaplan Balanced Scorecard logic.
2. Ensure fair and auditable performance scoring through evidence and moderation workflows.
3. Enable risk-aware decision-making by linking KPIs to KRIs and risk gates.
4. Provide executive-grade dashboards for high-level decisions.
5. Deliver a user-friendly Tailwind UI experience for all roles.
6. Add a self-service reminder portal where users can configure customizable email reminders.

## 2) Delivery Principles

- One source of truth for KPI definitions and formulas.
- Moderated data is the only data allowed for upward reporting.
- Shared KPI fairness through contribution-aware scoring.
- Secure by design (confidentiality, integrity, availability).
- Configurable policy, not hardcoded exceptions.
- API-first and event-driven architecture for consistency and scale.
- All KPIs must be quantitative and measurable (no purely qualitative KPI scoring).
- Financial KPI values must come from a controlled system-of-record, never manual duplicates across users.

## 3) Workstreams and Owners

- Product and Governance:
  - KPI dictionary, evidence policy, risk policy, moderation policy
- Backend Engineering:
  - services, APIs, calculations, workflows, events, reporting models
- Frontend Engineering:
  - role portals, forms, moderation UX, executive analytics UX
- Data and Analytics:
  - reporting models, roll-ups, trend and risk visualizations
- Security and Compliance:
  - RBAC, encryption, auditability, DR controls
- QA and UAT:
  - parity tests, role-based tests, end-to-end workflows

## 4) System Modules (Target Architecture)

### 4.1 Backend Modules

1. `auth-rbac-service`
2. `kpi-definition-service`
3. `cascade-service`
4. `scorecard-service`
5. `calculation-engine`
6. `moderation-service`
7. `risk-kri-service`
8. `evidence-service`
9. `reporting-analytics-service`
10. `notification-reminder-service`
11. `audit-compliance-service`
12. `realtime-events-service`

### 4.2 Frontend Portals

1. Staff portal
2. Manager portal
3. Moderation portal
4. Executive portal
5. Admin portal
6. Reminder preferences portal (new)

## 5) End-to-End Data Flow (Implementation Contract)

### 5.1 Top-Down KPI Cascade

1. Create corporate KPI in `corporatekpi`.
2. Cascade to departments -> `departmentkpicascaded`.
3. Assign to individuals -> `individualkpicascaded`.
4. Initialize scorecards -> `individualscorecard_selfassessment`.

### 5.2 Individual Performance and Evidence Flow

1. User submits monthly values and narrative.
2. User uploads/selects evidence attachments and metadata.
3. System validates policy requirements and state transitions.
4. Calculation engine computes achievement and weighted outputs.

### 5.3 Moderation and Upward Roll-Up

1. Manager sets preliminary assessment.
2. Moderation panel calibrates and finalizes moderated values.
3. Outliers, overrides, and rationale are logged.
4. Only moderated values roll up to parent/department/corporate summaries.
5. Variance and risk overlays are computed for executive dashboards.

### 5.4 Reporting and Decision Consumption

1. Reporting service builds role-specific views.
2. Executive dashboards display moderated attainment, risk, variance, and confidence indicators.
3. Audit service preserves complete history for compliance and review.

## 6) Backend Detailed Plan

## 6.1 Domain Model and Key Entities

Core entities:
- `CorporateKPI`
- `DepartmentKPICascaded`
- `IndividualKPICascaded`
- `IndividualScorecard`
- `ModerationRecord`
- `EvidenceArtifact`
- `EvidenceNarrative`
- `KRIConfig`
- `RiskGatePolicy`
- `BiasAuditMetric`
- `ReminderPreference`
- `ReminderSchedule`
- `ReminderDispatchLog`
- `AuditLog`
- `FinancialKPIValue` (canonical imported financial value by project/month)
- `FinancialAllocationRule` (approved share model for team-level allocation)
- `FinancialReconciliationRun` (monthly reconciliation and certification log)

New reminder entities:
- `ReminderPreference`
  - userId
  - channel (`email`)
  - enabled
  - timezone
  - language
  - digestMode (`single`, `daily_digest`, `weekly_digest`)
- `ReminderSchedule`
  - frequency (`daily`, `weekly`, `monthly`, `custom`)
  - triggerType (`missing_entry`, `pending_review`, `due_soon`, `overdue`)
  - triggerOffsetDays
  - sendTimeLocal
  - templateId
- `ReminderDispatchLog`
  - recipient
  - trigger
  - renderedTemplateVersion
  - deliveryStatus
  - sentAt

## 6.2 API Design (Representative Endpoints)

KPI and cascade:
- `POST /api/kpis/corporate`
- `POST /api/kpis/cascade/departments`
- `POST /api/kpis/cascade/individuals`

Scorecard and evidence:
- `PATCH /api/scorecards/{id}/months`
- `POST /api/scorecards/{id}/narrative`
- `POST /api/scorecards/{id}/evidence`
- `GET /api/scorecards/{id}/evidence`

Moderation:
- `POST /api/moderation/{scorecardId}/preliminary`
- `POST /api/moderation/{scorecardId}/finalize`
- `POST /api/moderation/bulk-calibration`

Risk and KRI:
- `POST /api/risk/kri-config`
- `POST /api/risk/gates`
- `GET /api/risk/overlays`

Reports:
- `GET /api/reports/executive-dashboard`
- `GET /api/reports/variance`
- `GET /api/reports/bias-audit`

Reminder portal:
- `GET /api/reminders/preferences/me`
- `PUT /api/reminders/preferences/me`
- `POST /api/reminders/preferences/me/test-email`
- `GET /api/reminders/templates`

Financial KPI source-of-truth:
- `POST /api/finance/kpi-values/import`
- `GET /api/finance/kpi-values/{projectId}`
- `POST /api/finance/allocation-rules`
- `POST /api/finance/reconciliation/run`
- `GET /api/finance/reconciliation/{runId}`

## 6.3 Calculation Engine Instructions

### 6.3.1 Canonical Performance Formula Policy (Required)

Use one centralized formula engine for all workflows (self-assessment, manager view, moderation, reporting, and parent roll-up).  
No endpoint is allowed to implement private formula variants.

Core input fields:
- monthly values:
  - normal path: `Month1` to `Month12`
  - moderation path: `ModeratedMonth1` to `ModeratedMonth12`
- `TargetOutput` (target)
- `Weight` (or `ModeratedWeight` in moderation path)
- `Measure` (`Percentage`, `Number`, `Currency`)

Quarter month groups:
- `Q1 = Month1 + Month2 + Month3`
- `Q2 = Month4 + Month5 + Month6`
- `Q3 = Month7 + Month8 + Month9`
- `Q4 = Month10 + Month11 + Month12`

Quarter total (`QTotal`) rule:
- if `Measure = Percentage`:
  - `QTotal = average(non-zero monthly values in quarter)`
- if `Measure = Number` or `Currency`:
  - `QTotal = sum(monthly values in quarter)`

Achievement percent:
- `PercentAchieveQ = (QTotal / TargetOutput) * 100` (if `TargetOutput != 0`, else `0`)

Cumulative total and cumulative achievement:
- `CumulativeTotal` uses the same measure rule (average for percentage, sum for number/currency) over cumulative period
- `PercentAchieveCumulative = (CumulativeTotal / TargetOutpuft) * 100` (if `TargetOutput != 0`, else `0`)

Weighted score:
- `WeightedScoreQ = (PercentAchieveQ * EffectiveWeight) / 100`
- `WeightedScoreCumulative = (PercentAchieveCumulative * EffectiveWeight) / 100`
- `EffectiveWeight = ModeratedWeight` in moderation path, otherwise `Weight`

### 6.3.2 Overachievement and Capping Policy

To remove ambiguity and endpoint drift, enforce one explicit policy flag:
- `allowOverachievement` (default recommended: `true`)

Behavior:
- if `allowOverachievement = true`, `PercentAchieve` is uncapped
- if `allowOverachievement = false`, cap `PercentAchieve` at `100`

This flag must be applied consistently in all services and saved in audit records with `formulaVersion`.

### 6.3.3 Canonical KRI Policy (Unified)

Current system had multiple KRI logics; standardize to one canonical output model:

Primary KRI band logic (default):
- `Green` if `PercentAchieve >= 80`
- `Yellow` if `PercentAchieve >= 50` and `< 80`
- `Red` if `PercentAchieve < 50`

Optional proximity warning (secondary signal, not replacement):
- `TargetProximityWarning = true` if `QTotal < 0.9 * TargetOutput`

Implementation rule:
- API responses should return:
  - `kriBand` (Green/Yellow/Red)
  - `targetProximityWarning` (true/false)
- reporting must treat `kriBand` as the canonical risk color and proximity as an early-warning attribute.

### 6.3.4 Shared KPI Calculation Rule

For shared KPIs, enforce contribution-aware formula:
- `FinalSharedKpiScore = (SharedOutcome * W1) + (IndividualContribution * W2) + (CollaborationBehavior * W3)`

Recommended default weights:
- `W1 = 0.40`
- `W2 = 0.40`
- `W3 = 0.20`

Apply moderation adjustment and risk gates after the base score is computed.

### 6.3.5 Engine Controls and Test Requirements

1. Centralize all formulas in one module.
2. Version all policies (`formulaVersion`, `kriVersion`, `allowOverachievement`).
3. Persist both raw and moderated values; upward roll-up uses moderated values only.
4. Add parity tests across all endpoints that call calculations.
5. Add regression test matrix:
   - all measure types
   - target equals zero
   - mixed zero/non-zero percentage months
   - capped vs uncapped achievement
   - all KRI band boundaries (49.99, 50, 79.99, 80)
6. Add audit log fields for calculation context:
   - source endpoint
   - formula version
   - policy flags used
   - timestamp and actor

### 6.3.6 Quantitative-Only KPI Policy (Mandatory)

All KPIs in this PMS-BSC implementation are numeric and measurable.

Allowed KPI types:
- percentage KPIs (example: `% customer satisfaction`)
- count KPIs (example: `number of successful complaints resolved`)
- currency KPIs (example: project budget utilization amount)
- ratio/index KPIs (stored as numeric values with defined denominator)

Mandatory metadata for every KPI:
- `unitOfMeasure` (`%`, `count`, `currency`, `ratio`)
- `numeratorDefinition`
- `denominatorDefinition` (required for percentage/ratio KPIs)
- `dataSourceSystem`
- `collectionFrequency`
- `ownerRole`
- `roundingPolicy`

Prohibited:
- purely narrative KPI scoring without numeric computation
- manual point assignment without source metric

### 6.3.7 Financial KPI Canonical Model (Project Money Utilization)

Use this model when multiple team members share one project financial KPI:

1. Single source of truth value:
   - monthly financial value is imported from finance system (ERP/accounting), not keyed by each team member
   - stored once in `FinancialKPIValue` by `projectId`, fiscal year, and month
2. Controlled publication:
   - finance owner publishes a certified month-close value
   - once published, value is read-only for all downstream scorecards
3. Shared scorecard consumption:
   - all linked users read the same canonical financial monthly value
   - no user can overwrite canonical finance values in personal scorecards
4. Contribution separation:
   - team members are differentiated using contribution and collaboration components, not by altering financial actuals
5. Reconciliation:
   - monthly reconciliation compares dashboard financial totals to ERP totals
   - mismatch creates blocking alert and prevents final approval

Canonical utilization formulas:
- `UtilizationAmountQ = sum(MonthValuesInQuarter)` for currency KPI
- `UtilizationPercentQ = (UtilizationAmountQ / ApprovedBudgetQ) * 100` (if budget not zero, else 0)
- `VarianceAmountQ = ApprovedBudgetQ - UtilizationAmountQ`
- `VariancePercentQ = (VarianceAmountQ / ApprovedBudgetQ) * 100` (if budget not zero, else 0)

Governance controls for financial KPI integrity:
- only finance-integrator role can import/update certified values
- role-level read-only lock after month close
- dual approval for adjustment after close (Finance + PMChampion or CEO)
- immutable audit for every import, adjustment, and approval

## 6.4 Moderation Engine Instructions

1. Restrict moderation actions by role (`PMChampion`, `CEO`, `SystemAdmin`).
2. Require moderation rationale on changes.
3. Add outlier detection rules:
   - z-score or percentile based
   - evidence confidence mismatch checks
4. Support bulk calibration with traceable adjustments.
5. Lock approved records against unauthorized edits.

## 6.5 Evidence Service Instructions

1. Support file uploads to secure object storage.
2. Store attachment metadata and hash digest for integrity.
3. Require narrative template fields:
   - summary
   - blockers
   - corrective action
   - timeline
4. Add verification checklist fields:
   - valid
   - complete
   - timely
   - independent
5. Set `EvidenceConfidence` based on policy and reviewer input.

## 6.6 Reminder Service Instructions (New Portal Capability)

1. Build scheduler-backed reminder system:
   - cron or queue-driven schedules
   - timezone-aware delivery
2. Provide user-level customization:
   - frequency
   - trigger type
   - preferred send time
   - content style (short/standard/detailed)
3. Add organization guardrails:
   - max sends per day
   - quiet hours policy
   - unsubscribe and opt-back controls
4. Add email templating:
   - dynamic fields (KPI name, due date, pending action)
   - localization support
5. Add test send endpoint and delivery logs.
6. Add fallback retry policy for transient failures.

## 6.7 Security and CIA Instructions

Confidentiality:
- implement RBAC and least privilege
- encrypt evidence and scorecard data at rest and in transit
- redact sensitive fields in logs and exports

Integrity:
- immutable audit logs for all score changes and approvals
- hash verification for uploaded evidence
- state machine enforcement for workflow transitions

Availability:
- resilient queue processing for calculations and reminders
- read replicas/materialized views for analytics
- backup, point-in-time restore, and failover drills

## 7) Frontend Detailed Plan (Tailwind UI)

## 7.1 Portal-by-Portal Build Instructions

### A) Staff Portal

Features:
- assigned KPI list and monthly input
- evidence upload and narrative form
- self-assessment progress tracker
- reminder preferences quick access
- for shared financial KPIs: read-only financial actuals with visible source stamp (`ERP imported`, timestamp, certifier)

UI components:
- Tailwind cards for KPI tiles
- table grid for Month1-Month12
- side panel for evidence and narrative
- status badges for workflow state

### B) Manager Portal

Features:
- team scorecard view
- evidence review checklist
- preliminary evaluation form
- pending moderation queue

UI components:
- sortable/filterable data tables
- compare view (self vs manager)
- action drawer for comments and recommended adjustments

### C) Moderation Portal

Features:
- calibration workspace
- outlier queue and rationale capture
- bulk moderation tools
- fairness indicators
- financial KPI reconciliation status panel (pass/fail with mismatch details)

UI components:
- split-pane comparison
- outlier badges
- modal for override reasons
- timeline audit panel

### D) Executive Portal

Features:
- moderated KPI dashboard
- variance, trend, and risk overlays
- strategic theme rollups
- evidence confidence and bias monitoring indicators

UI components:
- KPI cards
- line/bar trend charts
- variance heatmaps
- risk status matrix

### E) Admin Portal

Features:
- KPI dictionary and formula policy management
- role management
- reminder template and policy setup
- system health and audit reports
- financial source mapping and reconciliation configuration

### F) Reminder Preferences Portal (New)

Features:
- enable/disable reminders
- choose trigger types:
  - missing monthly update
  - pending manager review
  - moderation pending
  - due soon
  - overdue
- select frequency and send time
- choose email template style
- send test reminder

UI components:
- toggle switches
- frequency dropdowns
- timezone picker
- preview panel for email template
- delivery history list

## 7.2 Frontend Validation and UX Guardrails

- block submission if required evidence fields are missing
- clearly separate raw/preliminary/moderated values
- show formula explanation tooltip for transparency
- show risk gate and cap reasons when applied
- prevent unauthorized actions by role and state

## 8) Consistency, Quality, and Testing Plan

## 8.1 Test Layers

1. Unit tests:
   - calculation formulas
   - reminder scheduling logic
2. Integration tests:
   - cascade flow
   - moderation flow
   - risk gate application
3. End-to-end tests:
   - staff -> manager -> moderation -> executive roll-up
4. Security tests:
   - RBAC enforcement
   - data exposure checks
5. Performance tests:
   - large-scale roll-up and reporting
   - reminder batch sends

## 8.2 Data Quality Controls

- completeness checks for monthly entries
- anomaly checks for sudden spikes/drops
- stale evidence checks
- parity checks for formula consistency across APIs
- finance-to-scorecard reconciliation checks for all currency utilization KPIs
- duplicate-source protection (prevent multiple conflicting imports for same project/month)

## 9) Rollout Plan and Milestones

### Phase 1 (Weeks 1-4): Foundation
- finalize policies (KPI, evidence, risk, moderation, reminders)
- establish core schema and services
- build calculation engine skeleton

### Phase 2 (Weeks 5-10): Core Build
- implement KPI cascade and scorecard workflows
- implement evidence/narrative capture
- implement manager and moderation flows
- implement reminder preferences portal and email dispatch

### Phase 3 (Weeks 11-14): Reporting and Hardening
- executive dashboards and variance/risk reports
- bias auditing indicators
- CIA controls, audit trails, and DR readiness

### Phase 4 (Weeks 15-18): Pilot and Scale
- pilot with selected departments
- tune formulas, thresholds, reminder usability
- scale rollout organization-wide

## 10) RACI (Execution Governance)

- Product Owner:
  - policy decisions, acceptance criteria, business prioritization
- Engineering Lead:
  - architecture quality, delivery sequencing, code standards
- Data/Analytics Lead:
  - reporting correctness, roll-up validity, dashboard trust
- Security Lead:
  - CIA controls, auditability, compliance posture
- HR/Performance Governance:
  - moderation policy and fairness controls
- PMO:
  - timeline tracking, risk tracking, rollout coordination

## 11) Key Risks and Mitigations

1. Formula inconsistency across endpoints
   - mitigation: central calculation engine + parity tests
2. Bias in manager scoring
   - mitigation: moderated calibration + bias dashboards
3. Low quality evidence submissions
   - mitigation: mandatory template + confidence scoring
4. Reminder fatigue
   - mitigation: user customization + quiet hours + digest mode
5. Security exposure in reports
   - mitigation: role-filtered data views and redaction policy
6. Inconsistent financial KPI reporting across team members
   - mitigation: canonical finance source table + read-only propagation + monthly reconciliation gate

## 12) Definition of Done

The implementation is complete when:
- top-down cascade and bottom-up moderated roll-up are fully functional
- shared KPI scoring fairness model is active
- evidence and narrative workflows are enforceable and auditable
- risk/KRI integration and gate logic are operational
- reminder preferences portal and customizable email reminders are live
- executive dashboards show moderated, risk-aware, bias-monitored performance
- CIA controls are validated in testing and pilot

## 13) Immediate Next Build Actions

1. Freeze v1 policies:
   - formula rules
   - evidence checklist
   - risk gate rules
   - reminder governance rules
2. Create technical design documents:
   - API contracts
   - DB migrations
   - frontend route map
3. Start sprint plan:
   - Sprint 1: schema + auth + KPI definitions
   - Sprint 2: cascade + scorecard + evidence
   - Sprint 3: moderation + roll-up + reminders
   - Sprint 4: executive dashboards + hardening

## 14) Build-Readiness Enhancements (Recommended Before Development Starts)

### 14.1 Non-Functional Requirements and SLO Targets

Define measurable targets before implementation:
- API latency:
  - p95 read endpoints <= 400 ms
  - p95 write endpoints <= 700 ms
- Availability:
  - core transaction APIs >= 99.9%
  - reporting APIs >= 99.5%
- Calculation completion:
  - monthly bulk recompute job completes within agreed window (for example, <= 30 minutes for pilot scale)
- Reminder dispatch:
  - > 99% scheduled reminders attempted within target send window
- Error budget:
  - define monthly error budget per service and escalation policy

### 14.2 Environment and Deployment Strategy

Use clear environment separation:
- `dev` (feature development)
- `staging` (integration and UAT)
- `production` (live)

Release practices:
- trunk-based development with short-lived feature branches
- feature flags for sensitive modules:
  - moderation bulk actions
  - risk gates
  - reminder channels
- canary or phased rollout for high-impact flows
- rollback playbooks per service

### 14.3 Data Migration and Backfill Plan

If legacy data exists, define migration strategy:
1. mapping document from old fields to new schema
2. dry-run migrations in staging with reconciliation report
3. backfill strategy for:
   - historical scorecards
   - moderation records
   - evidence metadata
4. reconciliation checks:
   - row counts
   - aggregate weighted score parity
   - sample-level audit verification
5. cutover runbook with rollback checkpoints

### 14.4 Observability and Operational Monitoring

Implement full observability from day one:
- structured logs with correlation IDs
- metrics dashboards per service:
  - request rates, latency, error rates
  - queue depth and retry rates
  - calculation job duration
  - reminder dispatch success/failure rates
- distributed tracing for end-to-end workflows
- alerting thresholds for:
  - calculation backlog growth
  - moderation API failures
  - reminder provider failures
  - report generation timeouts

### 14.5 Email Reminder Deliverability and Compliance Enhancements

For the reminder portal, add production-grade controls:
- domain setup:
  - SPF, DKIM, DMARC
- deliverability monitoring:
  - bounce rate
  - complaint rate
  - open and click health (if policy allows tracking)
- compliance:
  - per-user opt-out and granular preferences
  - suppression list handling
  - retention policy for reminder logs and email content
- anti-spam guardrails:
  - global send caps
  - duplicate reminder suppression
  - cooldown window for repeated triggers

### 14.6 Privacy and Data Classification Controls

Add a clear classification model:
- public/internal/confidential/restricted tags on fields and reports
- policy for evidence attachments containing personal or sensitive information
- masking policy in exports and non-production environments
- retention and deletion schedules by record type

### 14.7 Decision Governance and Approval Matrix

Formalize policy ownership:
- who approves formula changes
- who approves KPI dictionary changes
- who approves risk-gate threshold changes
- who approves reminder policy defaults

Require:
- versioned change requests
- impact assessment
- effective date and rollback option

### 14.8 UAT and Change Management Enhancements

Before go-live:
- role-specific UAT scripts for staff, managers, moderators, executives, and admins
- training assets:
  - quick guides
  - moderation handbook
  - evidence quality checklist
  - reminder setup guide
- adoption KPIs:
  - submission timeliness
  - moderation cycle time
  - evidence completeness
  - reminder preference adoption rate

### 14.9 Go-Live Readiness Checklist

Require explicit sign-off on:
- security controls validated
- migration reconciliation passed
- performance tests passed
- DR restore drill executed
- monitoring and alerts live
- helpdesk and incident runbook staffed
- executive dashboard parity checks passed

### 14.10 Post-Go-Live Stabilization Window

Plan a 30-60 day stabilization phase:
- daily incident triage
- weekly formula and risk-gate review
- reminder effectiveness tuning
- bias dashboard monitoring
- prioritized fixes and optimization sprints

## 15) Practical Operating Procedure for Shared Project Financial KPIs

This section defines exactly how to prevent conflicting utilization reporting when one project KPI is shared by many team members.

### 15.1 Monthly Operating Steps

1. Finance month close:
   - ERP posts final project actual spend for each month (`Month1` ... `Month12`)
2. Certified import:
   - integration job writes one row per project-month in `FinancialKPIValue`
3. Certification lock:
   - finance approver certifies imported month
   - month value becomes read-only for staff and managers
4. Scorecard propagation:
   - all scorecards linked to that project KPI read the same certified value
5. Performance calculation:
   - engine computes `%Achieve`, weighted score, and variance using canonical financial value
6. Moderation:
   - moderators can adjust contribution components if needed
   - moderators do not edit canonical financial actuals unless post-close exception workflow is approved
7. Reconciliation gate:
   - system compares scorecard aggregate to ERP monthly total
   - if mismatch exists, final approval is blocked until resolved

### 15.2 Team Member Differentiation Without Data Conflict

For shared project utilization KPIs:
- `SharedOutcome` comes from the same project financial actual for all linked users
- `IndividualContribution` comes from assigned ownership or deliverable completion
- `CollaborationBehavior` comes from evidence-backed moderation inputs

Result:
- one financial truth
- fair individual differentiation
- no contradictory utilization numbers between team members

### 15.3 Exception Handling (Post-Close Adjustments)

Post-close changes are allowed only through controlled exception flow:
- create adjustment request with reason code
- require dual approval (Finance + PMChampion/CEO)
- write correction as adjustment entry (do not overwrite original import)
- recalculate impacted scorecards
- store immutable audit trail with before/after values

## 16) Build Execution Blueprint (Start Building Now)

This section is the practical build plan your engineering team can execute immediately.

## 16.1 Recommended Technology Stack

Backend:
- Runtime: `Node.js` (LTS)
- API framework: `NestJS` or `Express` with modular architecture
- Database: `PostgreSQL`
- ORM: `Prisma` or `TypeORM`
- Queue/Scheduler: `BullMQ` + `Redis`
- Object storage: `S3-compatible` storage for evidence files
- Auth: `JWT` + RBAC middleware
- Email: provider with API support (SES/SendGrid/Postmark)

Frontend:
- Framework: `Next.js` (App Router)
- UI: `Tailwind CSS` + component system (shared design primitives)
- State/data: `React Query` + form library (`react-hook-form`)
- Charts: production-ready chart library for executive dashboards

DevOps:
- Containerization: `Docker`
- CI/CD: GitHub Actions or equivalent
- Infra as code: Terraform (recommended)
- Observability: metrics, logs, traces (OpenTelemetry compatible)

## 16.2 Repository and Project Structure

Use monorepo structure:

- `apps/api` (backend services)
- `apps/web` (frontend app)
- `packages/shared-types` (DTOs/schemas)
- `packages/formula-engine` (canonical KPI calculations)
- `packages/ui` (Tailwind UI components)
- `infra` (deployment and environment configs)
- `docs` (policies, API contracts, runbooks)

## 16.3 Build Order (Critical Path)

1. Foundation:
   - auth/RBAC
   - core schema and migrations
   - audit log framework
2. KPI core:
   - corporate KPI APIs
   - cascade APIs
   - scorecard initialization
3. Calculation core:
   - canonical formula engine package
   - KRI and risk-gate integration
4. Performance workflow:
   - staff capture (months, narrative, evidence)
   - manager preliminary assessment
   - moderation + calibration
5. Upward roll-up:
   - parent aggregation
   - variance and risk overlays
6. Financial single-source-of-truth:
   - ERP financial import
   - reconciliation and certification lock
7. Reminder portal:
   - user preferences
   - scheduler and delivery logs
8. Executive reporting:
   - dashboards
   - bias, confidence, and governance views

## 16.4 Database Build Plan (Migration Sequence)

Migration 1:
- users/roles/permissions
- fiscal years/departments/quadrants

Migration 2:
- `corporatekpi`
- `departmentkpicascaded`
- `individualkpicascaded`

Migration 3:
- `individualscorecard_selfassessment`
- moderation fields and status transitions

Migration 4:
- evidence tables and storage metadata
- audit tables

Migration 5:
- KRI configs and risk gate policies
- bias monitoring tables

Migration 6:
- financial truth tables:
  - `FinancialKPIValue`
  - `FinancialAllocationRule`
  - `FinancialReconciliationRun`

Migration 7:
- reminder tables:
  - `ReminderPreference`
  - `ReminderSchedule`
  - `ReminderDispatchLog`

## 16.5 Backend Build Checklist (Feature Complete)

- [ ] RBAC enforcement on every endpoint
- [ ] KPI dictionary CRUD and versioning
- [ ] cascade engine with lineage logs
- [ ] scorecard submission APIs with validation
- [ ] formula engine integrated in all calculate paths
- [ ] moderation APIs with traceable adjustments
- [ ] shared KPI scoring split and fairness checks
- [ ] financial import, certification lock, reconciliation gate
- [ ] reminder scheduler, template renderer, delivery tracking
- [ ] reporting APIs for executive/variance/risk/bias
- [ ] immutable audit events on all state changes

## 16.6 Frontend Build Checklist (Role Portals)

- [ ] Staff portal with monthly numeric entry and evidence upload
- [ ] Manager portal with review and preliminary scoring
- [ ] Moderation portal with outlier queue and override rationale
- [ ] Executive portal with moderated roll-up dashboards
- [ ] Admin portal for policy and source-system controls
- [ ] Reminder preferences portal with test email and history
- [ ] Tailwind component library for cards, tables, modals, badges
- [ ] state-based UI guards (draft/submitted/moderated/approved/locked)

## 16.7 API Contract Build Deliverables

Produce before coding:
- OpenAPI spec (`v1`) for all modules
- JSON schemas for request/response payloads
- common error model (`code`, `message`, `details`, `traceId`)
- pagination and filtering standard
- idempotency rules for import and moderation bulk endpoints

## 16.8 CI/CD and Quality Gates

PR checks required:
- unit tests
- integration tests
- contract tests
- lint/format/security scan

Merge gates:
- calculation parity suite passes
- RBAC tests pass
- migration checks pass
- performance smoke tests pass

Release gates:
- staging UAT signed off
- reconciliation checks pass for pilot dataset
- monitoring dashboards active
- rollback plan validated

## 16.9 Build Timeline (Execution Sprints)

Sprint 1:
- monorepo setup, auth, schema foundation, basic admin screens

Sprint 2:
- KPI definition, cascade, scorecard creation, base staff entry forms

Sprint 3:
- canonical calculations, KRI logic, manager review, moderation flows

Sprint 4:
- financial source-of-truth import and reconciliation workflows

Sprint 5:
- reminders portal + scheduler + email templates + logs

Sprint 6:
- executive dashboards, variance/risk/bias reporting, hardening

Sprint 7:
- UAT fixes, security hardening, DR tests, go-live readiness

## 16.10 Day-1 Build Kickoff Tasks

1. Finalize `v1` stack and architecture decisions.
2. Create monorepo and baseline packages.
3. Implement RBAC + audit middleware first.
4. Build formula engine package and test harness early.
5. Lock API contract conventions before feature coding.
6. Build financial import and reconciliation flows before executive dashboards.
7. Stand up reminder provider sandbox and test template rendering.


npm run bootstrap-admin