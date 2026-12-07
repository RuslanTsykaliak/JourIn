// US040: a guest's extra questions are in the Weekly Summary and Weekly Prompt.
import React from 'react';
import { render, screen, fireEvent } from './test-utils';
import JournalHistorySection from '../app/components/journalHistorySection';
import { generateWeeklySummary, getStartOfWeek, getEndOfWeek } from '../app/utils/weeklySummaryUtils';
import type { JournalEntryWithTimestamp } from '../app/types';

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

const weekStart = getStartOfWeek(new Date());
const weekEnd = getEndOfWeek(new Date());

/** A guest entry this week, stored the way the browser saves it (extras at the top level). */
const guestEntry = (extra: Partial<JournalEntryWithTimestamp> = {}): JournalEntryWithTimestamp => ({
  timestamp: weekStart.getTime() + 60 * 60 * 1000, // Sunday 1 a.m. local time
  whatWentWell: 'Shipped the fix',
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
  customField_1: 'Ran 5k',
  customField_1_title: 'Exercise?',
  ...extra,
});

const count = (text: string, part: string) => text.split(part).length - 1;

describe('Weekly Summary and Weekly Prompt for a guest', () => {
  it("A guest's extra questions are in the weekly summary", () => {
    const summary = generateWeeklySummary([guestEntry()], weekStart, weekEnd);

    expect(summary).toContain('What went well today?: Shipped the fix');
    expect(summary.split('\n')).toContain('Exercise?: Ran 5k');
  });

  it("The Weekly Prompt includes a guest's extra questions", () => {
    render(<JournalHistorySection entries={[guestEntry()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Weekly Prompt' }));

    const text = (screen.getByRole('dialog').querySelector('textarea') as HTMLTextAreaElement).value;
    expect(count(text, 'Exercise?: Ran 5k')).toBe(1);
  });

  it("A guest's weekly summary lists no internal keys", () => {
    const summary = generateWeeklySummary(
      [guestEntry({ userGoal: 'Find a job', customTitles: { whatWentWell: 'Wins' }, promptTemplate: 'Write {{whatWentWell}}' })],
      weekStart,
      weekEnd
    );

    const lines = summary.split('\n');
    for (const prefix of ['userGoal', 'customTitles', 'customField_1_title', 'promptTemplate']) {
      expect(lines.filter(line => line.startsWith(prefix))).toEqual([]);
    }
    expect(summary).not.toContain('Find a job');
    expect(lines).toContain('Wins: Shipped the fix');
  });

  it('lists a question answered both top-level and in dynamicFields only once', () => {
    const summary = generateWeeklySummary(
      [guestEntry({ dynamicFields: { customField_1: 'Ran 10k' }, customTitles: { customField_1_title: 'Exercise?' } })],
      weekStart,
      weekEnd
    );

    expect(count(summary, 'Exercise?:')).toBe(1);
    expect(summary).toContain('Exercise?: Ran 5k');
  });
});
