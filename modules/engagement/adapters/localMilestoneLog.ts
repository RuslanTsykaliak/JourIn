import { MILESTONES } from '../domain/milestones';

/** Whose milestones: the guest in this browser, or one account. Kept apart. */
export type MilestoneScope = { kind: 'guest' } | { kind: 'user'; userId: string };

/** Before US041 one key held `<streak>-<date>` for everyone. Read once to seed, never deleted. */
export const LEGACY_MILESTONE_KEY = 'jourin_last_shown_milestone';

export function milestoneLogKey(scope: MilestoneScope): string {
  return scope.kind === 'guest' ? 'jourin_milestones_shown:guest' : `jourin_milestones_shown:user:${scope.userId}`;
}

const isMilestoneNumber = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

function legacySeed(): number[] {
  const legacy = localStorage.getItem(LEGACY_MILESTONE_KEY);
  const streak = Number(legacy?.split('-')[0]);
  return MILESTONES.includes(streak) ? [streak] : [];
}

/** Milestones already shown, per scope, in this browser's storage. Storage errors never throw. */
export const localMilestoneLog = {
  read(scope: MilestoneScope): number[] {
    try {
      const raw = localStorage.getItem(milestoneLogKey(scope));
      if (raw === null) return legacySeed();
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isMilestoneNumber) : [];
    } catch {
      return [];
    }
  },

  write(scope: MilestoneScope, shown: number[]): void {
    try {
      localStorage.setItem(milestoneLogKey(scope), JSON.stringify(shown));
    } catch {
      // Storage full or blocked: the popup may show again later; never break the page.
    }
  },
};
