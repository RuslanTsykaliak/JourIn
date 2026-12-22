// __tests__/promptInputSection.test.tsx

import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils'; // Corrected import
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';

// Mock debounce to execute immediately
jest.mock('../app/utils/debounce', () => ({
  debounce: (fn: (...args: unknown[]) => unknown) =>
    Object.assign((...args: unknown[]) => fn(...args), { cancel: () => {}, flush: () => {} }),
}));

describe('PromptInputSection', () => {
  let onPromptGenerated: jest.Mock;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    onPromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
    localStorage.clear();
  });

  afterEach(() => {
    alertSpy.mockRestore();
    jest.clearAllMocks();
  });

  it('should not generate a prompt if an entry has content but no title', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    // Wait for component to hydrate from localStorage
    await waitFor(() => {
        expect(screen.getByText('What went well today?')).toBeInTheDocument();
    });

    // Fill in a journal entry
    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');
    fireEvent.change(whatWentWellTextarea, { target: { value: 'Test entry' } });

    // Find the title and make it editable
    const titleElement = screen.getByText('What went well today?');
    fireEvent.doubleClick(titleElement);

    // The title is now an input field
    const titleInput = screen.getByDisplayValue('What went well today?');
    fireEvent.change(titleInput, { target: { value: '' } });
    fireEvent.blur(titleInput);

    // Wait for the state to update
    await waitFor(() => {
        // After blur, the placeholder is shown
        expect(screen.getByText('Write your question')).toBeInTheDocument();
    });

    // Click the generate button
    const generateButton = screen.getByRole('button', { name: /^generate post$/i });
    fireEvent.click(generateButton);

    // Assert that alert was called
    expect(alertSpy).toHaveBeenCalledWith(
      'One of your questions has no title. Double-click "Write your question" above your answer to name it.'
    );

    // Assert that onPromptGenerated was not called
    expect(onPromptGenerated).not.toHaveBeenCalled();
  });

  it('should generate a prompt when entries and titles are valid', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    await waitFor(() => {
        expect(screen.getByText('What went well today?')).toBeInTheDocument();
    });

    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');
    fireEvent.change(whatWentWellTextarea, { target: { value: 'Test entry' } });

    const generateButton = screen.getByRole('button', { name: /^generate post$/i });
    fireEvent.click(generateButton);

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onPromptGenerated).toHaveBeenCalled();
  });

  it('should disable generate button when no entries are filled', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    await waitFor(() => {
        expect(screen.getByText('What went well today?')).toBeInTheDocument();
    });

    const generateButton = screen.getByRole('button', { name: /^generate post$/i });
    expect(generateButton).toBeDisabled();
  });

  it('should enable generate button when an entry is filled', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    await waitFor(() => {
        expect(screen.getByText('What went well today?')).toBeInTheDocument();
    });

    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');
    fireEvent.change(whatWentWellTextarea, { target: { value: 'Test entry' } });

    const generateButton = screen.getByRole('button', { name: /^generate post$/i });
    expect(generateButton).not.toBeDisabled();
  });

  describe('saving', () => {
    const deferred = () => {
      let resolve!: (value: { ok: boolean; entry?: object; error?: string }) => void;
      const promise = new Promise<{ ok: boolean; entry?: object; error?: string }>(r => (resolve = r));
      return { promise, resolve };
    };

    it('ignores a second click while the entry is still saving', async () => {
      const save = deferred();
      onPromptGenerated.mockReturnValue(save.promise);
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      fireEvent.change(await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...'), {
        target: { value: 'Once only' },
      });
      const button = screen.getByRole('button', { name: /^generate post$/i });
      fireEvent.click(button);
      fireEvent.click(button);

      save.resolve({ ok: true, entry: {} });
      await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    });

    it('text appended during a save keeps only the new part', async () => {
      const save = deferred();
      onPromptGenerated.mockReturnValue(save.promise);
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      const wentWell = await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...');
      fireEvent.change(wentWell, { target: { value: 'Shipped the fix' } });
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

      // The user keeps writing before the save finishes.
      const button = screen.getByRole('button', { name: /^generate post$/i });
      fireEvent.change(wentWell, { target: { value: 'Shipped the fix. Also wrote tests' } });
      expect(button).toBeDisabled();
      save.resolve({ ok: true, entry: {} });

      // Once the save has finished (button enabled again), only the newer text is left, on screen and in the draft.
      await waitFor(() => expect(button).not.toBeDisabled());
      expect(wentWell).toHaveValue('. Also wrote tests');
      expect(JSON.parse(localStorage.getItem('jourin_current_draft') as string).whatWentWell).toBe('. Also wrote tests');
    });

    it('text edited in the middle during a save is kept whole', async () => {
      const save = deferred();
      onPromptGenerated.mockReturnValue(save.promise);
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      const wentWell = await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...');
      fireEvent.change(wentWell, { target: { value: 'Shipped the fix' } });
      const button = screen.getByRole('button', { name: /^generate post$/i });
      fireEvent.click(button);
      fireEvent.change(wentWell, { target: { value: 'Shipped the big fix' } });
      save.resolve({ ok: true, entry: {} });

      await waitFor(() => expect(button).not.toBeDisabled());
      expect(wentWell).toHaveValue('Shipped the big fix');
      expect(JSON.parse(localStorage.getItem('jourin_current_draft') as string).whatWentWell).toBe('Shipped the big fix');
    });

    it('Generate Post sends only the entry just written, after it is saved', async () => {
      const fetchMock = global.fetch as jest.Mock;
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve({ ok: true, json: () => Promise.resolve(url === '/api/generate/db' ? { post: 'A post' } : {}) })
      );
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      fireEvent.change(await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...'), {
        target: { value: 'Today only' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/generate/db', expect.anything()));
      const body = JSON.parse(fetchMock.mock.calls.find(([url]) => url === '/api/generate/db')[1].body);
      expect(body.entry.whatWentWell).toBe('Today only');
      expect(onPromptGenerated).toHaveBeenCalledTimes(1);
    });

    it('Generate Post does not run when the entry fails to save', async () => {
      onPromptGenerated.mockResolvedValue({ ok: false, error: 'Server error (500)' });
      const fetchMock = global.fetch as jest.Mock;
      // Signed in (test-utils session): the questions load from the server first.
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve({ ok: true, json: () => Promise.resolve(url === '/api/questions' ? { questions: questionsFromLegacy(null, null) } : {}) })
      );
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      fireEvent.change(await screen.findByPlaceholderText('Reflect on your achievements and positive experiences...'), {
        target: { value: 'Not saved' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/not saved/);
      expect(fetchMock).not.toHaveBeenCalledWith('/api/generate/db', expect.anything());
    });
  });
});
