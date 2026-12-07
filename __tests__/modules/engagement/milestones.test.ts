import { decideMilestonePopup, MILESTONES } from '@/modules/engagement/domain/milestones';

describe('decideMilestonePopup', () => {
  it('knows the milestones', () => {
    expect(MILESTONES).toEqual([7, 30, 365, 1461]);
  });

  it('shows a milestone the first time it is reached', () => {
    expect(decideMilestonePopup(7, [])).toEqual({ show: true, shown: [7] });
  });

  it('does not show it again while the run continues (7 → 7 → 8)', () => {
    expect(decideMilestonePopup(7, [7])).toEqual({ show: false, shown: [7] });
    expect(decideMilestonePopup(8, [7])).toEqual({ show: false, shown: [7] });
  });

  it('keeps earlier milestones when a later one is reached', () => {
    expect(decideMilestonePopup(30, [7])).toEqual({ show: true, shown: [7, 30] });
  });

  it('forgets milestones above the streak when the run ends (7 → 0 → 7 shows twice)', () => {
    const afterBreak = decideMilestonePopup(0, [7]);
    expect(afterBreak).toEqual({ show: false, shown: [] });
    expect(decideMilestonePopup(7, afterBreak.shown)).toEqual({ show: true, shown: [7] });
  });

  it('ignores a non-integer or negative streak', () => {
    expect(decideMilestonePopup(-1, [7])).toEqual({ show: false, shown: [7] });
    expect(decideMilestonePopup(7.5, [7])).toEqual({ show: false, shown: [7] });
    expect(decideMilestonePopup(Number.NaN, [7])).toEqual({ show: false, shown: [7] });
  });

  it('does not show for a streak that is not a milestone', () => {
    expect(decideMilestonePopup(5, [])).toEqual({ show: false, shown: [] });
  });
});
