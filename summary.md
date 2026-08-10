pm2 stop norton-bsc-api
npm run build
npm run build:web
pm2 restart norton-bsc-api norton-bsc-web


# PMS-BSC Full-Stack Summary (From Login to Runtime Flow)

## 1) Monorepo Structure

- **Root workspace**: npm workspaces (`apps/*`, `packages/*`).
- **Frontend app**: `apps/web` (Next.js App Router, React, TypeScript, Tailwind).
- **Backend app**: `apps/api` (Express + TypeScript + Prisma + PostgreSQL).
- **Shared runtime model**: JWT-based auth, role-based authorization, scorecard domain (corporate -> department -> individual).

Key scripts at root:
- `npm run dev:all` -> runs API (`3001`) and Web (`3000`) together.
- `npm run dev:all:clean` -> kills ports `3000/3001` then starts both.
- `npm run test` -> API tests.

## 2) Frontend Architecture (apps/web)

### Routing and layout

- Public entry: `/` (`app/page.tsx`) with API health check and sign-in link.
- Login page: `/login` (`app/login/page.tsx`).
- Main authenticated UI lives under `app/(main)` and is wrapped by `AppShell` (`components/AppShell.tsx`) through `app/(main)/layout.tsx`.

### API communication layer

- `lib/api.ts`:
  - `getApiBaseUrl()` from `NEXT_PUBLIC_API_URL` (fallback `http://localhost:3001`).
  - `apiUrl()` builds endpoint URL.
  - `authJsonHeaders()` auto-injects `Authorization: Bearer <token>` from localStorage.
  - `apiJson()` standardizes fetch + JSON parsing + API error translation.

### Token handling

- `lib/auth-token.ts` stores JWT in browser localStorage key:
  - `pms-bsc-access-token`
- Used by all frontend API requests through `apiJson`.

### Navigation + role-aware UX

- `lib/nav-config.ts` defines all portal routes + allowed roles.
- `AppShell`:
  - calls `/api/auth/me` on route change to resolve current user.
  - calls `/api/ref/active-context` for active fiscal year / strategic period banner.
  - filters visible nav via `canSeeNav(role, href)`.
  - logout clears local token and redirects to `/login`.

## 3) Backend Architecture (apps/api)

### Runtime setup

- `src/server.ts` starts Express app on `PORT` (default `3001`).
- `src/app.ts` composes:
  - `cors({ origin: true, credentials: true })`
  - `express.json()`
  - global `withUserContext` auth middleware.

### Data access

- `src/prisma.ts` exports singleton Prisma client.
- Database schema in `prisma/schema.prisma` (PostgreSQL).

### Core backend modules

- `auth.ts`:
  - resolves request user from Bearer token.
  - fallback dev headers (`x-user-id`, `x-user-role`) allowed only in test/dev flag.
  - `requireUser` (401 if missing).
  - `requireRole([...])` (403 if role not allowed; includes role alias normalization).
- `token.ts`:
  - signs/verifies JWT with `JWT_SECRET` (>=16 chars enforced).
  - payload includes `sub`, `email`, `role`.
- `password.ts`:
  - bcrypt hashing + verification for user passwords.

## 4) Login Flow (End-to-End)

### Step A: Frontend sign-in submit

1. User enters email/password on `/login`.
2. Frontend sends `POST /api/auth/login` with JSON body.

### Step B: Backend credential validation

1. Validates payload with Zod (`email`, `password` min length).
2. Finds user by email (`prisma.user.findUnique`) including role.
3. Rejects with `401` if no password hash or invalid bcrypt match.
4. Signs JWT access token and returns:
   - `accessToken`
   - `user` basic profile (`id`, `email`, `name`, `role`)

### Step C: Frontend token persistence

1. Receives `accessToken`.
2. Stores token in localStorage via `setAccessToken`.
3. Calls `GET /api/auth/me` with `Authorization: Bearer <token>`.

### Step D: Backend identity resolution (`/api/auth/me`)

1. `withUserContext` verifies Bearer JWT.
2. Loads user from DB by `sub` claim; injects `req.user`.
3. `requireUser` enforces authenticated access.
4. Returns user profile + `staffScorecardTier`.

### Step E: Role-based landing

- Login page decides first route by role:
  - `SystemAdmin` -> `/setup`
  - `Manager` -> `/dashboard`
  - otherwise -> `/pdca`

## 5) Authorization Model

- **Authentication**: stateless JWT in request headers.
- **Authorization**: route-level `requireRole([...])` with normalized role names.
- **Role examples in use**:
  - `SystemAdmin`, `PMChampion`, `CEO`, `Manager`, `Employee`/`Staff`.
- **Dev/testing bypass**: explicit headers are only accepted when `NODE_ENV=test` or `ALLOW_DEV_AUTH_HEADERS=1`.

## 6) Domain/Data Model (High Level)

Primary master entities:
- `Role`, `User`, `Department`
- `StrategicPeriod`, `FiscalYear`
- Strategy hierarchy: `Goal` -> `StrategicObjective` -> `StrategicOutcome` -> `KeyStrategicAction` -> `StrategicKPI`

Balanced scorecard entities:
- `CorporateKPI`
- cascades to `DepartmentKPICascaded`
- cascades to `IndividualKPICascaded`
- user reporting in `IndividualScorecardSelfAssessment`

Supporting governance/operations:
- `AuditLog` for actions
- evidence models (`EvidenceArtifact`, `EvidenceNarrative`)
- reminders (`ReminderPreference`, schedules, dispatch logs)

## 7) Typical Request Lifecycle (After Login)

1. Frontend route/component calls `apiJson("/api/...")`.
2. `apiJson` adds token from localStorage.
3. Express `withUserContext` validates token and resolves `req.user`.
4. Endpoint guards run (`requireUser`, `requireRole`).
5. Zod validates input.
6. Prisma reads/writes PostgreSQL.
7. Optional audit entry written for mutating operations.
8. JSON response returned; frontend updates state/UI.

