# PMS-BSC End-to-End Process Flow (Simplified and Improved)

This document describes the complete PMS-BSC data and process flow from KPI design to moderation, upward performance roll-up, variance reporting, and standards-development synchronization.

It also incorporates key improvements:
- moderated results (not raw self-ratings) are cascaded upward
- shared KPI scoring is split into shared outcome and individual contribution
- evidence-confidence is used in moderation
- risk-based thinking is integrated using KRIs and risk gates

## 1) End-to-End Process (Simple View)

```mermaid
flowchart TD
    strategy[DefineCorporateStrategyAndKPIs] --> corpWrite["corporatekpi write"]
    corpWrite --> deptCascade["CascadeToDepartments"]
    deptCascade --> deptWrite["departmentkpicascaded write"]
    deptWrite --> indivAssign["AssignToIndividuals"]
    indivAssign --> indivWrite["individualkpicascaded write"]
    indivWrite --> cardInit["InitializeScorecardRows"]
    cardInit --> selfAssess["SelfAssessment Month1ToMonth12 + Evidence"]

    selfAssess --> calc["CalculateAchievementAndWeightedScores"]
    calc --> prelim["ManagerPreliminaryEvaluation"]
    prelim --> moderation["ModerationCalibration"]
    moderation --> modWrite["WriteModeratedMonthsWeightsComments"]

    modWrite --> rollup["UpwardRollup ModeratedOnly"]
    rollup --> parentCalc["ParentAggregation avgOrSumByMeasure"]
    parentCalc --> variance["VarianceAndRiskAnalysis"]
    variance --> final["FinalScoreAdjustmentAndApproval"]
```

## 2) Shared KPI and Moderated Upward Cascade (Improved)

```mermaid
flowchart TD
    sharedKpi["OneCorporateKPI shared by many staff"] --> selfScore["SelfScoresPerUser + EvidencePack"]
    selfScore --> managerScore["ManagerPreliminaryScores"]
    managerScore --> calibration["CrossManagerModeration"]

    calibration --> outcomeSignal["SharedKPIOutcomeSignal"]
    calibration --> peopleSignal["ModeratedIndividualContributionSignal"]
    calibration --> outlierLog["OutlierAndContextLog"]
    calibration --> riskOverlay["KRIAndRiskGateOverlay"]

    outcomeSignal --> functionRollup["FunctionWeightedRollup"]
    peopleSignal --> functionRollup
    outlierLog --> functionRollup
    riskOverlay --> functionRollup
    functionRollup --> execDashboard["ExecutivePerformanceView"]
```

## 3) Data Model and Core Tables

- `corporatekpi`
  - strategic objective, specific objective, fiscal year, measure, target output, weight
  - optional parent relation: `ParentKPIID`
  - optional standards flags: `IsStandardsDevelopment`, `TC`
- `departmentkpicascaded`
  - department-level cascade rows from corporate KPI
- `individualkpicascaded`
  - user assignments for department KPI rows
- `individualscorecard_selfassessment`
  - self-assessment monthly values
  - calculated quarterly/cumulative fields
  - moderated monthly/weight fields
  - moderation narrative fields (root cause, risk category, corrective action, timeline, evidence notes)
- `standards_project_progress`
  - stage rows for standards KPIs (`ARS`, `FDARS`, `DARS`, `CD`, `WD`, `NWIP`)

## 4) Detailed Flow by Layer

### 4.1 Planning and KPI Design

1. Create corporate KPI in `corporatekpi`.
2. Define measure type:
   - `Percentage`
   - `Number`
   - `Currency`
3. Define weight and target output.
4. Optional parent-child setup:
   - parent target = average of children for `Percentage`
   - parent target = sum of children for `Number` and `Currency`
5. Optional standards setup:
   - set `IsStandardsDevelopment = 1`
   - set `TC` (technical committee)

### 4.2 Downward Cascade

1. Corporate KPI -> `departmentkpicascaded`.
2. Department KPI -> `individualkpicascaded`.
3. Initialize scorecard rows in `individualscorecard_selfassessment`.
4. For new assignments, optionally run monthly sync (`syncMonthlyPerformanceForNewAssignment(...)`) from existing assignees under the same corporate KPI to align baseline values.

