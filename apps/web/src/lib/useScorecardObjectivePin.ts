"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  frozenTierHint,
  resolveScorecardFreezeTier,
  type ScorecardFreezeTier
} from "@/lib/scorecardTableLayout";

export const SCORECARD_PIN_OBJECTIVES_KEY = "scorecard-pin-objectives";

export function useScorecardObjectivePin(options?: { wideMonthView?: boolean; containerWidth?: number }) {
  const [pinObjectives, setPinObjectives] = useState(true);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SCORECARD_PIN_OBJECTIVES_KEY);
      if (stored === "false") setPinObjectives(false);
    } catch {
      /* ignore */
    }
  }, []);

  const setPinObjectivesPersisted = useCallback((next: boolean) => {
    setPinObjectives(next);
    try {
      localStorage.setItem(SCORECARD_PIN_OBJECTIVES_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  const freezeTier = useMemo(
    () =>
      resolveScorecardFreezeTier(options?.containerWidth ?? 0, {
        pinObjectives,
        wideMonthView: options?.wideMonthView ?? false
      }),
    [options?.containerWidth, options?.wideMonthView, pinObjectives]
  );

  const freezeTierMessage = frozenTierHint(freezeTier);

  return {
    pinObjectives,
    setPinObjectives: setPinObjectivesPersisted,
    freezeTier,
    freezeTierMessage
  };
}

export type { ScorecardFreezeTier };
