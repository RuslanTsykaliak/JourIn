// A signed-in user's history row (server entry shape: extra answers in dynamicFields).
import React from 'react';
import { render, screen } from '@testing-library/react';
import JournalEntryItemDB from '../app/components/journalEntryItemDB';
import { JournalEntryWithTimestamp } from '../app/types';

describe('Signed-in history', () => {
  it('Signed-in history shows extra questions with their stored titles', () => {
    const entry = {
      id: 'e1',
      userId: 'u1',
      timestamp: new Date(2026, 11, 7, 10, 0, 0).getTime(),
      whatWentWell: 'Shipped the fix',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
      timeJournaling: '',
      dynamicFields: { customField_1: 'Ran 5k' },
      customTitles: { customField_1: 'Ran 5k', customField_1_title: 'Exercise?' },
    } as unknown as JournalEntryWithTimestamp;

    render(<JournalEntryItemDB entry={entry} />);

    const headings = screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent);
    expect(headings).toEqual(['What went well today?:', 'Exercise?:']);
    const exercise = screen.getByRole('heading', { name: 'Exercise?:' });
    expect(exercise.nextElementSibling).toHaveTextContent('Ran 5k');
    expect(screen.queryByText(/customField_1/)).not.toBeInTheDocument();
  });
});
