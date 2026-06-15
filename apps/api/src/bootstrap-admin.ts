import "dotenv/config";
import { prisma } from "./prisma.js";
import { hashPassword } from "./password.js";
import { consolidateLegacyRoles } from "./role-migration.js";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "securepass1";
const ADMIN_NAME = process.env.ADMIN_NAME ?? "Admin";
const ADMIN_ROLE = process.env.ADMIN_ROLE ?? "SystemAdmin";

async function main() {
  if (ADMIN_PASSWORD.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }

  await consolidateLegacyRoles(prisma);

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

  console.log(
    `Bootstrap complete. Email: ${user.email}, role: ${ADMIN_ROLE}. Password is set from ADMIN_PASSWORD/default.`
  );
}

main()
  .catch((error) => {
    console.error("Bootstrap failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
