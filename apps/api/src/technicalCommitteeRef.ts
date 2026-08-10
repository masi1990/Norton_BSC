/** Normalize TC code for storage and duplicate checks. */
export function normalizeTechnicalCommitteeCode(code: string): string {
  return code.trim().replace(/\s+/g, " ");
}

export type TechnicalCommitteeCodeLookup = {
  findFirst(args: {
    where: { code: { equals: string; mode: "insensitive" }; NOT?: { id: string } };
  }): Promise<{ id: string; code: string } | null>;
};

/** Returns a user-facing error when another committee already uses this code. */
export async function findTechnicalCommitteeCodeConflict(
  db: TechnicalCommitteeCodeLookup,
  code: string,
  excludeId?: string
): Promise<string | null> {
  const normalized = normalizeTechnicalCommitteeCode(code);
  if (!normalized) return "Committee code is required";

  const existing = await db.findFirst({
    where: {
      code: { equals: normalized, mode: "insensitive" },
      ...(excludeId ? { NOT: { id: excludeId } } : {})
    }
  });
  if (!existing) return null;
  if (existing.code === normalized) {
    return `A technical committee with code "${existing.code}" already exists`;
  }
  return `A technical committee with code "${existing.code}" already exists (codes are case-insensitive)`;
}
