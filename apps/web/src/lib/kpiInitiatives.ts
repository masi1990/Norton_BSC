export type KpiMeasure = "Number" | "Percentage" | "Currency";

/** Parent KPI target from child initiatives: Percentage → average; Number/Currency → sum. */
export function rollupInitiativeTargetOutputs(
  measure: KpiMeasure | string,
  targetOutputs: Array<string | number | null | undefined>
): number {
  if (targetOutputs.length === 0) {
    return 0;
  }
  const values = targetOutputs.map((value) => Math.max(0, Number(value) || 0));
  const total = values.reduce((a, b) => a + b, 0);
  const rolled = measure === "Percentage" ? total / values.length : total;
  return Number(rolled.toFixed(4));
}

export function isLineInitiativeTitle(
  corporate: { title: string; specificObjective?: string | null },
  initiativeTitle: string
) {
  return initiativeTitle === corporate.specificObjective || initiativeTitle === corporate.title;
}

/** Real child initiatives only — empty when the KPI is a standalone line (placeholder initiative). */
export function realInitiativesForCorporate<T extends { title: string }>(
  corporate: { title: string; specificObjective?: string | null },
  initiatives: T[]
): T[] {
  const real = initiatives.filter((row) => !isLineInitiativeTitle(corporate, row.title));
  return real.length > 0 ? real : [];
}

type InitiativeAssignment = {
  corporateTitle: string;
  specificObjective?: string | null;
  initiativeTitle?: string | null;
  initiatives?: Array<{ title: string }> | null;
};

/** Initiative rows to show under a parent KPI (excludes standalone placeholder lines). */
export function visibleInitiativeAssignments<T extends InitiativeAssignment>(children: T[]): T[] {
  if (children.length === 0) return [];
  const corp = {
    title: children[0].corporateTitle,
    specificObjective: children[0].specificObjective ?? null
  };
  const real = realInitiativesForCorporate(corp, children[0].initiatives ?? []);
  if (real.length === 0) return [];
  const realTitles = new Set(real.map((row) => row.title));
  return children.filter((row) => row.initiativeTitle && realTitles.has(row.initiativeTitle));
}

function corporateFromAssignments<T extends InitiativeAssignment>(children: T[]) {
  return {
    title: children[0].corporateTitle,
    specificObjective: children[0].specificObjective ?? null,
    initiatives: children[0].initiatives ?? []
  };
}

/** True when the KPI has no real child initiatives (standalone line). */
export function isStandaloneKpiGroup<T extends InitiativeAssignment>(children: T[]): boolean {
  if (children.length === 0) return false;
  const corp = corporateFromAssignments(children);
  return realInitiativesForCorporate(corp, corp.initiatives).length === 0;
}

/** Rows to render under a parent KPI — real initiatives only (standalone lines stay on the parent row). */
export function displayAssignmentRows<T extends InitiativeAssignment>(children: T[]): T[] {
  return visibleInitiativeAssignments(children);
}
