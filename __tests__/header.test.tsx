// Header and page shell: streak title, editable header sentence, loading state, sign-in/out button.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { signOut, useSession } from 'next-auth/react';
import Header from '../app/components/header';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('next-auth/react', () => ({
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
  signOut: jest.fn(),
}));
jest.mock('../app/lib/fireUp');

const SENTENCE_PLACEHOLDER = 'Write your most important sentence here';

describe('Header', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 0, lastPostDate: null });
  });

  it('The title shows the streak', async () => {
    (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 3, lastPostDate: '2026-12-07' });
    render(<Header />);

    const title = await screen.findByRole('heading', { level: 1, name: /JourIn: Journal Your Way to Impact 🔥 3/ });
    expect(title).toHaveTextContent("You're on a 3-day streak! Keep it up!");
  });

  it('The title shows the streak (no streak yet)', async () => {
    render(<Header />);

    const title = await screen.findByRole('heading', { level: 1, name: /JourIn: Journal Your Way to Impact 🔥 0/ });
    expect(title).toHaveTextContent('Start your streak today!');
  });

  it('The header sentence can still be edited and is remembered', () => {
    const { unmount } = render(<Header />);

    fireEvent.change(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER), { target: { value: 'Ship one thing a day' } });
    expect(localStorage.getItem('headerText')).toBe('Ship one thing a day');
    unmount();
    render(<Header />);

    expect(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER)).toHaveValue('Ship one thing a day');
  });

  it('A long header sentence is shown in full', () => {
    const long = Array.from({ length: 8 }, (_, i) => `Goal ${i + 1}: help one colleague`).join('\n');
    localStorage.setItem('headerText', long);
    render(<Header />);

    // Only a browser can measure it: here, the invisible copy that gives the field its height holds the whole text.
    const field = screen.getByPlaceholderText(SENTENCE_PLACEHOLDER);
    const copy = field.previousElementSibling!;
    expect(field).toHaveValue(long);
    expect(copy).toHaveAttribute('aria-hidden', 'true');
    expect(copy.textContent).toBe(`${long} `);
    fireEvent.change(field, { target: { value: `${long}\n` } });
    expect(copy.textContent).toBe(`${long}\n `);
    // Both wrap at the same places only with the same text classes.
    for (const name of ['text-lg', 'md:text-xl', 'whitespace-pre-wrap', 'wrap-anywhere', 'col-start-1', 'row-start-1', 'text-center']) {
      expect(field).toHaveClass(name);
      expect(copy).toHaveClass(name);
    }
  });

  it('The page opens with a full browser storage, and the sentence can be edited', async () => {
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    render(<Header />);
    expect(setItem).not.toHaveBeenCalled(); // opening the page stores nothing
    fireEvent.change(await screen.findByPlaceholderText(SENTENCE_PLACEHOLDER), { target: { value: 'Ship one thing a day' } });
    expect(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER)).toHaveValue('Ship one thing a day');
    setItem.mockRestore();
    error.mockRestore();
  });

  it('The questions use the full window width', async () => {
    render(<Home />);

    // The founder's choice: no side space, so there is more room for text. Only a browser can measure it: here,
    // nothing around an answer box may add side space.
    let around = screen.getAllByPlaceholderText('Description')[0].closest('[data-testid^="sortable-item-"]')!.parentElement;
    const panel = (await screen.findByRole('heading', { level: 1 })).closest('.shadow-lg')!;
    expect(panel).toContainElement(around);
    expect(panel).toHaveClass('px-0', 'sm:px-0', 'md:px-0', 'lg:px-0'); // they win over its p-4 ... lg:p-8
    for (; around && around !== panel; around = around.parentElement) {
      expect(around.className).not.toMatch(/(^|[\s:])(p|px|pl|pr|mx|ml|mr)-[1-9[]/);
    }
  });

  it.each([
    ['guest', null, 'Login or Register'],
    ['account', { user: { id: 'u1' } }, 'Logout'],
  ])('The title and the sentence are centred, with the button on the right (%s)', async (_who, data, name) => {
    (useSession as jest.Mock).mockReturnValue({ data, status: data ? 'authenticated' : 'unauthenticated' });
    render(<Header />);

    // Only a browser can measure it: here, equal columns on both sides keep the button from pushing the title.
    const title = await screen.findByRole('heading', { level: 1 });
    expect(title.parentElement).toHaveClass('grid', 'grid-cols-[1fr_minmax(0,auto)_1fr]');
    expect(title).toHaveClass('col-start-2', 'text-center');
    expect(screen.getByRole('button', { name })).toHaveClass('col-start-3', 'justify-self-end');
    expect(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER)).toHaveClass('text-center');
  });

  it('Loading state', () => {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'loading' });

    render(<Home />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(SENTENCE_PLACEHOLDER)).not.toBeInTheDocument();
  });

  it.each([
    ['The streak and the sign-in button are in one row', null, 'Login or Register'],
    ['The streak and Logout are in one row', { user: { id: 'u1' } }, 'Logout'],
  ])('%s', async (_title, data, name) => {
    (useSession as jest.Mock).mockReturnValue({ data, status: data ? 'authenticated' : 'unauthenticated' });
    render(<Header />);

    const row = (await screen.findByRole('heading', { level: 1 })).parentElement!;
    expect(row).toHaveClass('grid');
    expect([...row.children]).toEqual([screen.getByRole('heading', { level: 1 }), screen.getByRole('button', { name })]);
  });

  it('Signing out', () => {
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'u1' } }, status: 'authenticated' });
    render(<Header />);

    expect(screen.queryByRole('button', { name: 'Login or Register' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));

    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('Signing out (signed out: the key button opens /auth)', () => {
    render(<Header />);

    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Login or Register' }));

    expect(mockPush).toHaveBeenCalledWith('/auth');
  });
});
