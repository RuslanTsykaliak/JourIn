// Time Journaling: the time panel (component) and saving with an entry (guest, page level).
import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TimeJournalingSection from '../app/components/timeJournalingSection';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';

jest.mock('../app/lib/fireUp');
jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));

const TIME_PLACEHOLDER = 'Select a time range from the left sidebar to start journaling your day chronologically...';

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <TimeJournalingSection value={value} onChange={setValue} />;
}

const selects = () => {
  const [start, end] = screen.getAllByRole('combobox') as HTMLSelectElement[];
  return { start, end };
};
const panel = () => screen.getByText('Select Time Range').parentElement!.parentElement!;

describe('Time Journaling panel', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 7, 15, 20, 0) });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('The time panel opens with the past hour preselected', () => {
    render(<Harness />);

    expect(selects().start).toHaveValue('2:15 pm');
    expect(selects().end).toHaveValue('3:15 pm');
    expect(panel()).toHaveClass('translate-x-0');
  });

  it('Insert Time Block appends a time title', () => {
    render(<Harness initial={'9:00 am - 10:00 am\nStandup'} />);

    fireEvent.change(selects().start, { target: { value: '1:00 pm' } });
    fireEvent.change(selects().end, { target: { value: '2:00 pm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Insert Time Block' }));
    act(() => {
      jest.runOnlyPendingTimers();
    });

    const textarea = screen.getByPlaceholderText(TIME_PLACEHOLDER) as HTMLTextAreaElement;
    const expected = '9:00 am - 10:00 am\nStandup\n\n1:00 pm - 2:00 pm\n';
    expect(textarea).toHaveValue(expected);
    expect(textarea).toHaveFocus();
    expect(textarea.selectionStart).toBe(expected.length);
    expect(textarea.selectionEnd).toBe(expected.length);
    expect(panel()).toHaveClass('-translate-x-full');
  });

  it('End time moves after the start time', () => {
    render(<Harness />);
    fireEvent.change(selects().start, { target: { value: '1:00 pm' } });
    fireEvent.change(selects().end, { target: { value: '2:00 pm' } });
    expect(selects().end).toHaveValue('2:00 pm');

    fireEvent.change(selects().start, { target: { value: '2:00 pm' } });

    expect(selects().end).toHaveValue('2:15 pm');
  });
});

describe('Time Journaling with an entry', () => {
  beforeEach(() => {
    localStorage.clear();
    (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 0, lastPostDate: null });
    (fireUp.updateStreak as jest.Mock).mockResolvedValue(undefined);
  });

  it('Time Journaling is saved and shown with the entry', async () => {
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(TIME_PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: '9:00 am - 10:00 am\nDeep work' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(JSON.parse(localStorage.getItem('jourin_past_entries') as string)[0].timeJournaling).toBe(
      '9:00 am - 10:00 am\nDeep work'
    );
    const heading = screen.getByRole('heading', { name: 'Time Journaling:' });
    expect(heading.nextElementSibling).toHaveTextContent('9:00 am - 10:00 am Deep work');
  });
});
