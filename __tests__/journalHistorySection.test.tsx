import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils'; // Use custom render
import JournalHistorySection from '../app/components/journalHistorySection';
import '@testing-library/jest-dom';
import { JournalEntryWithTimestamp, defaultTitles } from '../app/types';
import { generateWeeklySummary as utilGenerateWeeklySummary } from '../app/utils/weeklySummaryUtils';

// Mock the generatePromptText function
jest.mock('../app/utils/generatePromptText', () => ({
  generatePromptText: jest.fn((entry: JournalEntryWithTimestamp, customTitles, promptTemplate) => {
    if (promptTemplate) {
      return promptTemplate.replace('{{whatWentWell}}', entry.whatWentWell);
    }
    return `Default prompt for ${entry.whatWentWell}`;
  }),
}));

// Mock the weeklySummaryUtils
jest.mock('../app/utils/weeklySummaryUtils', () => ({
  getStartOfWeek: jest.fn((date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay())),
  getEndOfWeek: jest.fn((date) => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
    d.setDate(d.getDate() + 6);
    return d;
  }),
  generateWeeklySummary: jest.fn((pastEntries, selectedWeekStart, selectedWeekEnd) => {
    const entriesInWeek = pastEntries.filter((entry: { timestamp: string | number | Date; }) => {
      const entryDate = new Date(entry.timestamp);
      return entryDate >= selectedWeekStart && entryDate <= selectedWeekEnd;
    });
    if (entriesInWeek.length === 0) {
      return 'No journal entries found for this week.';
    }
    return entriesInWeek.map((entry: JournalEntryWithTimestamp) => `Summary for ${entry.whatWentWell}`).join('\n');
  }),
}));


// Mock next-auth/react for useSession
jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' }))
}));

// Same format the entry heading and copy actions use.
const formatEntryDate = (timestamp: number) =>
  new Date(timestamp).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });

const mockPastEntries: JournalEntryWithTimestamp[] = [
  {
    timestamp: 1678886400000,
    whatWentWell: 'Learned about testing',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: '',
    userGoal: '',
  },
  {
    timestamp: 1678800000000,
    whatWentWell: 'Used a custom prompt',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: '',
    userGoal: '',
    promptTemplate: 'Custom prompt: {{whatWentWell}}',
  },
];

