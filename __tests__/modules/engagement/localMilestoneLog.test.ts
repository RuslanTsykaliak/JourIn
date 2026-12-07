import { LEGACY_MILESTONE_KEY, localMilestoneLog, milestoneLogKey } from '@/modules/engagement/adapters/localMilestoneLog';

describe('localMilestoneLog', () => {
  beforeEach(() => localStorage.clear());

  it('keeps guest and each account apart', () => {
    expect(milestoneLogKey({ kind: 'guest' })).toBe('jourin_milestones_shown:guest');
    expect(milestoneLogKey({ kind: 'user', userId: 'u1' })).toBe('jourin_milestones_shown:user:u1');

    localMilestoneLog.write({ kind: 'user', userId: 'u1' }, [7]);

    expect(localMilestoneLog.read({ kind: 'user', userId: 'u1' })).toEqual([7]);
    expect(localMilestoneLog.read({ kind: 'user', userId: 'u2' })).toEqual([]);
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);
  });

  it('reads unreadable or odd data as nothing shown', () => {
    localStorage.setItem('jourin_milestones_shown:guest', 'not json');
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);
    localStorage.setItem('jourin_milestones_shown:guest', '{"a":1}');
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);
    localStorage.setItem('jourin_milestones_shown:guest', '[7,"x",30.5,30]');
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([7, 30]);
  });

  it('seeds a missing record from the old single key without deleting it', () => {
    localStorage.setItem(LEGACY_MILESTONE_KEY, '7-2026-12-06');

    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([7]);
    expect(localMilestoneLog.read({ kind: 'user', userId: 'u1' })).toEqual([7]);
    expect(localStorage.getItem(LEGACY_MILESTONE_KEY)).toBe('7-2026-12-06');
  });

  it('ignores an old key that is not a milestone, and prefers an existing record', () => {
    localStorage.setItem(LEGACY_MILESTONE_KEY, '5-null');
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);

    localStorage.setItem(LEGACY_MILESTONE_KEY, '30-2026-12-06');
    localStorage.setItem('jourin_milestones_shown:guest', '[]');
    expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);
  });

  it('never throws when storage fails', () => {
    const getItem = jest.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(localMilestoneLog.read({ kind: 'guest' })).toEqual([]);
      expect(() => localMilestoneLog.write({ kind: 'guest' }, [7])).not.toThrow();
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});
