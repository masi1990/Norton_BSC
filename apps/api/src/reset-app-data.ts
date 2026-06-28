import "dotenv/config";
import { prisma } from "./prisma.js";
import { hashPassword } from "./password.js";

/**
 * Clears all PMS-BSC app data.
 *
 *   CONFIRM_RESET=1 npx tsx src/reset-app-data.ts          — wipe + recreate default SystemAdmin
 *   CONFIRM_RESET=1 npx tsx src/reset-app-data.ts --empty  — wipe only; no users, roles, or seed data
 */
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "securepass1";
const ADMIN_NAME = process.env.ADMIN_NAME ?? "Admin";
const ADMIN_ROLE = process.env.ADMIN_ROLE ?? "SystemAdmin";

const emptyOnly = process.argv.includes("--empty");

async function truncateAll() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "AppNotification",
      "ActPerformanceDecision",
      "IndividualCardSignature",
      "CorporateCardSignature",
      "PreliminaryReviewComment",
      "PreliminaryReview",
      "EvidenceArtifact",
      "EvidenceNarrative",
      "StandardsStageEvent",
      "StandardsProjectProgress",
      "IndividualScorecardSelfAssessment",
      "IndividualKPICascaded",
      "DepartmentKPICascaded",
      "FinancialKPIValue",
      "CorporateKpiInitiativeResponsibleUser",
      "CorporateKpiInitiative",
      "CorporateKpiRisk",
      "CorporateKpiResponsibleUser",
      "CorporateKpiApplicableDepartment",
      "StrategicKPI",
      "KeyStrategicAction",
      "StrategicOutcome",
      "StrategicObjective",
      "Goal",
      "CorporateKPI",
      "TechnicalCommittee",
      "FiscalYear",
      "StrategicPeriod",
      "ReminderSchedule",
      "ReminderDispatchLog",
      "ReminderPreference",
      "AuditLog",
      "User",
      "Department",
      "Role"
    RESTART IDENTITY CASCADE
  `);
}

async function bootstrapAdmin() {
  if (ADMIN_PASSWORD.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }
  const role = await prisma.role.upsert({
    where: { name: ADMIN_ROLE },
    create: { name: ADMIN_ROLE },
    update: {}
  });
  const passwordHash = await hashPassword(ADMIN_PASSWORD);
  const user = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    create: {
      email: ADMIN_EMAIL,
      name: ADMIN_NAME,
      roleId: role.id,
      passwordHash
    },
    update: {
      name: ADMIN_NAME,
      roleId: role.id,
      passwordHash
    }
  });
  return user;
}

async function main() {
  if (process.env.CONFIRM_RESET !== "1") {
    console.error(
      "Refusing to wipe the database without CONFIRM_RESET=1.\n" +
        "This protects manual dev/demo data. To proceed anyway:\n\n" +
        "  CONFIRM_RESET=1 npm run db:reset-app-data\n"
    );
    process.exitCode = 1;
    return;
  }
  console.log("Truncating all application tables…");
  await truncateAll();
  if (emptyOnly) {
    console.log(
      "Reset complete. Database is empty — no users, roles, departments, KPIs, or other data."
    );
    console.log("Create your first admin via /setup or: npm run bootstrap-admin");
    return;
  }
  console.log("Recreating default Super Admin…");
  const user = await bootstrapAdmin();
  console.log(
    `Reset complete. Sign in as ${user.email} (role: ${ADMIN_ROLE}). Password: env ADMIN_PASSWORD or default from script.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