## 8) Testing + Reliability Signals

- API auth coverage exists in `apps/api/tests/auth.test.ts`, including:
  - successful login + `/api/auth/me`.
  - unauthorized access checks.
  - explicit role membership enforcement.

## 9) Full-Stack Observations

- Current architecture is cleanly separated: Next.js UI + Express API + Prisma DB.
- Auth flow is straightforward and production-friendly for stateless APIs.
- Role checks are centralized in backend middleware (good for security).
- Frontend is role-aware for navigation/landing, while backend remains source-of-truth for access control.
- LocalStorage token strategy is simple for SPA behavior; if needed later, this can evolve to httpOnly cookie sessions for tighter XSS posture.

---

## 10) Diagram-Style Flow (Onboarding View)

### A) Login flow (frontend <-> backend <-> database)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as Frontend (Next.js)
    participant API as Backend (Express)
    participant DB as PostgreSQL (via Prisma)

    U->>FE: Open /login and submit email+password
    FE->>API: POST /api/auth/login
    API->>API: Validate payload (Zod)
    API->>DB: Find user by email (+ role)
    DB-->>API: User row + passwordHash
    API->>API: Verify password (bcrypt)
    API->>API: Sign JWT (JWT_SECRET)
    API-->>FE: 200 { accessToken, user }
    FE->>FE: Save accessToken to localStorage
    FE->>API: GET /api/auth/me (Bearer token)
    API->>API: withUserContext verifies JWT
    API->>DB: Load user by token.sub
    DB-->>API: User + role + staff tier
    API-->>FE: 200 me profile
    FE->>FE: Route by role (/setup, /dashboard, /pdca)
```

### B) Typical authenticated business request flow

```mermaid
flowchart LR
    A[Frontend component/page] --> B[apiJson in apps/web/src/lib/api.ts]
    B --> C[Authorization header from localStorage token]
    C --> D[Express app middleware chain]
    D --> E[withUserContext token verification]
    E --> F[requireUser / requireRole guards]
    F --> G[Zod request validation]
    G --> H[Route handler in apps/api/src/app.ts]
    H --> I[Prisma query/mutation]
    I --> J[(PostgreSQL)]
    J --> I
    I --> H
    H --> K[Optional writeAudit]
    K --> L[JSON response]
    L --> M[Frontend state + UI update]
```

### C) Domain cascade (strategy to execution)

```mermaid
flowchart TD
    SP[StrategicPeriod] --> FY[FiscalYear]
    FY --> G[Goal]
    G --> SO[StrategicObjective]
    SO --> STO[StrategicOutcome]
    STO --> KSA[KeyStrategicAction]
    KSA --> SKPI[StrategicKPI]
    FY --> CKPI[CorporateKPI]
    CKPI --> DKPI[DepartmentKPICascaded]
    DKPI --> IKPI[IndividualKPICascaded]
    IKPI --> SA[IndividualScorecardSelfAssessment]
```

---

## 11) AI Implementation Instructions (DB + Backend + Frontend)

Use this as a strict execution plan for an AI coding agent to implement or extend this system safely.

### Phase 0 - Preflight and constraints

1. Confirm environment variables:
   - API: `DATABASE_URL`, `JWT_SECRET`, optional `ALLOW_DEV_AUTH_HEADERS`.
   - Web: `NEXT_PUBLIC_API_URL`.
2. Start services:
   - From repo root: `npm run dev:all` (or `npm run dev:all:clean` if ports are busy).
3. Verify health:
   - `GET /health` returns `{ ok: true }`.
4. Never implement frontend-only security checks; backend is the source of truth.

### Phase 1 - Database implementation (Prisma + PostgreSQL)

1. Model change design:
   - Edit `apps/api/prisma/schema.prisma`.
   - Add enums/models/relations with explicit nullability and `onDelete` behavior.
2. Keep constraints explicit:
   - Add unique indexes for business keys.
   - Add join tables for many-to-many.
3. Generate/apply migration:
   - `npm run db:migrate` from root.
4. Regenerate Prisma client:
   - `npm run db:generate`.
5. Validate migration assumptions:
   - Confirm existing rows are still valid.
   - Ensure cascade behavior matches domain rules.

### Phase 2 - Backend implementation (Express + middleware + routes)

1. Define input/output contracts first:
   - Add Zod schemas in `apps/api/src/app.ts` (or split modules if large).
   - Ensure all write endpoints validate payload shape and required IDs.
2. Implement authorization at route boundary:
   - Add `requireUser` and `requireRole([...])` on every protected route.
   - Keep role normalization via `normalizeRoleName`.
3. Implement service logic using Prisma:
   - Read -> validate dependencies -> write -> return DTO.
   - Handle common statuses: `400`, `401`, `403`, `404`, `409`.
4. Preserve auditability:
   - For create/update/delete flows, call `writeAudit` with before/after snapshots.
5. Keep auth/token flow intact:
   - Login route verifies bcrypt password and returns JWT.
   - `withUserContext` remains global middleware.

### Phase 3 - Frontend implementation (Next.js + role-aware UX)

1. Add/extend API client usage:
   - Use `apiJson()` from `apps/web/src/lib/api.ts` for all authenticated calls.
   - Do not duplicate token logic in components.
2. Build page/component flows:
   - Add route in `apps/web/src/app/(main)/...`.
   - Load data on mount or action; show loading + error states.
3. Respect role-based navigation:
   - Update `apps/web/src/lib/nav-config.ts` for route visibility.
   - Do not rely only on nav hiding; backend still enforces access.
4. Keep login/me behavior stable:
   - Store token with `setAccessToken`.
   - Derive user context via `/api/auth/me`.

### Phase 4 - End-to-end integration checklist for AI

1. DB:
   - Migration runs successfully.
   - Prisma client compiles.
2. Backend:
   - New routes return expected JSON.
   - Unauthorized and forbidden cases are covered.
3. Frontend:
   - Pages call new API endpoints.
   - Error states are human-readable.
4. Security:
   - No sensitive values in responses/logs.
   - Protected routes require auth.
5. Regression:
   - Existing login flow still works.
   - Existing role-specific pages remain accessible by proper roles.

### Phase 5 - Test plan template (AI should execute)

1. Unit/API tests (Vitest + Supertest):
   - Success path test.
   - 401 without token.
   - 403 with wrong role.
   - Validation failure (`400`) for malformed payload.
2. Manual smoke:
   - Login as admin.
   - Navigate key portals.
   - Create/update one core entity and verify persistence.
3. Non-functional:
   - Check API startup logs.
   - Ensure no runtime type errors in web console for changed flows.

### Phase 6 - Delivery checklist for AI PR

1. Include schema migration files.
2. Include API route changes and tests.
3. Include frontend route/component changes.
4. Document new env vars if added.
5. Provide verification steps and expected outputs.

---

## 12) First 30 Minutes Onboarding Checklist

### Minute 0-5: Boot the stack

- `npm install`
- Confirm `apps/api/.env` has valid `DATABASE_URL` and `JWT_SECRET`.
- Run `npm run dev:all:clean`.
- Confirm:
  - Web at `http://localhost:3000`
  - API health at `http://localhost:3001/health`

