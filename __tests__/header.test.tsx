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

  it('The header sentence is editable and remembered', () => {
    const { unmount } = render(<Header />);

    fireEvent.change(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER), { target: { value: 'Ship one thing a day' } });
    expect(localStorage.getItem('headerText')).toBe('Ship one thing a day');
    unmount();
    render(<Header />);

    expect(screen.getByPlaceholderText(SENTENCE_PLACEHOLDER)).toHaveValue('Ship one thing a day');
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
    expect(row).toHaveClass('flex');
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