describe('JournalHistorySection', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    // Mock clipboard
    Object.assign(navigator, {
      clipboard: {
        writeText: jest.fn(),
      },
    });

    // Mock fetch API
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((url) => {
      if (url === '/api/journal') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([]), // Return empty array for initial fetch
        }) as Promise<Response>;
      }
      return Promise.reject(new Error('Unhandled fetch request'));
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('should render past entries', async () => {
    render(<JournalHistorySection entries={mockPastEntries} />);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /)[0]).toBeInTheDocument();
    });
    expect(screen.getByText(/Learned about testing/)).toBeInTheDocument();
  });

  it('should copy a default prompt to the clipboard', async () => {
    render(<JournalHistorySection entries={mockPastEntries} />);

    // Wait for entries to load first
    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /)[0]).toBeInTheDocument();
    });

    const copyPromptButtons = screen.getAllByRole('button', { name: /copy prompt/i });
    fireEvent.click(copyPromptButtons[0]);

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Default prompt for Learned about testing');
    });
  });

  it('should copy a custom prompt to the clipboard', async () => {
    render(<JournalHistorySection entries={mockPastEntries} />);

    // Wait for entries to load first
    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /)[0]).toBeInTheDocument();
    });

    const copyPromptButtons = screen.getAllByRole('button', { name: /copy prompt/i });
    fireEvent.click(copyPromptButtons[1]);

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Custom prompt: Used a custom prompt');
    });
  });

  it('should generate a weekly summary for entries within a selected week', async () => {
    const weeklyEntries: JournalEntryWithTimestamp[] = [
      {
        timestamp: new Date('2025-08-11T10:00:00Z').getTime(), // Monday
        whatWentWell: 'Monday entry',
        whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
      },
      {
        timestamp: new Date('2025-08-13T10:00:00Z').getTime(), // Wednesday
        whatWentWell: 'Wednesday entry',
        whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
      },
      {
        timestamp: new Date('2025-08-15T10:00:00Z').getTime(), // Friday
        whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
        whatWentWell: 'Friday entry' // Fixed: was empty string
      },
    ];
    (utilGenerateWeeklySummary as jest.Mock).mockReturnValue('Mocked weekly summary content');
    render(<JournalHistorySection entries={weeklyEntries} />);

    // The component initializes to the current week. The test data is for a previous week.
    // We need to click the "Previous Week" button to navigate to the correct week.
    const previousWeekButton = screen.getByRole('button', { name: /previous week/i });
    fireEvent.click(previousWeekButton);
    fireEvent.click(previousWeekButton);

    // Now look for the Generate Weekly Summary button
    const generateSummaryButton = screen.getByRole('button', { name: /generate weekly summary/i });
    fireEvent.click(generateSummaryButton);

    // Assert that a summary modal appears
    await waitFor(() => {
      // Assert that the modal is visible
      expect(screen.getByRole('dialog', { name: /weekly summary/i })).toBeInTheDocument();

      // Assert that the textarea contains the consolidated text
      const summaryTextarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(summaryTextarea.value).toBe('Mocked weekly summary content');
    });
  });

  it('should copy individual entry text to the clipboard', async () => {
    render(<JournalHistorySection entries={mockPastEntries} />);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /)[0]).toBeInTheDocument();
    });

    const copyTextButtons = screen.getAllByRole('button', { name: /copy text/i });
    fireEvent.click(copyTextButtons[0]);

    await waitFor(() => {
      const entry = mockPastEntries[0];
      const expectedText = `--- Journal Entry ${formatEntryDate(entry.timestamp)} ---\n${defaultTitles.whatWentWell}:\n${entry.whatWentWell}`;
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expectedText);
    });
  });

  it('Copied text uses the default question titles with question marks', async () => {
    const entry: JournalEntryWithTimestamp = {
      timestamp: 1678886400000, whatWentWell: 'Shipped it', whatILearned: '', whatWouldDoDifferently: '', nextStep: '',
    };
    render(<JournalHistorySection entries={[entry]} />);

    fireEvent.click(screen.getByRole('button', { name: /copy text/i }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    const copied = (navigator.clipboard.writeText as jest.Mock).mock.calls[0][0] as string;
    expect(copied).toContain('What went well today?:');
    expect(copied).not.toContain('What went well today:');
  });

  describe('Copy All History (US039)', () => {
    const FORBIDDEN = ['id', 'userId', 'createdAt', 'updatedAt', 'dynamicFields', 'customTitles', 'userGoal', '[object Object]'];
    const copiedText = () => (navigator.clipboard.writeText as jest.Mock).mock.calls.at(-1)![0] as string;

    const serverEntry = (timestamp: number, whatWentWell: string) =>
      ({
        id: `e-${timestamp}`,
        userId: 'u1',
        createdAt: new Date(timestamp).toISOString(),
        updatedAt: new Date(timestamp).toISOString(),
        timestamp,
        whatWentWell,
        whatILearned: '',
        whatWouldDoDifferently: '',
        nextStep: '',
        dynamicFields: { customField_1: 'Ran 5k' },
        customTitles: { customField_1_title: 'Exercise?' },
      }) as unknown as JournalEntryWithTimestamp;

    const signedIn = () =>
      (jest.requireMock('next-auth/react').useSession as jest.Mock).mockReturnValue({
        data: { user: { id: 'u1' } },
        status: 'authenticated',
      });

    afterEach(() =>
      (jest.requireMock('next-auth/react').useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' })
    );

    it('Copy All History for a signed-in user copies only answers', async () => {
      signedIn();
      const entry = serverEntry(1678886400000, 'Shipped the fix');
      render(<JournalHistorySection entries={[entry]} />);

      fireEvent.click(screen.getByRole('button', { name: /copy all history/i }));

      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
      expect(copiedText()).toBe(
        `--- Journal Entry ${formatEntryDate(entry.timestamp)} ---\n${defaultTitles.whatWentWell}:\nShipped the fix\n\nExercise?:\nRan 5k`
      );
      const lines = copiedText().split('\n');
      for (const word of FORBIDDEN) {
        expect(lines.some(line => line.startsWith(`${word}:`) || line.includes('[object Object]'))).toBe(false);
      }
      expect(await screen.findByText('History copied!')).toBeInTheDocument();
    });

    it('Copy All History lists a signed-in extra question under its title', async () => {
      signedIn();
      render(<JournalHistorySection entries={[serverEntry(1678886400000, 'Shipped')]} />);

      fireEvent.click(screen.getByRole('button', { name: /copy all history/i }));

      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
      expect(copiedText()).toContain('Exercise?:\nRan 5k');
      expect(copiedText()).not.toContain('[object Object]');
    });

    it('Copy All History matches each entry\'s Copy Text', async () => {
      const newer: JournalEntryWithTimestamp = {
        timestamp: 1678886400000, whatWentWell: 'Newer', whatILearned: '', whatWouldDoDifferently: '', nextStep: '',
        userGoal: 'Find a job', customField_1: 'Ran 5k', customField_1_title: 'Exercise?',
      };
      const older: JournalEntryWithTimestamp = {
        timestamp: 1678800000000, whatWentWell: 'Older', whatILearned: 'Jest', whatWouldDoDifferently: '', nextStep: '',
      };
      render(<JournalHistorySection entries={[newer, older]} />);

      const copyTextButtons = screen.getAllByRole('button', { name: /copy text/i });
      fireEvent.click(copyTextButtons[0]);
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1));
      const newerText = copiedText();
      fireEvent.click(copyTextButtons[1]);
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2));
      const olderText = copiedText();

      fireEvent.click(screen.getByRole('button', { name: /copy all history/i }));
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(3));

      expect(copiedText()).toBe(`${newerText}\n\n${olderText}`);
      expect(newerText).toContain('Exercise?:\nRan 5k');
      expect(copiedText()).not.toContain('userGoal');
      expect(copiedText()).not.toContain('Find a job');
    });
  });

  it('should show more entries when "Show More" is clicked', async () => {
    const longMockEntries: JournalEntryWithTimestamp[] = Array.from({ length: 16 }, (_, i) => ({
      timestamp: 1678886400000 + i * 1000,
      whatWentWell: `Entry ${i + 1}`,
      whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
    }));
    render(<JournalHistorySection entries={longMockEntries} />);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /).length).toBe(14); // INITIAL_DISPLAY_COUNT
    });

    const showMoreButton = screen.getByRole('button', { name: /show more/i });
    fireEvent.click(showMoreButton);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /).length).toBe(16); // All entries
    });
  });

  it('should show less entries when "Show Less" is clicked', async () => {
    const longMockEntries: JournalEntryWithTimestamp[] = Array.from({ length: 16 }, (_, i) => ({
      timestamp: 1678886400000 + i * 1000,
      whatWentWell: `Entry ${i + 1}`,
      whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
    }));
    render(<JournalHistorySection entries={longMockEntries} />);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /).length).toBe(14);
    });

    const showMoreButton = screen.getByRole('button', { name: /show more/i });
    fireEvent.click(showMoreButton);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /).length).toBe(16);
    });

    const showLessButton = screen.getByRole('button', { name: /show less/i });
    fireEvent.click(showLessButton);

    await waitFor(() => {
      expect(screen.getAllByText(/^Journal Entry /).length).toBe(14);
    });
  });

  it('should navigate to the next week when "Next Week" is clicked', async () => {
    render(<JournalHistorySection entries={mockPastEntries} />);

    const nextWeekButton = screen.getByRole('button', { name: /next week/i });
    fireEvent.click(nextWeekButton);

    // Get the current date and calculate the expected next week's start and end dates
    const today = new Date();
    const startOfCurrentWeek = new Date(today);
    startOfCurrentWeek.setDate(today.getDate() - today.getDay());
    startOfCurrentWeek.setHours(0, 0, 0, 0);

    const startOfNextWeek = new Date(startOfCurrentWeek);
    startOfNextWeek.setDate(startOfNextWeek.getDate() + 7);

    const endOfNextWeek = new Date(startOfNextWeek);
    endOfNextWeek.setDate(endOfNextWeek.getDate() + 6);
    endOfNextWeek.setHours(23, 59, 59, 999);

    await waitFor(() => {
      expect(screen.getByText(`${startOfNextWeek.toLocaleDateString()} - ${endOfNextWeek.toLocaleDateString()}`)).toBeInTheDocument();
    });
  });

  it('should copy weekly summary to clipboard', async () => {
    const weeklyEntries: JournalEntryWithTimestamp[] = [
      {
        timestamp: new Date('2025-08-11T10:00:00Z').getTime(), // Monday
        whatWentWell: 'Monday entry',
        whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
      },
    ];
    render(<JournalHistorySection entries={weeklyEntries} />);

    const previousWeekButton = screen.getByRole('button', { name: /previous week/i });
    fireEvent.click(previousWeekButton);
    fireEvent.click(previousWeekButton);

    const generateSummaryButton = screen.getByRole('button', { name: /generate weekly summary/i });
    fireEvent.click(generateSummaryButton);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /weekly summary/i })).toBeInTheDocument();
    });

    const copySummaryButton = screen.getByRole('button', { name: /copy to clipboard/i });
    fireEvent.click(copySummaryButton);

    await waitFor(() => {
      const summaryTextarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(summaryTextarea.value);
    });
  });

  it('should close the weekly summary modal', async () => {
    const weeklyEntries: JournalEntryWithTimestamp[] = [
      {
        timestamp: new Date('2025-08-11T10:00:00Z').getTime(), // Monday
        whatWentWell: 'Monday entry',
        whatILearned: '', whatWouldDoDifferently: '', nextStep: '', userGoal: '',
      },
    ];
    render(<JournalHistorySection entries={weeklyEntries} />);

    const previousWeekButton = screen.getByRole('button', { name: /previous week/i });
    fireEvent.click(previousWeekButton);
    fireEvent.click(previousWeekButton);

    const generateSummaryButton = screen.getByRole('button', { name: /generate weekly summary/i });
    fireEvent.click(generateSummaryButton);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /weekly summary/i })).toBeInTheDocument();
    });

    const closeButton = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeButton);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /weekly summary/i })).not.toBeInTheDocument();
    });
  });

  it('should display custom titles for entries in the history', async () => {
    const mockEntryWithCustomTitle: JournalEntryWithTimestamp = {
      timestamp: 1678886400000,
      whatWentWell: 'This is a test entry',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
      userGoal: '',
      customTitles: {
        whatWentWell: 'My Custom Title',
      },
    };

    render(<JournalHistorySection entries={[mockEntryWithCustomTitle]} />);

    await waitFor(() => {
      // Check for the entry date to make sure it's rendered
      expect(screen.getByText(/^Journal Entry /)).toBeInTheDocument();
    });

    // Assert that the custom title is displayed
    expect(screen.getByText('My Custom Title:')).toBeInTheDocument();
    
    // Assert that the entry content is displayed
    expect(screen.getByText('This is a test entry')).toBeInTheDocument();

    // Assert that the default field key is NOT displayed
    expect(screen.queryByText('whatWentWell:')).not.toBeInTheDocument();
  });
});