### Minute 5-10: Validate auth flow

- Open `http://localhost:3000/login`.
- Sign in with a seeded/admin user.
- Confirm redirect works (`/setup`, `/dashboard`, or `/pdca` based on role).
- In browser dev tools, confirm token exists in localStorage key `pms-bsc-access-token`.

### Minute 10-15: Validate authenticated API behavior

- Confirm `AppShell` loads user info and active context banner.
- Visit one protected route (for your role) and one forbidden route (for a different role).
- Confirm forbidden route/API returns `403` instead of exposing data.

### Minute 15-20: Validate data hierarchy

- In Setup/strategy pages, confirm hierarchy chain exists:
  - Strategic Period -> Fiscal Year -> Goal -> Objective -> Outcome -> Action -> KPI.
- Confirm fiscal year/strategic period active context updates.

### Minute 20-25: Validate cascade path

- Create or inspect a Corporate KPI.
- Verify it appears in department cascade.
- Verify individual assignment/scorecard records can be reached.

### Minute 25-30: Validate quality gates

- Run API tests: `npm run test`.
- Check web lint: `npm run test:web`.
- If you changed schema, rerun:
  - `npm run db:generate`
  - `npm run db:migrate` (or deploy equivalent for your env)
- Record any failures with exact route + payload + role used.

---

## 13) Copy-Paste Prompt Template for Cursor/AI Agents

Use this template when assigning implementation work to an AI agent.

```text
You are implementing a feature in the PMS-BSC monorepo.

Project context:
- Frontend: Next.js in apps/web
- Backend: Express + Prisma in apps/api
- DB: PostgreSQL via Prisma schema/migrations
- Auth: JWT Bearer tokens; backend middleware enforces access

Primary goal:
[Describe the feature or change clearly in 2-4 sentences.]

Scope:
- Database changes: [yes/no + details]
- Backend API changes: [yes/no + endpoints]
- Frontend changes: [yes/no + routes/components]
- Role/security impact: [which roles should access what]

Mandatory implementation order:
1) Analyze existing flow and impacted files.
2) Implement database/schema updates first (if required).
3) Implement backend route + validation + authorization.
4) Implement frontend integration using existing apiJson/auth helpers.
5) Add/update tests.
6) Run verification commands and report results.

Repository-specific rules:
- Keep backend as source of truth for authz (do not rely on frontend-only checks).
- Use existing middleware patterns: withUserContext, requireUser, requireRole.
- Use Zod validation for request payloads.
- Use Prisma for data access; preserve relation integrity and onDelete behavior.
- For mutating operations, preserve audit behavior where applicable.
- Reuse frontend helpers in apps/web/src/lib/api.ts and apps/web/src/lib/auth-token.ts.
- Respect role-based nav config in apps/web/src/lib/nav-config.ts.

Auth and security requirements:
- Protected routes must return 401 without auth.
- Forbidden access must return 403 for wrong roles.
- Never expose sensitive fields (e.g., password hashes) in responses.

Expected outputs:
1) Code changes grouped by layer (DB, backend, frontend, tests).
2) Brief rationale for each major change.
3) Verification output with pass/fail for each check.
4) Any follow-up risks or TODOs.

Verification checklist (must run):
- npm run db:generate
- npm run db:migrate (if schema changed)
- npm run test
- npm run test:web

Manual checks (must report):
- Login flow still works (/login -> token -> /api/auth/me).
- Role-based page visibility still works.
- Target feature works end-to-end with persisted data.

Deliver in this format:
- What changed
- Why it changed
- How it was verified
- Remaining risks
```

### Debug/Bug-Fix Variant (Copy-Paste)

