export type InitiativeDisplaySortItem = {
  title: string;
  technicalCommitteeId?: string | null;
  technicalCommittee?: { code?: string | null } | null;
};

export type TechnicalCommitteeCodeRef = {
  id: string;
  code: string;
};

export function resolveInitiativeTcCode(
  item: InitiativeDisplaySortItem,
  technicalCommittees: TechnicalCommitteeCodeRef[] = []
): string {
  const nested = item.technicalCommittee?.code?.trim();
  if (nested) return nested;
  const id = item.technicalCommitteeId?.trim();
  if (!id) return "";
  return technicalCommittees.find((tc) => tc.id === id)?.code?.trim() ?? "";
}

function compareLocale(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/**
 * Display order for initiatives.
 * - Standards KPI lists: by TC code ascending, then title.
 * - Normal KPI lists: by title A→Z.
 * - Flat mixed lists (`mode: "flat"`): rows with a TC code sort by code first,
 *   then title-only rows by title (spec: TC code when present else title).
 */
export function sortInitiativesForDisplay<T extends InitiativeDisplaySortItem>(
  initiatives: T[],
  options: {
    isStandardsKpi?: boolean;
    mode?: "flat";
    technicalCommittees?: TechnicalCommitteeCodeRef[];
  } = {}
): T[] {
  const committees = options.technicalCommittees ?? [];
  const isStandards = Boolean(options.isStandardsKpi);
  const isFlat = options.mode === "flat";

  return [...initiatives].sort((left, right) => {
    const leftCode = resolveInitiativeTcCode(left, committees);
    const rightCode = resolveInitiativeTcCode(right, committees);

    if (isStandards) {
      if (leftCode || rightCode) {
        const byCode = compareLocale(leftCode, rightCode);
        if (byCode !== 0) return byCode;
      }
      return compareLocale(left.title.trim(), right.title.trim());
    }

    if (isFlat && (leftCode || rightCode)) {
      if (leftCode && rightCode) {
        const byCode = compareLocale(leftCode, rightCode);
        if (byCode !== 0) return byCode;
        return compareLocale(left.title.trim(), right.title.trim());
      }
      if (leftCode) return -1;
      return 1;
    }

    return compareLocale(left.title.trim(), right.title.trim());
  });
}

export function initiativeMatchesSearch(
  haystacks: Array<string | null | undefined>,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return haystacks.some((value) => (value ?? "").toLowerCase().includes(needle));
}
