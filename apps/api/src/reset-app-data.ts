import "dotenv/config";
import { prisma } from "./prisma.js";
import { hashPassword } from "./password.js";

/**
 * Clears all PMS-BSC app data.
 *
 *   npm run db:reset-app-data:confirm   — wipe + recreate default SystemAdmin
 *   npm run db:reset-empty:confirm      — wipe only; no users, roles, or seed data
 *
 * Or pass --confirm (or CONFIRM_RESET=1 on Unix / $env:CONFIRM_RESET=1 in PowerShell).
 */
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "securepass1";
const ADMIN_NAME = process.env.ADMIN_NAME ?? "Admin";
const ADMIN_ROLE = process.env.ADMIN_ROLE ?? "SystemAdmin";

const emptyOnly = process.argv.includes("--empty");
const confirmed =
  process.argv.includes("--confirm") || process.env.CONFIRM_RESET === "1";

async function truncateAll() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "AppNotification",
      "ActPerformanceDecision",
      "CorporateModeratedCardApproval",
      "CorporateKpiModeratedPerformance",
      "IndividualCardSignature",
      "PreliminaryReviewComment",
      "PreliminaryReview",
      "EvidenceArtifact",
      "EvidenceNarrative",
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
  if (!confirmed) {
    console.error(
      "Refusing to wipe the database without explicit confirmation.\n" +
        "This protects manual dev/demo data. To proceed anyway:\n\n" +
        "  npm run db:reset-app-data:confirm\n" +
        "  npm run db:reset-empty:confirm\n\n" +
        "Or: CONFIRM_RESET=1 npm run db:reset-app-data (Unix)\n" +
        "Or: $env:CONFIRM_RESET=1; npm run db:reset-app-data (PowerShell)\n"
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