```text
You are debugging and fixing an issue in the PMS-BSC monorepo.

Project context:
- Frontend: Next.js in apps/web
- Backend: Express + Prisma in apps/api
- DB: PostgreSQL via Prisma
- Auth: JWT Bearer token + backend role guards

Bug report:
- Symptom: [what is broken]
- Expected behavior: [what should happen]
- Environment: [local/staging/prod-like]
- Reproduction steps (known): [steps]

Primary objective:
Find the root cause, implement the minimal safe fix, and verify no regression in auth, role checks, and core scorecard flow.

Mandatory debugging sequence:
1) Reproduce the issue exactly and record evidence.
2) Narrow scope to likely layer (frontend/backend/db/integration).
3) Identify root cause with file-level proof.
4) Implement minimal fix (avoid broad refactors unless required).
5) Add/adjust tests that fail before and pass after.
6) Run verification commands and report results.

Investigation rules:
- Do not guess root cause; prove it using logs, request/response behavior, and code path tracing.
- Check auth/role middleware impacts first for access-related bugs.
- Check Zod validation and payload shape mismatch for 400-class issues.
- Check Prisma query filters/relations for missing/wrong data issues.
- Check frontend token/header usage and apiJson calls for client-side request issues.
- Preserve existing behavior outside the bug scope.

Fix constraints:
- Keep backend authorization as source of truth.
- Do not expose sensitive fields in logs/responses.
- Avoid schema changes unless the root cause is data-model related.
- If schema changes are necessary, include migration + backward compatibility notes.

Required verification:
- npm run test
- npm run test:web
- npm run db:generate (if Prisma types affected)
- npm run db:migrate (only if schema changed)

Manual validation (must report):
- Original bug scenario now works.
- Login flow still works (/login -> /api/auth/me).
- Role-protected routes still return correct 401/403 behavior.
- No new console/server runtime errors in touched flows.

Output format:
1) Reproduction summary
2) Root cause
3) Fix implemented
4) Tests and verification results
5) Residual risk / follow-up TODOs
```

### Large Refactor/Migration Variant (Copy-Paste)

```text
You are executing a large refactor/migration in the PMS-BSC monorepo.

Project context:
- Frontend: Next.js (apps/web)
- Backend: Express + Prisma (apps/api)
- Database: PostgreSQL
- Auth/security: JWT + backend role guards are mandatory and must not regress

Migration objective:
[Describe the architectural change and desired end state.]

Non-negotiable constraints:
- Keep the system working at each phase (no long broken window).
- Prefer incremental, reversible changes over big-bang rewrites.
- Preserve external API behavior unless explicitly approved to change.
- Maintain auth/authorization guarantees during all phases.

Planning requirements (before coding):
1) Define current state vs target state.
2) List impacted files/modules by layer (DB/backend/frontend/tests).
3) Identify breaking-change risks.
4) Design phased rollout with checkpoints.
5) Define rollback strategy per phase.

Execution strategy (mandatory):
Phase 1 - Compatibility scaffolding
- Introduce adapters/abstractions/interfaces needed for dual-run.
- Add feature flags or switch points where appropriate.
- Keep old path active.

Phase 2 - Core migration
- Implement new data/model/service path.
- Add backward compatibility transforms/mappers.
- Maintain old contract for callers.

Phase 3 - Consumer cutover
- Move backend route handlers and frontend consumers to new path in small slices.
- Validate each slice with tests and manual smoke checks.

Phase 4 - Cleanup
- Remove dead code only after successful cutover verification.
- Remove temporary flags/adapters if no longer needed.
- Keep migrations and docs synchronized.

Database migration rules:
- If schema changes are needed, design expand -> migrate -> contract:
  1) Expand: add new columns/tables without breaking old readers/writers.
  2) Migrate: backfill or dual-write where required.
  3) Contract: remove old fields only after cutover and verification.
- Include data backfill scripts if needed.
- Document rollback path for each schema step.

Backend migration rules:
- Preserve route contracts during transition.
- Keep Zod validation and role guards explicit on every endpoint.
- Add telemetry/logging around new code paths for validation.

Frontend migration rules:
- Migrate page/component consumers gradually.
- Keep UX stable (no role-nav regressions, no auth flow regressions).
- Use existing API helpers (`apiJson`, token helpers) instead of parallel implementations.

Verification gates per phase:
- Automated:
  - npm run db:generate (if Prisma changes)
  - npm run db:migrate (if schema changes)
  - npm run test
  - npm run test:web
- Manual:
  - Login and /api/auth/me flow still works
  - Role-based access still enforces 401/403 correctly
  - Core scorecard workflows still function end-to-end

Required final report:
1) Migration phases completed
2) Compatibility/rollback status
3) Contract changes (if any)
4) Test and manual verification evidence
5) Follow-up cleanup TODOs
```

---

## 14) Analytics and Reports You Can Build From Current Database

This section lists report ideas that can be produced directly from existing models (`User`, `Department`, `CorporateKPI`, `IndividualScorecardSelfAssessment`, `AuditLog`, reminders, evidence tables, etc.).

### A) Executive/Strategy Reports

1. **Strategic Period Performance Summary**
   - Scope: active `StrategicPeriod` + `FiscalYear`.
   - Output: KPI counts by perspective, cumulative weighted achievement, status distribution.
2. **Corporate KPI Health Report**
   - Source: `CorporateKPI`, financial values, cascades.
   - Output: on-track/at-risk/off-track lines, target vs actual trend, weight-adjusted impact.
3. **Strategy Alignment Report**
   - Source: `Goal` -> `StrategicObjective` -> `StrategicOutcome` -> `KeyStrategicAction` -> `StrategicKPI`.
   - Output: coverage map showing where strategy nodes have/no KPIs or weak cascade linkage.

### B) Department and Team Performance Reports

1. **Department Scorecard Rollup**
   - Source: `DepartmentKPICascaded`, linked corporate lines.
   - Output: department achievement %, weighted totals, top/bottom departments.
2. **Cross-Department Comparison**
   - Output: perspective balance by department, average score trends, variance analysis.
3. **Manager Accountability Report**
   - Output: KPIs owned/responsible by users and departments, submission timeliness, closure rate.

### C) Individual Performance and Execution Reports

1. **Individual KPI Achievement Report**
   - Source: `IndividualKPICascaded`, `IndividualScorecardSelfAssessment`.
   - Output: monthly, quarterly, cumulative achievement and weighted contribution per employee.
2. **Staff Tier Compliance Report**
   - Source: `staffScorecardTier` + perspective weights.
   - Output: whether assigned KPI weights match policy targets per tier.
