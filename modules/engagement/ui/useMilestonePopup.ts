'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { decideMilestonePopup } from '../domain/milestones';
import { localMilestoneLog, type MilestoneScope } from '../adapters/localMilestoneLog';

/**
 * The streak milestone popup. Call observeStreak with each streak the page learns
 * (load or save). `scope` is null while the session is loading: nothing is shown or written.
 */
export function useMilestonePopup(scope: MilestoneScope | null) {
  const [showRewardPopup, setShowRewardPopup] = useState(false);
  // Async streak checks must use the scope that is current when they finish.
  const scopeRef = useRef(scope);
  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);

  const observeStreak = useCallback((streak: number) => {
    const current = scopeRef.current;
    if (!current) return;
    const before = localMilestoneLog.read(current);
    const decision = decideMilestonePopup(streak, before);
    if (decision.shown.length !== before.length || decision.shown.some((m, i) => m !== before[i])) {
      localMilestoneLog.write(current, decision.shown); // record first, so a reload can't show it twice
    }
    if (decision.show) setShowRewardPopup(true);
  }, []);

  const closePopup = useCallback(() => setShowRewardPopup(false), []);

  return { showRewardPopup, closePopup, observeStreak };
}
