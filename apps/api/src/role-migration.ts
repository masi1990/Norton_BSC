import type { PrismaClient } from "@prisma/client";

/**
 * Ensures only canonical roles exist: migrates Staff→Employee, PMChampion→Manager,
 * then removes legacy Role rows. Safe to run on every API startup (idempotent).
 */
export async function consolidateLegacyRoles(prisma: PrismaClient): Promise<void> {
  const ensure = async (name: string) => {
    await prisma.role.upsert({
      where: { name },
      create: { name },
      update: {}
    });
  };

  for (const name of ["SystemAdmin", "CEO", "Manager", "Employee"]) {
    await ensure(name);
  }

  const employee = await prisma.role.findUnique({ where: { name: "Employee" } });
  const manager = await prisma.role.findUnique({ where: { name: "Manager" } });
  const staff = await prisma.role.findUnique({ where: { name: "Staff" } });
  const pm = await prisma.role.findUnique({ where: { name: "PMChampion" } });

  if (staff && employee) {
    await prisma.user.updateMany({ where: { roleId: staff.id }, data: { roleId: employee.id } });
    try {
      await prisma.role.delete({ where: { id: staff.id } });
    } catch {
      // still referenced — leave for a later cleanup
    }
  }

  if (pm && manager) {
    await prisma.user.updateMany({ where: { roleId: pm.id }, data: { roleId: manager.id } });
    try {
      await prisma.role.delete({ where: { id: pm.id } });
    } catch {
      // still referenced
    }
  }
}