3. **Submission Discipline Report**
   - Source: scorecard statuses + update timestamps.
   - Output: draft/submitted/approved/locked rates, late updates, stale scorecards.

### D) PDCA Governance Reports

1. **Plan-Do-Check-Act Completion Index**
   - Composite built from:
     - Plan: hierarchy and KPI setup completeness.
     - Do: monthly update completeness.
     - Check: moderation/approval throughput.
     - Act: corrective narrative and risk handling completion.
2. **Moderation Funnel**
   - Source: scorecard status transitions.
   - Output: Submitted -> Moderated -> Approved -> Locked conversion and bottlenecks.
3. **Corrective Action Effectiveness**
   - Source: evidence narrative fields (blockers, corrective action, timeline) + later performance trend.
   - Output: before/after impact of interventions.

### E) Evidence and Quality Reports

1. **Evidence Quality Scorecard**
   - Source: `EvidenceArtifact` quality flags (`valid`, `complete`, `timely`, `independent`, `confidence`).
   - Output: quality index by user/department/period.
2. **Missing Evidence Report**
   - Output: scorecards without required artifacts or narratives.
3. **Evidence-to-Outcome Correlation**
   - Output: correlation between evidence quality and KPI achievement consistency.

### F) Reminder and Engagement Reports

1. **Reminder Effectiveness Dashboard**
   - Source: `ReminderPreference`, `ReminderSchedule`, `ReminderDispatchLog`.
   - Output: send success rate, delivery failures, open operational backlog.
2. **Behavioral Impact Report**
   - Output: whether reminders improve update timeliness and status progression.
3. **Channel/Frequency Optimization**
   - Output: best-performing reminder cadence by role/team/timezone.

---

## 15) Audit Log Analytics (What You Can Report)

`AuditLog` enables security, compliance, and operational analytics from user actions.

### A) Security and Access Monitoring

1. **Privileged Action Report**
   - Filter actions by elevated roles (`SystemAdmin`, `PMChampion`, `CEO`).
   - Show who changed users, roles, hierarchy, KPI definitions.
2. **Sensitive Entity Change Report**
   - Track modifications on `User`, `Role`, `Department`, KPI entities.
3. **Anomaly Report**
   - Detect unusual spikes in delete/update actions by actor/time window.

### B) Compliance and Governance

1. **Change History by Entity**
   - Reconstruct timeline using `entityType`, `entityId`, `beforeJson`, `afterJson`.
2. **Who-Changed-What Report**
   - Actor-centric audit trail with action, source path, and timestamp.
3. **Policy Violation Signals**
   - Examples: repeated role reassignments, frequent reversals, high-risk deletes.

### C) Process and Operational Analytics

1. **Change Throughput Report**
   - Number of creates/updates/deletes per day/week.
2. **Lead Time to Stabilization**
   - Time from first change to final approved/locked state for related records.
3. **Rework Ratio**
   - Frequency of updates after initial creation (indicates process churn).

### D) Suggested Audit Dashboards

1. **Audit Overview Dashboard**
   - Total actions, top actors, top entity types, action mix trend.
2. **Admin Activity Dashboard**
   - Privileged operations over time, high-impact changes, deletions.
3. **Data Integrity Dashboard**
   - Error-prone entities, rollback-like update patterns, frequent corrections.

### E) Practical Metrics to Start With

- `actions_per_day`
- `create_update_delete_ratio`
- `top_actors_by_change_volume`
- `privileged_action_count`
- `high_risk_delete_count`
- `entity_rework_rate`
- `median_time_between_edits`

### F) Implementation Notes for Analytics

1. Build read-only reporting endpoints (or BI queries) against Prisma models.
2. Start with weekly aggregated tables/materialized views for performance.
3. Keep PII-safe reporting outputs (mask personal fields where needed).
4. Add role-based access to analytics endpoints/dashboards.
5. Define a canonical date dimension (`fiscal year`, `quarter`, `month`) for consistent trend charts.

---

## 16) Prioritized Roadmap - Build All Reports

This roadmap includes **all reports listed above**, sequenced by delivery value, dependency complexity, and data-readiness.

### Phase 1 (Week 1) - Fast Wins and Core Visibility

Goal: quickly provide leadership and operations with actionable visibility using already-available data.

1. Strategic Period Performance Summary  
2. Corporate KPI Health Report  
3. Department Scorecard Rollup  
4. Individual KPI Achievement Report  
5. Submission Discipline Report  
6. Audit Overview Dashboard  
7. Privileged Action Report  
8. Change Throughput Report  
9. Reminder Effectiveness Dashboard  
10. Missing Evidence Report  

Why first:
- Low modeling complexity
- High stakeholder value
- Minimal derived metrics required

### Phase 2 (Week 2) - Governance and Control Layer

Goal: strengthen management controls, moderation visibility, and policy/compliance tracking.

11. Moderation Funnel  
12. Plan-Do-Check-Act Completion Index  
13. Staff Tier Compliance Report  
14. Manager Accountability Report  
15. Who-Changed-What Report  
16. Change History by Entity  
17. Sensitive Entity Change Report  
18. Admin Activity Dashboard  
19. Data Integrity Dashboard  
20. Channel/Frequency Optimization  

Why second:
- Depends on stable basic dashboards
- Requires clearer definitions for governance KPIs
- More cross-entity joins and normalization

### Phase 3 (Week 3) - Comparative and Optimization Analytics

Goal: introduce comparative intelligence and optimization insights for better decision quality.

21. Cross-Department Comparison  
22. Strategy Alignment Report  
23. Evidence Quality Scorecard  
24. Behavioral Impact Report  
25. Corrective Action Effectiveness  
26. Rework Ratio  
27. Lead Time to Stabilization  
28. Policy Violation Signals  
29. Anomaly Report  
30. Top actors / entity rework / edit interval metric pack  

