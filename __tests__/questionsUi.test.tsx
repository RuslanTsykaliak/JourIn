// Default questions without the ready-made focuses, and the add/remove question toasts (guest).
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import PromptInputSection from '../app/components/promptInputSection';
import { withoutTemplates } from './test-utils';

jest.mock('sonner', () => ({ toast: { success: jest.fn() } }));
jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

const DEFAULT_TITLES = ['What went well today?', 'What did I learn today?', 'What would I do differently?', 'What’s my next step?'];

describe('Reflection questions on screen', () => {
  const onPromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });

  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    (toast.success as jest.Mock).mockClear();
  });

  it('A user without ready-made focuses sees the default questions', async () => {
    const { container } = render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    await screen.findByText(DEFAULT_TITLES[0]);
    const text = container.textContent ?? '';
    const positions = ['Time Journaling', ...DEFAULT_TITLES].map(title => text.indexOf(title));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const addNames = screen.getAllByRole('button', { name: /^Add question/ }).map(add => add.getAttribute('aria-label'));
    expect(addNames).toEqual(DEFAULT_TITLES.map(title => `Add question below "${title}"`));
  });

  it('Default questions cannot be removed', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    await screen.findByText(DEFAULT_TITLES[0]);
    expect(screen.queryAllByRole('button', { name: /^Remove question/ })).toHaveLength(0);
  });

  it('Question toasts', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add question below "What’s my next step?"' }));
    expect(toast.success).toHaveBeenLastCalledWith('Question added!');

    const remove = await screen.findByRole('button', { name: /^Remove question/ });
    fireEvent.click(remove);
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith('Question removed!'));
    expect(toast.success).toHaveBeenCalledTimes(2);
  });
});
