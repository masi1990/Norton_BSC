import "dotenv/config";
import { app } from "./app.js";
import { prisma } from "./prisma.js";
import { consolidateLegacyRoles } from "./role-migration.js";
import { startReminderScheduler } from "./reminderScheduler.js";

const port = Number(process.env.PORT || 3001);

void (async () => {
  try {
    await consolidateLegacyRoles(prisma);
  } catch (e) {
    console.error("Role consolidation failed:", e);
    process.exit(1);
  }
  app.listen(port, () => {
    console.log(`PMS-BSC API listening on ${port}`);
    startReminderScheduler();
  });
})();
