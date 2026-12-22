// US054: entries keep their answers and titles when questions get their own shape and entries get `focus`.
import React from 'react';
import { render } from '@testing-library/react';
import JournalEntryItem from '@/app/components/journalEntryItem';
import JournalEntryItemDB from '@/app/components/journalEntryItemDB';
import { answeredQuestions, formatHistoryText } from '@/modules/reflection/domain/entryText';
import { encodeHistory } from '@/modules/reflection/domain/markdownCodec';
import { generatePromptText } from '@/app/utils/generatePromptText';
import type { JournalEntryWithTimestamp } from '@/app/types';

const TZ = 'America/New_York';

/** A signed-in entry as the server returns it, and a guest entry as the browser keeps it. */
const oldEntries: JournalEntryWithTimestamp[] = [
  {
    id: 'e1',
    timestamp: Date.UTC(2026, 11, 7, 15),
    whatWentWell: 'Shipped it',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: 'Rest',
    timeJournaling: '',
    customTitles: { whatWentWell: 'Wins today', customField_1_title: 'Exercise?' },
    dynamicFields: { customField_1: 'Ran 5k' },
  },
  {
    timestamp: Date.UTC(2026, 11, 8, 15),
    whatWentWell: '',
    whatILearned: 'Closures',
    whatWouldDoDifferently: '',
    nextStep: '',
    customField_2: 'Twenty pages',
    customField_2_title: 'Reading?',
    customTitles: {},
  },
];

/** The same entries read back after the schema change: `focus` is null until US055 sets a Focus name. */
const withFocus = (focus: string | null) => oldEntries.map(entry => ({ ...entry, focus }) as JournalEntryWithTimestamp);

describe('Old entries show the same answers after the move', () => {
  it.each([
    ['empty', null],
    ['a Focus name', 'Morning'],
  ])('Old entries show the same answers after the move (focus %s)', (_case, focus) => {
    const after = withFocus(focus);

    expect(after.map(answeredQuestions)).toEqual(oldEntries.map(answeredQuestions));
    expect(formatHistoryText(after)).toBe(formatHistoryText(oldEntries));
    expect(encodeHistory(after, TZ)).toBe(encodeHistory(oldEntries, TZ));
    after.forEach((entry, i) => {
      expect(generatePromptText(entry, entry.customTitles)).toBe(generatePromptText(oldEntries[i], oldEntries[i].customTitles));
    });
    expect(formatHistoryText(after)).not.toContain('Morning');
  });

  it.each([
    ['guest', JournalEntryItem],
    ['signed-in', JournalEntryItemDB],
  ])('Old entries show the same answers after the move (Your Journey, %s)', (_case, Item) => {
    const before = render(<>{oldEntries.map((entry, i) => <Item key={i} entry={entry} />)}</>);
    const beforeText = before.container.textContent;
    before.unmount();

    const after = render(<>{withFocus('Morning').map((entry, i) => <Item key={i} entry={entry} />)}</>);

    expect(after.container.textContent).toBe(beforeText);
    expect(beforeText).toContain('Ran 5k');
    expect(beforeText).toContain('Exercise?');
    expect(beforeText).toContain('Twenty pages');
  });
});
