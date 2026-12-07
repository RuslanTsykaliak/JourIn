// Engagement domain: streak milestones. No React, Next, Prisma or browser APIs here.

export const MILESTONES: readonly number[] = [7, 30, 365, 1461];

export type MilestoneDecision = { show: boolean; shown: number[] };

/**
 * Decide whether reaching `streak` shows the milestone popup, given the milestones already shown
 * in this run. A popup shows once per milestone reached. A streak below a recorded milestone
 * means the run ended, so that milestone can show again when it is reached again.
 */
export function decideMilestonePopup(streak: number, shown: readonly number[]): MilestoneDecision {
  if (!Number.isInteger(streak) || streak < 0) return { show: false, shown: [...shown] };
  const kept = shown.filter(milestone => milestone <= streak);
  if (MILESTONES.includes(streak) && !kept.includes(streak)) {
    return { show: true, shown: [...kept, streak] };
  }
  return { show: false, shown: kept };
}
