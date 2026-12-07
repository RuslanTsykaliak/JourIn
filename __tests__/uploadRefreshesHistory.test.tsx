// US038a: after an upload that added entries, the signed-in history refreshes in place (page level).
import React from 'react';
import { render, screen, fireEvent } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';

jest.mock('../app/lib/fireUp');

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: { user: { id: 'u1', email: 'u1@x.com' } }, status: 'authenticated' })),
}));

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));

const serverEntry = (text: string, iso: string) => ({ id: iso, whatWentWell: text, createdAt: iso, customTitles: {}, dynamicFields: {} });

test('an upload that added entries refreshes the history', async () => {
  (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 0, lastPostDate: null });
  let history = [serverEntry('Already here', '2026-12-01T10:00:00.000Z')];
  global.fetch = jest.fn((url: string) => {
    if (url === '/api/journal') return Promise.resolve({ ok: true, json: () => Promise.resolve(history) });
    if (url === '/api/upload') {
      history = [serverEntry('From the file', '2026-12-02T10:00:00.000Z'), ...history];
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ added: 1, skipped: 0, failed: 0 }) });
    }
    if (url === '/api/streak') return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: 0 }) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  }) as unknown as typeof fetch;

  render(<Home />);
  expect(await screen.findByText('Already here')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/upload history file/i), {
    target: { files: [new File(['x'], 'backup.md', { type: 'text/markdown' })] },
  });

  expect(await screen.findByText('From the file')).toBeInTheDocument();
  expect(screen.getByText('Already here')).toBeInTheDocument();
});