Why third:
- Requires historical trend windows
- Uses composite and derived indicators
- Better accuracy after initial dashboard adoption

### Phase 4 (Week 4+) - Advanced/Decision Intelligence

Goal: deliver advanced insight products that influence long-term strategy and process redesign.

31. Evidence-to-Outcome Correlation  
32. Full KPI impact decomposition by perspective and weight  
33. Predictive risk flags for late/low-quality submissions (if introduced)  
34. Executive strategy drift monitor (hierarchy coverage + performance decay)  

Why last:
- Heavier analytics logic and statistical interpretation
- Benefits from mature baseline data quality
- Needs governance signoff on interpretation model

## 17) Build Backlog Table (All Reports at a Glance)

Use this as implementation backlog and sprint planning reference.

1. Strategic Period Performance Summary - Phase 1 - Executive  
2. Corporate KPI Health Report - Phase 1 - Executive  
3. Strategy Alignment Report - Phase 3 - Executive/PMO  
4. Department Scorecard Rollup - Phase 1 - Managers  
5. Cross-Department Comparison - Phase 3 - Managers/Executive  
6. Manager Accountability Report - Phase 2 - PMO/Executive  
7. Individual KPI Achievement Report - Phase 1 - Managers/HR  
8. Staff Tier Compliance Report - Phase 2 - PMO/HR  
9. Submission Discipline Report - Phase 1 - Managers/PMO  
10. PDCA Completion Index - Phase 2 - Executive/PMO  
11. Moderation Funnel - Phase 2 - PMO  
12. Corrective Action Effectiveness - Phase 3 - Executive/PMO  
13. Evidence Quality Scorecard - Phase 3 - PMO/Compliance  
14. Missing Evidence Report - Phase 1 - Managers/PMO  
15. Evidence-to-Outcome Correlation - Phase 4 - Executive/Analytics  
16. Reminder Effectiveness Dashboard - Phase 1 - Operations  
17. Behavioral Impact Report - Phase 3 - Operations/PMO  
18. Channel/Frequency Optimization - Phase 2 - Operations  
19. Privileged Action Report - Phase 1 - Security/Admin  
20. Sensitive Entity Change Report - Phase 2 - Security/Compliance  
21. Anomaly Report - Phase 3 - Security  
22. Change History by Entity - Phase 2 - Compliance/Audit  
23. Who-Changed-What Report - Phase 2 - Compliance/Audit  
24. Policy Violation Signals - Phase 3 - Compliance/Security  
25. Change Throughput Report - Phase 1 - Operations  
26. Lead Time to Stabilization - Phase 3 - PMO/Operations  
27. Rework Ratio - Phase 3 - PMO/Operations  
28. Audit Overview Dashboard - Phase 1 - Security/Compliance  
29. Admin Activity Dashboard - Phase 2 - Security/Admin  
30. Data Integrity Dashboard - Phase 2 - PMO/Data Governance  
31. KPI impact decomposition - Phase 4 - Executive/Analytics  
32. Predictive risk flags - Phase 4 - PMO/Analytics  
33. Strategy drift monitor - Phase 4 - Executive/PMO  

## 18) Suggested Delivery Sequence Per Sprint

- Sprint 1: deliver top 10 Phase 1 reports
- Sprint 2: deliver all Phase 2 governance/audit reports
- Sprint 3: deliver all Phase 3 optimization/comparison reports
- Sprint 4+: deliver Phase 4 advanced intelligence reports

Implementation recommendation:
- Build reusable query layer first (shared aggregations by fiscal year, department, role, status).
- Then expose dashboards/report endpoints incrementally.

---

## 19) Report Schema Template (Standard for Every Report)

Use this template for each report in the backlog so implementation stays consistent across DB, backend, and frontend.

### A) Blank Template (Copy-Paste Per Report)

```text
Report ID:
Report Name:
Category: [Executive | Department | Individual | Governance | Audit | Evidence | Reminder]
Priority Phase: [Phase 1 | Phase 2 | Phase 3 | Phase 4]

1) Purpose
- Business question this report answers:
- Primary decision this report supports:

2) Audience and Access
- Primary viewers: [roles/teams]
- Access role(s) required in app:
- Data sensitivity classification: [Low | Medium | High]

3) Filters
- Required filters:
- Optional filters:
- Default filter values:
- Time grain: [monthly | quarterly | fiscal-year]

4) Dimensions
- Main grouping dimensions (e.g. department, perspective, role):
- Drill-down dimensions:

5) Metrics
- Metric list with formula definitions:
- Numerator/denominator rules:
- Null/missing-data handling:
- Thresholds (on-track/at-risk/off-track):

6) Data Source Mapping (DB)
- Tables/models used:
- Join keys:
- Required where clauses:
- Data freshness expectation:

7) Query Specification
- Prisma query module/path:
- SQL (if needed for heavy aggregation):
- Pre-aggregation/materialized view needed? [yes/no]

8) Backend Contract
- Endpoint path: [GET /api/reports/...]
- Request query schema (Zod):
- Response DTO shape:
- Error cases (400/401/403/404):

9) Frontend Contract
- Page/route:
- Components/charts:
- Loading/empty/error states:
- Export support: [CSV/PDF/none]

10) Visualization Spec
- Recommended chart type:
- Secondary chart:
- Table columns:
- Sort and highlight rules:

11) Validation and QA
- Unit/API tests:
- Manual test scenario:
- Security checks:
- Performance target (e.g. <1.5s for default filters):

12) Ownership and Lifecycle
- Owner:
- Reviewer:
- Refresh cadence:
- Version/changelog notes:
```

### B) Filled Example (Corporate KPI Health Report)

