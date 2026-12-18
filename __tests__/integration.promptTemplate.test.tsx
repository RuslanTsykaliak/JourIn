import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';

describe('PromptInputSection with custom prompt template', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should use a custom prompt template when provided', async () => {
    const handlePromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    render(<PromptInputSection onPromptGenerated={handlePromptGenerated} />);

    // Customize Prompt is inside the shown prompt of a first reflection (US051)
    fireEvent.change(await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...'), {
      target: { value: 'First' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    fireEvent.click(screen.getByRole('button', { name: /customize prompt/i }));

    const newTemplate = 'My custom template: {{whatWentWell}}';
    const textarea = screen.getByRole('textbox', { name: /prompt template/i });
    fireEvent.change(textarea, { target: { value: newTemplate } });

    const saveButton = screen.getByRole('button', { name: /save template/i });
    fireEvent.click(saveButton);

    // Fill in a journal entry
    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');
    await waitFor(() => expect(whatWentWellTextarea).toHaveValue(''));
    fireEvent.change(whatWentWellTextarea, { target: { value: 'I learned to code!' } });

    // Generate the prompt
    const generateButton = screen.getByRole('button', { name: /^generate post$/i });
    fireEvent.click(generateButton);

    await waitFor(() => {
      expect(handlePromptGenerated).toHaveBeenCalledWith(
        'My custom template: I learned to code!',
        expect.any(Object),
        expect.any(Object),
        expect.any(Function)
      );
    });
  });
});