### 4.3 Self-Assessment and Performance Capture

1. Individuals enter `Month1` to `Month12`.
2. Individuals submit self-evaluation with evidence.
3. System calculates:
   - quarter and cumulative values
   - achievement percent
   - weighted scores
4. Values are stored in `individualscorecard_selfassessment`.

Measure logic:
- `Percentage`: average non-zero values
- `Number` and `Currency`: sum values

Core formulas:
- `achievementPercent = (actualOrTotal / TargetOutput) * 100`
- `weightedScore = (achievementPercent * Weight) / 100`

### 4.4 Preliminary Manager Evaluation

1. Manager validates self-assessment evidence.
2. Manager sets preliminary performance view before moderation.
3. For shared KPIs, manager uses contribution rules (see section 5).

### 4.5 Moderation and Calibration

Authorized moderators:
- `PMChampion`
- `CEO`
- `SystemAdmin`

Moderation updates include:
- `ModeratedMonth1` to `ModeratedMonth12`
- `ModeratedWeight`
- narrative fields: root cause, risk category, corrective action, timeline, evidence notes

Moderation outputs:
- calibrated and normalized scores
- outlier handling decisions
- moderated values persisted in `individualscorecard_selfassessment`

### 4.6 Upward Cascade (Moderated Results Only)

Upward roll-up must use moderated values, not raw self-ratings:

1. Team-level roll-up uses moderated monthly and weighted results.
2. Parent KPI recalculation aggregates child moderated values:
   - parent moderated weight = sum of child moderated weights
   - parent monthly aggregation:
     - `Percentage`: average child values
     - `Number` and `Currency`: sum child values
3. Parent moderated quarter/cumulative metrics are recomputed and saved.
4. Executive reporting uses moderated and normalized results with context notes.

### 4.7 Variance and Finalization

Variance layer compares:
- total assigned weight
- total moderated cumulative weighted score
- variance gap

Authorized finalization:
- PMChampion/CEO can set manual or final values
- CEO can approve final score outcomes

## 5) Shared KPI Scoring Model (Important Improvement)

When one KPI is shared by multiple staff, avoid giving identical final scores by default.

Use a structured scoring split:
- shared outcome component
- individual contribution component
- collaboration and behavior component

Example:
- `FinalSharedKpiScore = (SharedOutcome x W1) + (IndividualContribution x W2) + (CollaborationBehavior x W3)`

Typical split:
- shared outcome: 40%
- individual contribution: 40%
- collaboration/behavior: 20%

Moderation then calibrates the result:
- `ModeratedScore = FinalSharedKpiScore +/- CalibrationAdjustment`

Optional risk gate cap:
- `FinalCascadedScore = min(ModeratedScore, RiskCap)`

## 6) Evidence-Based Moderation Framework (Important Improvement)

Every scored claim should be backed by evidence, not opinion only.

Minimum evidence sources:
- transactional/system data
- audits or QA records
- stakeholder feedback
- timestamped outputs and deliverables

Evidence quality checks:
- validity
- reliability
- completeness
- timeliness
- independence

Suggested moderation field:
- `EvidenceConfidence` (`High`, `Medium`, `Low`)

Use evidence confidence to support calibration consistency and explain adjustments.

## 7) Risk-Based KPI Integration (Important Improvement)

Integrate risk management directly into KPI execution and moderation.

### 7.1 Pair KPI with KRI

For each key KPI, define linked KRIs (Key Risk Indicators).

Examples:
- KPI: on-time delivery
  - KRIs: supplier disruption rate, rework/defect trend
- KPI: revenue growth
  - KRIs: concentration risk, discount erosion

### 7.2 Risk Gates and Scoring Control

Risk gate rules can cap scores when critical controls fail.

Example policy:
- critical control breach -> cannot exceed defined rating band

### 7.3 Early Warning Thresholds

Use traffic-light status for KPI-KRI pairs:
- Green: on track
- Amber: risk rising
- Red: likely target miss or control failure

This ensures performance is measured by both outcome and sustainability.

## 8) Standards Development TC Synchronization

For standards KPIs (`IsStandardsDevelopment = 1`):

