// US031: the remove button can be found and used with a mouse, touch or keyboard.
import React from 'react';
import { render, screen, act, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { emptyAnswers, DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/entry';
import { withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const REMOVE_EXERCISE = 'Remove question "Exercise?"';
const ORDER = JSON.stringify(['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep', 'customField_1']);

function guestWithQuestion(answer: string) {
  (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  localStorage.setItem('jourin_custom_titles', JSON.stringify({ ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?' }));
  localStorage.setItem('jourin_additional_fields', JSON.stringify(['customField_1']));
  localStorage.setItem('jourin_dnd_order', ORDER);
  localStorage.setItem(
    'jourin_current_draft',
    JSON.stringify({ ...emptyAnswers(), customField_1: answer, customField_1_title: 'Exercise?' })
  );
  global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
}

const questionOrder = () =>
  screen.getAllByTestId(/^sortable-item-/).map(el => el.getAttribute('data-testid')!.replace('sortable-item-', ''));

describe('Remove question button', () => {
  let confirmSpy: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
  });

  afterEach(async () => {
    confirmSpy.mockRestore();
    cleanup();
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 600)); // let debounced saves fire before the next test
    });
  });

  it('the remove button is visible on an extra question without hovering', async () => {
    guestWithQuestion('');
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    const button = await screen.findByRole('button', { name: REMOVE_EXERCISE });
    expect(button).toBeVisible();
    expect(button).not.toHaveAttribute('title'); // US046: the short hint replaces the native tooltip
    // Default questions have no remove button.
    expect(screen.getAllByRole('button', { name: /^Remove question/ })).toHaveLength(1);
  });

  it('the remove button can be reached and used with the keyboard', async () => {
    guestWithQuestion('run');
    const user = userEvent.setup();
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    await user.click(await screen.findByDisplayValue('run'));
    await user.tab();
    const button = screen.getByRole('button', { name: REMOVE_EXERCISE });
    expect(button).toHaveFocus();

    // Enter and Space ask for confirmation; cancelling keeps focus on the button and starts no drag.
    await user.keyboard('{Enter}');
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
    await user.keyboard(' ');
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(button).toHaveFocus();
    expect(localStorage.getItem('jourin_dnd_order')).toBe(ORDER);
    expect(questionOrder()).toEqual(JSON.parse(ORDER));
    expect(screen.getByDisplayValue('run')).toBeInTheDocument();

    // Confirming removes it and moves focus to the previous question's answer field.
    confirmSpy.mockReturnValue(true);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByText('Exercise?')).not.toBeInTheDocument());
    await waitFor(() => expect(document.getElementById('nextStep')).toHaveFocus());
  });

  it('clicking in the answer box never removes the question', async () => {
    guestWithQuestion('run');
    const user = userEvent.setup();
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    await user.click(await screen.findByDisplayValue('run'));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Exercise?')).toBeInTheDocument();
  });
});
