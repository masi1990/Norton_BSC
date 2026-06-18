import "dotenv/config";
import { prisma } from "./prisma.js";

/**
 * Seeds a coherent demo dataset (departments, users, FY 2026, corporate KPIs,
 * cascades, scorecards with months, evidence, preliminary reviews) against a
 * RUNNING dev API (localhost:3001) using dev auth headers.
 *
 * Run after reset: CONFIRM_RESET=1 npx tsx src/reset-app-data.ts && npx tsx src/seed-demo.ts
 */
const API = process.env.SEED_API_URL ?? "http://localhost:3001";
const PASSWORD = "securepass1";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

type Json = Record<string, unknown>;

const call = async <T = Json>(
  method: string,
  path: string,
  user: { id: string; role: string },
  body?: unknown
): Promise<T> => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-user-id": user.id,
      "x-user-role": user.role
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
};

async function main() {
  const adminUser = await prisma.user.findFirstOrThrow({
    where: { role: { name: "SystemAdmin" } }
  });
  const admin = { id: adminUser.id, role: "SystemAdmin" };

  console.log("Creating roles…");
  const roles: Record<string, { id: string }> = {};
  for (const name of ["CEO", "Manager", "Employee"]) {
    roles[name] = await call<{ id: string }>("POST", "/api/ref/roles", admin, { name });
  }

  console.log("Creating departments…");
  const standards = await call<{ id: string }>("POST", "/api/ref/departments", admin, { name: "Standards" });
  const conformity = await call<{ id: string }>("POST", "/api/ref/departments", admin, { name: "Conformity Assessment" });
  const capacity = await call<{ id: string }>("POST", "/api/ref/departments", admin, { name: "Capacity Building" });

  console.log("Creating users…");
  const mkUser = (payload: Json) =>
    call<{ id: string }>("POST", "/api/ref/users", admin, { password: PASSWORD, ...payload });
  const jeruto = await mkUser({
    email: "jerutom@arso-oran.org", name: "Jeruto Masiror", roleId: roles.CEO!.id,
    staffScorecardTier: "TopManagement", departmentId: standards.id
  });
  const john = await mkUser({
    email: "john@example.com", name: "John Doe", roleId: roles.Manager!.id,
    staffScorecardTier: "Middle", departmentId: standards.id
  });
  const mary = await mkUser({
    email: "mary@example.com", name: "Mary Doe", roleId: roles.Employee!.id,
    staffScorecardTier: "Normal", departmentId: standards.id
  });
  const peter = await mkUser({
    email: "peter@example.com", name: "Peter Okello", roleId: roles.Employee!.id,
    staffScorecardTier: "Normal", departmentId: conformity.id
  });
  const amina = await mkUser({
    email: "amina@example.com", name: "Amina Yusuf", roleId: roles.Employee!.id,
    staffScorecardTier: "Normal", departmentId: capacity.id
  });

  const ceo = { id: jeruto.id, role: "CEO" };
  const manager = { id: john.id, role: "Manager" };

  console.log("Creating strategic period and fiscal year…");
  const period = await call<{ id: string }>("POST", "/api/ref/strategic-periods", admin, {
    name: "Strategic Plan 2026–2030", startYear: 2026, endYear: 2030, startMonth: 7, endMonth: 6
  });
  const fy = await call<{ id: string }>("POST", "/api/ref/fiscal-years", admin, {
    year: 2026, strategicPeriodId: period.id
  });

  console.log("Creating corporate KPIs…");
  type KpiSeed = {
    title: string;
    perspective: string;
    measure: string;
    targetOutput: number;
    weight: number;
    initiatives: Array<{ title: string; targetOutput: number }>;
    monthlyScale: number;
  };
  const kpiSeeds: KpiSeed[] = [
    {
      title: "Absorption of the allocated funds", perspective: "Financial", measure: "Currency",
      targetOutput: 12_345_600, weight: 15,
      initiatives: [
        { title: "Workshops", targetOutput: 5_000_000 },
        { title: "Operations", targetOutput: 7_345_600 }
      ],
      monthlyScale: 950_000
    },
    {
      title: "Member-state satisfaction rate", perspective: "Customer", measure: "Percentage",
      targetOutput: 90, weight: 20,
      initiatives: [{ title: "Annual satisfaction survey", targetOutput: 90 }],
      monthlyScale: 86
    },
    {
      title: "Standards harmonized", perspective: "InternalProcess", measure: "Number",
      targetOutput: 60, weight: 40,
      initiatives: [
        { title: "Technical committees", targetOutput: 40 },
        { title: "Public review", targetOutput: 20 }
      ],
      monthlyScale: 5
    },
    {
      title: "Audits completed on schedule", perspective: "InternalProcess", measure: "Percentage",
      targetOutput: 95, weight: 15,
      initiatives: [{ title: "Audit programme", targetOutput: 95 }],
      monthlyScale: 92
    },
    {
      title: "Staff trained on QMS", perspective: "LearningAndGrowth", measure: "Number",
      targetOutput: 40, weight: 10,
      initiatives: [{ title: "Training plan", targetOutput: 40 }],
      monthlyScale: 3
    }
  ];

  const departmentLineIds: Array<{ kpiIdx: number; initiativeTitle: string; departmentId: string; departmentKpiId: string }> = [];
  for (let i = 0; i < kpiSeeds.length; i += 1) {
    const seed = kpiSeeds[i]!;
    const kpi = await call<{ id: string }>("POST", "/api/kpis/corporate", manager, {
      title: seed.title,
      strategicObjective: "Advance harmonized standards across the region",
      specificObjective: seed.title,
      perspective: seed.perspective,
      measure: seed.measure,
      targetOutput: seed.targetOutput,
      weight: seed.weight,
      fiscalYearId: fy.id,
      applicabilityScope: "AllDepartments",
      autoExpandDepartments: false
    });
    for (const init of seed.initiatives) {
      await call("POST", `/api/kpis/corporate/${kpi.id}/initiatives`, manager, {
        title: init.title, targetOutput: init.targetOutput, sortOrder: 10
      });
    }
    const rows = await call<Array<{ id: string; departmentId: string; corporateKpiInitiativeId: string }>>(
      "POST", "/api/kpis/cascade/departments", manager,
      { corporateKpiId: kpi.id, departmentIds: [standards.id, conformity.id, capacity.id] }
    );
    const initiatives = await prisma.corporateKpiInitiative.findMany({ where: { corporateKpiId: kpi.id } });
    const initTitleById = new Map(initiatives.map((row) => [row.id, row.title]));
    for (const row of rows) {
      departmentLineIds.push({
        kpiIdx: i,
        initiativeTitle: initTitleById.get(row.corporateKpiInitiativeId) ?? "",
        departmentId: row.departmentId,
        departmentKpiId: row.id
      });
    }
  }

  const lineFor = (kpiIdx: number, departmentId: string, initiativeTitle?: string) => {
    const row = departmentLineIds.find(
      (entry) =>
        entry.kpiIdx === kpiIdx &&
        entry.departmentId === departmentId &&
        (initiativeTitle === undefined || entry.initiativeTitle === initiativeTitle)
    );
    if (!row) throw new Error(`No department line for kpi ${kpiIdx} dept ${departmentId} ${initiativeTitle ?? ""}`);
    return row.departmentKpiId;
  };

  console.log("Assigning individuals…");
  type Assignment = { userId: string; role: string; departmentKpiId: string; weight: number; months?: number[] };
  const monthsFor = (scale: number, count: number) =>
    Array.from({ length: 12 }, (_, idx) =>
      idx < count ? Math.round(scale * (0.85 + ((idx * 7) % 5) * 0.06)) : 0
    );

  const assignments: Assignment[] = [
    // CEO carries every KPI line (their scorecard doubles as departmental / corporate view).
    { userId: jeruto.id, role: "CEO", departmentKpiId: lineFor(0, standards.id, "Operations"), weight: 15, months: monthsFor(kpiSeeds[0]!.monthlyScale, 9) },
    { userId: jeruto.id, role: "CEO", departmentKpiId: lineFor(1, standards.id), weight: 20, months: monthsFor(kpiSeeds[1]!.monthlyScale, 9) },
    { userId: jeruto.id, role: "CEO", departmentKpiId: lineFor(2, standards.id, "Technical committees"), weight: 40, months: monthsFor(kpiSeeds[2]!.monthlyScale, 9) },
    { userId: jeruto.id, role: "CEO", departmentKpiId: lineFor(3, standards.id), weight: 15, months: monthsFor(kpiSeeds[3]!.monthlyScale, 9) },
    { userId: jeruto.id, role: "CEO", departmentKpiId: lineFor(4, standards.id), weight: 10, months: monthsFor(kpiSeeds[4]!.monthlyScale, 9) },

    { userId: john.id, role: "Manager", departmentKpiId: lineFor(2, standards.id, "Public review"), weight: 30, months: monthsFor(kpiSeeds[2]!.monthlyScale, 6) },
    { userId: john.id, role: "Manager", departmentKpiId: lineFor(3, standards.id), weight: 20, months: monthsFor(kpiSeeds[3]!.monthlyScale, 6) },

    { userId: mary.id, role: "Employee", departmentKpiId: lineFor(0, standards.id, "Workshops"), weight: 10, months: monthsFor(kpiSeeds[0]!.monthlyScale, 6) },
    { userId: mary.id, role: "Employee", departmentKpiId: lineFor(2, standards.id, "Technical committees"), weight: 40, months: monthsFor(kpiSeeds[2]!.monthlyScale, 6) },
    { userId: mary.id, role: "Employee", departmentKpiId: lineFor(4, standards.id), weight: 20, months: monthsFor(kpiSeeds[4]!.monthlyScale, 6) },

    { userId: peter.id, role: "Employee", departmentKpiId: lineFor(1, conformity.id), weight: 20, months: monthsFor(kpiSeeds[1]!.monthlyScale, 6) },
    { userId: peter.id, role: "Employee", departmentKpiId: lineFor(3, conformity.id), weight: 30, months: monthsFor(kpiSeeds[3]!.monthlyScale, 6) },

    // Amina has assignments but no recorded months yet — stays "Not self evaluated".
    { userId: amina.id, role: "Employee", departmentKpiId: lineFor(4, capacity.id), weight: 30 },
    { userId: amina.id, role: "Employee", departmentKpiId: lineFor(1, capacity.id), weight: 20 }
  ];

  const scorecardByUserLine = new Map<string, string>();
  for (const assignment of assignments) {
    await call("POST", "/api/kpis/cascade/individuals", manager, {
      departmentKpiId: assignment.departmentKpiId,
      userIds: [assignment.userId],
      fiscalYearId: fy.id
    });
    const row = await prisma.individualKPICascaded.findUniqueOrThrow({
      where: {
        departmentKpiId_userId_fiscalYearId: {
          departmentKpiId: assignment.departmentKpiId,
          userId: assignment.userId,
          fiscalYearId: fy.id
        }
      },
      include: { scorecards: true }
    });
    // Weight policy validation is bypassed deliberately for demo data.
    await prisma.individualKPICascaded.update({
      where: { id: row.id },
      data: { weight: assignment.weight }
    });
    const scorecard = row.scorecards[0]!;
    await prisma.individualScorecardSelfAssessment.update({
      where: { id: scorecard.id },
      data: { weight: assignment.weight }
    });
    scorecardByUserLine.set(`${assignment.userId}:${assignment.departmentKpiId}`, scorecard.id);

    if (assignment.months) {
      const body = Object.fromEntries(assignment.months.map((value, idx) => [`month${idx + 1}`, value]));
      await call("PATCH", `/api/scorecards/${scorecard.id}/months`,
        { id: assignment.userId, role: assignment.role }, body);
    }
  }

  console.log("Adding evidence for Mary…");
  const maryScorecardId = scorecardByUserLine.get(`${mary.id}:${lineFor(0, standards.id, "Workshops")}`)!;
  const maryUser = { id: mary.id, role: "Employee" };
  await call("POST", `/api/scorecards/${maryScorecardId}/evidence/upload`, maryUser, {
    fileName: "q1-workshop-report.png",
    mimeType: "image/png",
    dataBase64: TINY_PNG_BASE64
  });
  await call("POST", `/api/scorecards/${maryScorecardId}/narrative`, maryUser, {
    summary: "Q1 workshops delivered in three member states; absorption on track.",
    blockers: "Late disbursement for the second workshop window.",
    correctiveAction: "Front-load procurement for Q2 workshop venues.",
    timeline: "Apply from month 4 onwards."
  });

  console.log("Adding preliminary reviews…");
  const review1 = await call<{ id: string }>(
    "POST", `/api/scorecards/${maryScorecardId}/preliminary-reviews`, manager,
    { comment: "Please align your workshop absorption figures with the finance ledger before moderation." }
  );
  await call("POST", `/api/preliminary-reviews/${review1.id}/comments`, maryUser, {
    comment: "Reconciled with finance — updated month 3 to the ledger figure."
  });

  const peterScorecardId = scorecardByUserLine.get(`${peter.id}:${lineFor(3, conformity.id)}`)!;
  const review2 = await call<{ id: string }>(
    "POST", `/api/scorecards/${peterScorecardId}/preliminary-reviews`, manager,
    { comment: "Good progress — coordinate the audit evidence format with Mary so the pack is consistent." }
  );
  await call("PATCH", `/api/preliminary-reviews/${review2.id}`, manager, { status: "Closed" });

  console.log("Done. Sign in with:");
  console.log(`  admin@example.com / ${PASSWORD} (SystemAdmin)`);
  console.log(`  jerutom@arso-oran.org / ${PASSWORD} (CEO)`);
  console.log(`  john@example.com / ${PASSWORD} (Manager)`);
  console.log(`  mary@example.com, peter@example.com, amina@example.com / ${PASSWORD} (Employees)`);
  void ceo;
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