1. Validate KPI is standards-enabled and has valid `TC`.
2. Find all related individual KPI rows in same `TC` and fiscal year.
3. Replace existing `standards_project_progress` rows with new stage rows:
   - `ARS`
   - `FDARS`
   - `DARS`
   - `CD`
   - `WD`
   - `NWIP`
4. Aggregate stage monthly values into `Month1` to `Month12`.
5. Write aggregated monthly series into `individualscorecard_selfassessment`.
6. Sync affected users under same corporate KPI or same `TC`.
7. Emit real-time events:
   - `scorecard_updated`
   - `kpiSyncUpdate`
   - `standardsProgressSyncUpdate`

## 9) Data Quality and Formula Consistency Controls

Current known consistency risks:
- some endpoints cap achievement at 100%, others do not
- KRI threshold handling differs across endpoints

Improvement actions:
1. define a single formula policy document
2. centralize calculation utilities shared by all endpoints
3. add endpoint parity tests for scoring and KRI logic
4. add audit log entries when formula mode differs by workflow

## 10) Reports and Upward Governance Outputs

Core report families:
- executive dashboard
- strategic performance
- variance analysis
- department comparison
- risk and compliance
- financial performance
- quarterly trend
- top/bottom performers
- initiative status
- approval compliance
- weight distribution
- standards development
- predictive analytics
- action items
- drill-down detail

Critical upward governance outputs:
- moderated KPI attainment
- moderated contribution distribution for shared KPIs
- outlier register and root-cause notes
- risk overlay summary (KRI status and gate impacts)
- final approved score records

## 11) Operating Governance Cadence (Recommended)

- Monthly:
  - self and manager updates
  - KPI-KRI health checks
- Quarterly:
  - formal moderation/calibration
  - upward cascade to executive layer
- Annual:
  - KPI redesign and weight rebalance
  - formula and threshold policy review

## 12) Big-Picture Summary

PMS-BSC works as a bidirectional performance engine:

- Top-down:
  strategy and KPI targets cascade from corporate to department to individual.
- Bottom-up:
  moderated (calibrated) performance cascades from individuals to parent KPIs and executive reporting.
- Shared KPI control:
  common outcomes are preserved while individual contributions remain distinguishable.
- Evidence and risk integration:
  final performance is both evidence-backed and risk-aware.

## 13) Norton-Kaplan Methodology Applied to This PMS-BSC Context

### 13.1 Core Methodology Alignment

This PMS-BSC implementation aligns to Kaplan and Norton in four ways:

1. Multi-perspective strategy execution:
   - Financial/Value
   - Customer/Stakeholder
   - Internal Process
   - Learning and Growth
2. Cause-and-effect strategy logic:
   - capability improvements drive process quality
   - process quality drives stakeholder outcomes
   - stakeholder outcomes drive financial/value outcomes
3. Leading and lagging indicators:
   - lagging: final weighted scores, variance gap, target attainment
   - leading: monthly trend, KRI risk signals, evidence confidence, corrective action completion
4. Cascaded strategy with moderated upward feedback:
   - top-down KPI deployment
   - bottom-up moderated and normalized performance signal for executive decisions

### 13.2 Staff Performance Design in This System

Each individual KPI record should include:
- strategic linkage (which corporate objective it supports)
- outcome expectation (what must be achieved)
- process expectation (how work quality is measured)
- evidence requirement (what proof is acceptable)
- risk/control requirement (what must not be breached)

This keeps performance objective, auditable, and strategy-linked.

## 14) KPI Downward Cascade and Performance Upward Cascade (Clear Model)

### 14.1 Downward Cascade (Corporate -> Department -> Individual)

1. Corporate level defines objective, target, weight, measure, risk appetite.
2. Department level translates into local driver KPIs and ownership.
3. Individual level assigns role-appropriate contributions and evidence expectations.
4. Shared KPI rules define:
   - common outcome portion
   - individual contribution portion
   - collaboration portion

### 14.2 Upward Cascade (Individual -> Department -> Corporate)

1. Individuals submit actuals, narratives, and evidence artifacts.
2. Managers perform preliminary evidence review.
3. Moderation calibrates scores and handles outliers.
4. Only moderated values roll upward.
5. Department and parent KPI aggregation computes enterprise trend and variance.
6. Executive dashboards show:
   - moderated attainment
   - risk status
   - evidence confidence
   - outlier register
   - corrective action closure status

