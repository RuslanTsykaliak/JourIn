import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';

describe('PromptInputSection user goal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should save user goal to localStorage and restore it on reload', async () => {
    const handlePromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    const { rerender } = render(<PromptInputSection onPromptGenerated={handlePromptGenerated} />);

    const goalInput = await screen.findByPlaceholderText("What's your goal? (e.g., 'Find a full-stack position', 'Build a following for my tech blog')");
    fireEvent.change(goalInput, { target: { value: 'My test goal' } });

    await waitFor(() => {
      expect(localStorage.getItem('jourin_user_goal')).toBe(JSON.stringify('My test goal'));
    });

    // Simulate a reload by rerendering the component
    rerender(<PromptInputSection onPromptGenerated={handlePromptGenerated} />);

    const goalInputAfterReload = screen.getByPlaceholderText("What's your goal? (e.g., 'Find a full-stack position', 'Build a following for my tech blog')");
    expect(goalInputAfterReload).toHaveValue('My test goal');
  });
});
