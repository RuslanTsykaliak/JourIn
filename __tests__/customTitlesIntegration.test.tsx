// Guest users: Reflection Question titles live in the browser only.
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const saved = () => jest.fn().mockResolvedValue({ ok: true, entry: {} });

describe('Custom question titles for guests', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  });

  it('saves an edited title to the browser and never calls the server', async () => {
    render(<PromptInputSection onPromptGenerated={saved()} />);
    const user = userEvent.setup();

    await user.dblClick(await screen.findByText('What went well today?'));
    const input = screen.getByRole('textbox', { name: /edit what went well today?/i });
    await user.clear(input);
    await user.type(input, 'My Custom Title:');
    await user.tab();

    expect(await screen.findByText('My Custom Title:')).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('jourin_custom_titles') as string).whatWentWell).toBe('My Custom Title:');
    });
    expect(global.fetch).not.toHaveBeenCalledWith('/api/custom-titles', expect.anything());
  });

  it('loads saved titles from the browser on mount', async () => {
    localStorage.setItem(
      'jourin_custom_titles',
      JSON.stringify({
        whatWentWell: 'Custom Win Title:',
        whatILearned: 'Custom Learn Title:',
        whatWouldDoDifferently: 'Custom Improve Title:',
        nextStep: 'Custom Next Title:',
      })
    );

    render(<PromptInputSection onPromptGenerated={saved()} />);

    expect(await screen.findByText('Custom Win Title:')).toBeInTheDocument();
    expect(screen.getByText('Custom Learn Title:')).toBeInTheDocument();
    expect(screen.getByText('Custom Improve Title:')).toBeInTheDocument();
    expect(screen.getByText('Custom Next Title:')).toBeInTheDocument();
  });

  it('uses custom titles when the entry is submitted', async () => {
    const customTitles = {
      whatWentWell: 'My Wins:',
      whatILearned: 'My Learnings:',
      whatWouldDoDifferently: 'My Improvements:',
      nextStep: 'My Next Steps:',
    };
    localStorage.setItem('jourin_custom_titles', JSON.stringify(customTitles));
    const onPromptGenerated = saved();

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/My Wins:/i, { selector: 'textarea' }), 'Had a great day at work');
    await user.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => {
      expect(onPromptGenerated).toHaveBeenCalledWith(
        expect.stringContaining('My Wins:: Had a great day at work'),
        expect.objectContaining({ whatWentWell: 'Had a great day at work' }),
        { whatWentWell: 'My Wins:' }, // the answered question only
        expect.any(Function)
      );
    });
  });
});