### 14.3 Industry Best Practice for Upward Signal

Always report two aligned but separate signals:
- business outcome signal (shared KPI attainment)
- people-performance signal (moderated contribution distribution)

This prevents confusion between team outcome and individual accountability.

## 15) Evidence Template for Individual KPI Evaluation (New Standard)

For each monthly or quarterly submission, require:

1. Performance value entry:
   - `MonthX` value
2. Narrative entry:
   - achievement summary
   - blockers and dependencies
   - improvement action
3. Evidence attachment metadata:
   - file name and type
   - source system or document reference
   - evidence date range
4. Verification checklist:
   - valid
   - complete
   - timely
   - independently verifiable
5. Evidence confidence:
   - `High`, `Medium`, `Low`

This template should be enforced in UI and API validation to make moderation faster and consistent.

## 16) Bias-Resistant Performance Calculation and Moderation Design

### 16.1 Bias Control Principles

- Use formula-first scoring with transparent definitions.
- Separate data-based score from managerial narrative.
- Use cross-manager moderation panels.
- Keep an audit trail for every score change.
- Use role-normalized comparisons (same role family, same level).

### 16.2 Bias Checks to Implement

- leniency/severity index by manager
- rating distribution variance by unit
- unexplained score overrides
- recency bias checks (last-quarter overweighting)
- evidence-confidence mismatch checks (high score with low evidence confidence)

### 16.3 Shared KPI Fairness Rule

No individual should be rated only by shared outcome.  
Final rating must include contribution and behavior components with documented evidence.

## 17) CIA Security Model (Confidentiality, Integrity, Availability)

### 17.1 Confidentiality

- Role-based access control:
  - user: own scorecards
  - manager: direct reports
  - moderator roles: calibrated datasets
  - executives: aggregated and approved views
- Field-level access controls for sensitive narrative/evidence.
- Encryption:
  - in transit (TLS)
  - at rest (database and object storage encryption)
- Data minimization in exports and reports.

### 17.2 Integrity

- Immutable audit logs for:
  - score submissions
  - moderation changes
  - approval actions
  - formula version used
- Digital signatures or hash checks for evidence files.
- Strong validation on measure-type formulas and weight constraints.
- Approval workflow with state transitions (`draft -> submitted -> moderated -> approved -> locked`).

### 17.3 Availability

- High-availability database architecture with backups and point-in-time recovery.
- Queue-based recalculation jobs to avoid blocking user workflows.
- Caching for dashboards and reports.
- Disaster recovery runbooks and SLA targets for recovery time and recovery point.

## 18) Backend Architecture (Implementation Blueprint)

### 18.1 Service Modules

Recommended backend modules:
- `kpi-definition-service`
- `cascade-service`
- `scorecard-service`
- `calculation-engine`
- `moderation-service`
- `risk-kri-service`
- `evidence-service`
- `reporting-analytics-service`
- `auth-rbac-service`
- `audit-compliance-service`
- `notification-realtime-service`

### 18.2 Core API Domains

- Corporate KPI APIs:
  - create/update/list corporate KPIs
  - parent-child mapping
- Cascade APIs:
  - corporate -> department
  - department -> individual
  - assignment sync
- Scorecard APIs:
  - self-assessment submit/update
  - monthly value updates
  - evidence and narrative submit
- Calculation APIs:
  - achievement/weighted recompute
  - quarter/cumulative recompute
- Moderation APIs:
  - moderated month/weight updates
  - outlier notes
  - calibration decisions
- Risk APIs:
  - KPI-KRI mapping
  - risk threshold and gate configs
- Reporting APIs:
  - executive, variance, risk overlay, bias audit

### 18.3 Data and Processing Pattern

- OLTP tables for transactional writes (`corporatekpi`, cascade tables, scorecards, moderation).
- Background jobs for heavy recomputation and roll-up.
- Materialized/reporting views for dashboard performance.
- Event bus for real-time sync (`scorecard_updated`, moderation events, standards sync events).

### 18.4 Calculation Engine Standardization

