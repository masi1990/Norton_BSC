import { PrismaClient } from "#prisma";

const WRITE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany"
]);

function createPrismaClient(): PrismaClient {
  const base = new PrismaClient();

  if (process.env.VITEST === "true") {
    return base.$extends({
      query: {
        $allModels: {
          async $allOperations({ operation, query, args }) {
            if (WRITE_OPERATIONS.has(operation)) {
              throw new Error("Database writes are blocked during tests.");
            }
            return query(args);
          }
        }
      }
    }) as unknown as PrismaClient;
  }

  return base;
}

export const prisma = createPrismaClient();