```text
Report ID: RPT-EXEC-002
Report Name: Corporate KPI Health Report
Category: Executive
Priority Phase: Phase 1

1) Purpose
- Business question this report answers: Which corporate KPIs are on-track vs at-risk vs off-track for the active fiscal year?
- Primary decision this report supports: Where leadership should prioritize corrective action.

2) Audience and Access
- Primary viewers: Executive, PMChampion, SystemAdmin
- Access role(s) required in app: SystemAdmin, PMChampion, CEO, Manager (read-only)
- Data sensitivity classification: Medium

3) Filters
- Required filters: fiscalYearId
- Optional filters: departmentId, perspective, statusBand
- Default filter values: active fiscal year, all departments
- Time grain: monthly + cumulative

4) Dimensions
- Main grouping dimensions: perspective, department, strategic objective
- Drill-down dimensions: KPI title, responsible user

5) Metrics
- KPI count by status band
- Achievement % = cumulativeTotal / targetOutput
- Weighted impact = achievement % * weight
- Risk count = KPIs below threshold (e.g. <80%)
- Null/missing-data handling: if targetOutput=0 then mark metric as N/A

6) Data Source Mapping (DB)
- Tables/models used: CorporateKPI, FinancialKPIValue, DepartmentKPICascaded, CorporateKpiResponsibleUser, FiscalYear
- Join keys: corporateKpiId, fiscalYearId, departmentId
- Required where clauses: fiscalYearId filter + active context filter when requested
- Data freshness expectation: near real-time from OLTP

7) Query Specification
- Prisma query module/path: apps/api/src/app.ts (move to reports module when available)
- SQL (if needed for heavy aggregation): optional for grouped trend performance
- Pre-aggregation/materialized view needed? no (Phase 1)

8) Backend Contract
- Endpoint path: GET /api/reports/corporate-kpi-health
- Request query schema (Zod): fiscalYearId (required), departmentId/perspective/statusBand (optional)
- Response DTO shape: summary cards + grouped trend rows + detail table rows
- Error cases: 400 invalid query, 401 unauthenticated, 403 unauthorized role, 404 fiscal year not found

9) Frontend Contract
- Page/route: /dashboard (executive section) or /executive/reports/corporate-kpi-health
- Components/charts: status cards, stacked bar by perspective, trend line, detail table
- Loading/empty/error states: skeleton, empty-state CTA, actionable error message
- Export support: CSV

10) Visualization Spec
- Recommended chart type: stacked bar (on-track/at-risk/off-track by perspective)
- Secondary chart: monthly trend line (weighted achievement)
- Table columns: KPI, perspective, department, target, actual, achievement%, weight, status
- Sort and highlight rules: default sort by risk descending; highlight off-track rows

11) Validation and QA
- Unit/API tests: query validation, role guard, expected aggregation output
- Manual test scenario: compare 2 known KPIs against raw DB values
- Security checks: role-restricted endpoint, no sensitive fields in payload
- Performance target: <1.5s for default active-year query

12) Ownership and Lifecycle
- Owner: PMO Analytics
- Reviewer: Engineering Lead
- Refresh cadence: on demand (API fetch)
- Version/changelog notes: v1 baseline status logic
```

### C) Implementation Rule

Before coding any report, fill this schema first.  
No report implementation should start without completed sections **5 (Metrics)**, **6 (Data Source Mapping)**, and **8 (Backend Contract)**.

---

## 20) Data Flow Diagram (System-Wide)

### A) End-to-End Data Flow (UI -> API -> DB -> UI)

```mermaid
flowchart LR
    U[User Browser] --> FE[Next.js Frontend Pages]
    FE --> APIClient[apiJson + authJsonHeaders]
    APIClient -->|Bearer JWT| API[Express API]
    API --> MW[withUserContext Middleware]
    MW --> GUARD[requireUser / requireRole]
    GUARD --> VALID[Zod Validation]
    VALID --> ROUTE[Route Handler]
    ROUTE --> PRISMA[Prisma ORM]
    PRISMA --> DB[(PostgreSQL)]
    DB --> PRISMA
    PRISMA --> ROUTE
    ROUTE --> AUDIT[writeAudit optional]
    AUDIT --> ROUTE
    ROUTE --> RESP[JSON Response DTO]
    RESP --> FE
    FE --> VIEW[Charts / Tables / Forms / Navigation]
```

### B) KPI Cascade Data Flow (Planning to Execution)

```mermaid
flowchart TD
    SP[Strategic Period] --> FY[Fiscal Year]
    FY --> G[Goal]
    G --> SO[Strategic Objective]
    SO --> STO[Strategic Outcome]
    STO --> KSA[Key Strategic Action]
    KSA --> SKPI[Strategic KPI]

    FY --> CKPI[Corporate KPI]
    CKPI --> DKPI[Department KPI Cascaded]
    DKPI --> IKPI[Individual KPI Cascaded]
    IKPI --> SA[Self Assessment]
    SA --> EV[Evidence Artifacts + Narrative]
    SA --> MOD[Moderation / Approval / Lock]
```

### C) Audit and Reminder Side Flows

```mermaid
flowchart LR
    MUT[Create/Update/Delete Action] --> AUD[AuditLog]
    AUD --> SEC[Security/Compliance Reports]
    AUD --> OPS[Operational Analytics]

    PREF[ReminderPreference] --> SCH[ReminderSchedule]
    SCH --> DIS[ReminderDispatchLog]
    DIS --> ENG[Engagement/Timeliness Reports]
```

---

## 21) Frontend Page Order by User Role

This reflects the practical navigation order for each role in the current frontend structure.

### A) Default Landing After Login

- `SystemAdmin` -> `/setup`
- `Manager` -> `/dashboard`
- All other roles -> `/pdca`

### B) Recommended Page Order per Role

### 1) SystemAdmin (full setup + governance + monitoring)