Use one shared calculation engine consumed by all endpoints:
- formula policy versioned and centrally managed
- no endpoint-specific formula drift
- automated parity tests for all measure types and KRI gates

## 19) Frontend Architecture with Tailwind UI (Implementation Blueprint)

### 19.1 UX Principles

- role-specific workspaces (staff, manager, moderator, executive, admin)
- strong visual traceability from KPI definition to final approved score
- clear separation between raw, preliminary, and moderated values

### 19.2 Recommended Screens

- Staff portal:
  - assigned KPIs
  - monthly capture form
  - evidence upload and narrative panel
  - submission status timeline
- Manager portal:
  - team scorecards
  - preliminary scoring view
  - evidence verification checklist
- Moderation portal:
  - side-by-side comparison
  - outlier queue
  - calibration panel
  - override reason capture
- Executive portal:
  - moderated enterprise dashboard
  - variance and risk heatmaps
  - bias and data-quality indicators

### 19.3 Tailwind UI Component Strategy

Use reusable Tailwind UI patterns:
- cards for KPI summary and status
- tables for monthly and moderated values
- drawers/modals for evidence details and moderation notes
- badges for status (`Draft`, `Submitted`, `Moderated`, `Approved`, `Locked`)
- progress bars and trend indicators
- heatmaps for risk and variance views

### 19.4 Frontend Validation and Guardrails

- require narrative/evidence before submission where policy demands
- show formula preview before save
- block moderation without reason fields
- highlight discrepancies between self and moderated values

## 20) Consistent Data Flow Contract (Frontend + Backend)

Define and enforce a contract for each stage:

1. Input schema (required fields, allowed ranges, units)
2. Validation schema (role and state dependent)
3. Processing function (calculation and risk checks)
4. Persisted outputs (including formula version and timestamps)
5. Event emissions (for sync and notifications)
6. Audit payload (who changed what and why)

This contract must be versioned and shared by frontend and backend to prevent drift.

## 21) Decision-Useful Executive Analytics (High-Level Decisions)

Executive dashboards should prioritize decision metrics:
- moderated KPI attainment by strategic theme
- forecast vs target by quarter and year-end
- risk-adjusted performance index
- variance concentration by department
- outlier and exception drivers
- corrective action closure effectiveness
- evidence-confidence distribution
- bias-monitoring indicators

These indicators support allocation decisions, intervention timing, and governance oversight.

## 22) Industry and Best-Practice Enhancements

Recommended additional improvements:

1. Target bands:
   - threshold, target, stretch instead of single-point targets
2. Policy-as-code:
   - formula rules and moderation rules configurable, versioned, and testable
3. Calibration toolkit:
   - guided moderation with fairness prompts and confidence scoring
4. Data quality SLA:
   - completeness and timeliness targets per KPI owner
5. Explainability:
   - every final score has machine-readable rationale and human-readable summary
6. Scenario simulation:
   - what-if engine for weight changes and risk events
7. Segregation of duties:
   - no single role should create, moderate, and approve the same record path

## 23) Practical Implementation Roadmap

### Phase 1: Governance and Formula Standardization
- finalize KPI dictionary, evidence policy, risk policy, and formula policy
- implement centralized calculation engine

### Phase 2: Core Product Build
- staff, manager, moderation, and executive modules
- evidence upload + narrative workflow
- moderated upward roll-up and variance reporting

### Phase 3: Risk and Bias Controls
- KRI integration and risk gates
- bias monitoring dashboards and alerts
- audit and compliance hardening

### Phase 4: Optimization and Predictive Intelligence
- forecasting, anomaly detection, what-if simulations
- performance tuning and reliability hardening

## 24) Final Architecture Statement

This PMS-BSC design is a strategy-execution system, not only a score repository.

It provides:
- clear top-down KPI cascade from corporate objectives to individual execution
- fair bottom-up performance cascade using moderated and evidence-backed results
- integrated risk-awareness through KRI and risk-gate logic
- bias-resistant and auditable calculations
- secure CIA-aligned operations
- practical Tailwind-based UI experiences for all roles
- executive-grade outputs for high-level decisions



# stop with Ctrl+C first, then:
rm -rf apps/web/.next && npm run dev:all:clean


npm run bootstrap-admin