1. `/setup` (foundation: users, roles, departments, periods, hierarchy)
2. `/corporate-scorecard`
3. `/corporate-scorecard/staff-tier`
4. `/department-scorecards`
5. `/dashboard`
6. `/staff` (spot checks and support)
7. `/manager` (process oversight)
8. `/moderation`
9. `/executive`
10. `/reminders`
11. `/pdca` (holistic cycle view)

### 2) PMChampion (planning + moderation + performance governance)

1. `/pdca`
2. `/corporate-scorecard`
3. `/corporate-scorecard/staff-tier`
4. `/department-scorecards`
5. `/dashboard`
6. `/manager`
7. `/moderation`
8. `/executive`
9. `/reminders`

### 3) CEO (executive strategy and governance)

1. `/pdca`
2. `/corporate-scorecard`
3. `/corporate-scorecard/staff-tier`
4. `/department-scorecards`
5. `/dashboard`
6. `/moderation`
7. `/executive`
8. `/reminders`

### 4) Manager (department execution + team performance)

1. `/dashboard`
2. `/department-scorecards`
3. `/corporate-scorecard` (context/reference)
4. `/manager`
5. `/executive` (if needed for broader outcomes)
6. `/reminders`
7. `/pdca`

### 5) Employee/Staff (individual execution focus)

1. `/pdca`
2. `/individual-scorecard`
3. `/staff`
4. `/corporate-scorecard` (context visibility)
5. `/department-scorecards` (alignment visibility)
6. `/reminders`

## 22) Role-to-Page Access Matrix (Current Nav Rules)

- `SystemAdmin`: `/pdca`, `/setup`, `/corporate-scorecard`, `/corporate-scorecard/staff-tier`, `/department-scorecards`, `/dashboard`, `/staff`, `/manager`, `/moderation`, `/executive`, `/reminders`
- `PMChampion`: `/pdca`, `/corporate-scorecard`, `/corporate-scorecard/staff-tier`, `/department-scorecards`, `/dashboard`, `/manager`, `/moderation`, `/executive`, `/reminders`
- `CEO`: `/pdca`, `/corporate-scorecard`, `/corporate-scorecard/staff-tier`, `/department-scorecards`, `/dashboard`, `/moderation`, `/executive`, `/reminders`
- `Manager`: `/pdca`, `/corporate-scorecard`, `/corporate-scorecard/staff-tier`, `/department-scorecards`, `/dashboard`, `/manager`, `/executive`, `/reminders`
- `Employee`/`Staff`: `/pdca`, `/corporate-scorecard`, `/corporate-scorecard/staff-tier`, `/department-scorecards`, `/individual-scorecard`, `/staff`, `/reminders`

## 23) Suggested UX Navigation Flow (Cross-Role)

Use this order in UX docs and onboarding:

1. **Plan**: `/setup` (admin only) -> `/corporate-scorecard` -> `/department-scorecards` -> `/individual-scorecard`  
2. **Do**: `/staff` or `/manager` workspaces + `/reminders`  
3. **Check**: `/dashboard` + `/moderation`  
4. **Act**: `/executive` + corrective updates back into planning layers

---

## 24) Swimlane Role Journey Diagram

Use this to onboard users by role and show how each role moves through pages across the PDCA lifecycle.

```mermaid
flowchart LR
    %% SystemAdmin lane
    subgraph SA[SystemAdmin]
      SA1[/login/] --> SA2[/setup/]
      SA2 --> SA3[/corporate-scorecard/]
      SA3 --> SA4[/corporate-scorecard/staff-tier/]
      SA4 --> SA5[/department-scorecards/]
      SA5 --> SA6[/dashboard/]
      SA6 --> SA7[/moderation/]
      SA7 --> SA8[/executive/]
      SA8 --> SA9[/reminders/]
      SA9 --> SA10[/pdca/]
    end

    %% PMChampion lane
    subgraph PM[PMChampion]
      PM1[/login/] --> PM2[/pdca/]
      PM2 --> PM3[/corporate-scorecard/]
      PM3 --> PM4[/corporate-scorecard/staff-tier/]
      PM4 --> PM5[/department-scorecards/]
      PM5 --> PM6[/dashboard/]
      PM6 --> PM7[/manager/]
      PM7 --> PM8[/moderation/]
      PM8 --> PM9[/executive/]
      PM9 --> PM10[/reminders/]
    end

    %% CEO lane
    subgraph CEO[CEO]
      C1[/login/] --> C2[/pdca/]
      C2 --> C3[/corporate-scorecard/]
      C3 --> C4[/department-scorecards/]
      C4 --> C5[/dashboard/]
      C5 --> C6[/moderation/]
      C6 --> C7[/executive/]
      C7 --> C8[/reminders/]
    end

    %% Manager lane
    subgraph MG[Manager]
      M1[/login/] --> M2[/dashboard/]
      M2 --> M3[/department-scorecards/]
      M3 --> M4[/manager/]
      M4 --> M5[/corporate-scorecard/]
      M5 --> M6[/executive/]
      M6 --> M7[/reminders/]
      M7 --> M8[/pdca/]
    end

    %% Employee/Staff lane
    subgraph ST[Employee / Staff]
      S1[/login/] --> S2[/pdca/]
      S2 --> S3[/individual-scorecard/]
      S3 --> S4[/staff/]
      S4 --> S5[/corporate-scorecard/]
      S5 --> S6[/department-scorecards/]
      S6 --> S7[/reminders/]
    end
```

### Journey Notes

- The diagram shows **recommended journey order**, not strict forced routing.
- Actual access is still enforced by backend role checks; hidden nav alone is not security.
- For onboarding, start each role with lane-specific top 3 pages before exposing full navigation.
npm run dev:all
If a port is stuck, you can use:


npm run dev:all:clean
That clears anything on 3000/3001 and starts fresh.

Separate note: npx prisma migrate deploy failed at the repo root because Prisma lives under apps/api. Use the workspace script instead:

npm run db:migrate:deploy