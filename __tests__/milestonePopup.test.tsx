// US041: each streak milestone popup shows only once (page level).
import React from 'react';
import { render, screen, fireEvent, waitFor, act, withoutTemplates } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';
import { useSession } from 'next-auth/react';

jest.mock('../app/lib/fireUp');
jest.mock('../app/utils/generatePromptText', () => ({ generatePromptText: jest.fn(() => 'dummy prompt') }));

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));

const POPUP = 'Streak Milestone Achieved';
const PLACEHOLDER = 'Reflect on your achievements and positive experiences...';

/** Write an answer and save it with "Generate Post". */
async function saveEntry(text: string) {
  const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
  fireEvent.change(textarea, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
  await waitFor(() => expect(textarea).toHaveValue(''));
}

let serverStreak = 0;

function asGuest(streak: number) {
  (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: streak, lastPostDate: '2026-12-06' });
}

function asUser(userId: string, streak: number) {
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: userId, email: `${userId}@x.com` } }, status: 'authenticated' });
  serverStreak = streak;
}

/** Render the page and let the streak check finish. */
async function openPage() {
  const view = render(<Home />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  return view;
}

async function expectPopupThenClose() {
  expect(await screen.findByText(POPUP)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Awesome' }));
  await waitFor(() => expect(screen.queryByText(POPUP)).not.toBeInTheDocument());
}

function expectNoPopup() {
  expect(screen.queryByText(POPUP)).not.toBeInTheDocument();
}

describe('Streak milestone popup', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    jest.clearAllMocks();
    serverStreak = 0;
    global.fetch = jest.fn((url: string) => {
      if (url === '/api/streak') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: serverStreak }) });
      }
      if (url === '/api/journal') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.useRealTimers();
    asGuest(0);
  });

  test('Milestone popup', async () => {
    asGuest(7);
    const first = await openPage();
    await expectPopupThenClose();
    first.unmount();

    await openPage(); // reload
    expectNoPopup();
  });

  test('A signed-in milestone popup does not return the next day', async () => {
    // Only Date is faked, so promises and timers still run.
    jest.useFakeTimers({
      now: new Date('2026-12-07T12:00:00'),
      doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'performance', 'hrtime'],
    });
    asUser('u1', 7);
    const first = await openPage();
    await expectPopupThenClose();
    first.unmount();

    jest.setSystemTime(new Date('2026-12-08T12:00:00')); // next day, streak still 7 before any save
    await openPage();
    expectNoPopup();
  });

  test('Switching between guest and account does not repeat the popup', async () => {
    asUser('u1', 7);
    const account = await openPage();
    await expectPopupThenClose();
    account.unmount();

    asGuest(7); // the guest's own first time at 7: its record is separate
    const guest = await openPage();
    await expectPopupThenClose();
    guest.unmount();

    asUser('u1', 7);
    const accountAgain = await openPage();
    expectNoPopup();
    accountAgain.unmount();

    asGuest(7);
    await openPage();
    expectNoPopup();
  });

  test('Reaching a milestone again after a broken streak shows the popup', async () => {
    asGuest(7);
    const first = await openPage();
    await expectPopupThenClose();
    first.unmount();

    asGuest(0); // the run ended
    const broken = await openPage();
    expectNoPopup();
    broken.unmount();

    asGuest(7);
    await openPage();
    expect(await screen.findByText(POPUP)).toBeInTheDocument();
  });

  test('a failed streak request neither shows the popup nor forgets milestones', async () => {
    asUser('u1', 7);
    const first = await openPage();
    await expectPopupThenClose();
    first.unmount();

    (global.fetch as jest.Mock).mockImplementation((url: string) =>
      url === '/api/streak'
        ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })
        : Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    );
    const failed = await openPage();
    expectNoPopup();
    failed.unmount();

    (global.fetch as jest.Mock).mockImplementation((url: string) =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(url === '/api/streak' ? { streak: 7 } : []) })
    );
    await openPage();
    expectNoPopup();
  });

  test('A guest save that reaches a milestone shows the popup once', async () => {
    let guestStreak = 6;
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    (fireUp.getStreakData as jest.Mock).mockImplementation(() => ({ currentStreak: guestStreak, lastPostDate: '2026-12-06' }));
    (fireUp.updateStreak as jest.Mock).mockImplementation(async () => {
      guestStreak = 7;
    });

    const page = await openPage();
    expectNoPopup();
    await saveEntry('Day seven');
    await expectPopupThenClose();
    page.unmount();

    await openPage(); // reload, streak still 7
    expectNoPopup();
  });

  test('A signed-in save that reaches a milestone shows the popup once', async () => {
    asUser('u1', 6);
    (global.fetch as jest.Mock).mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/streak' && options?.method === 'POST') {
        serverStreak = 7;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: 7 }) });
      }
      if (url === '/api/streak') return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: serverStreak }) });
      if (url === '/api/journal' && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: () => Promise.resolve({ id: JSON.parse(options.body as string).id, whatWentWell: 'Day seven', createdAt: '2026-12-07T12:00:00.000Z' }),
        });
      }
      if (url === '/api/journal') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    const page = await openPage();
    expectNoPopup();
    await saveEntry('Day seven');
    await expectPopupThenClose();
    page.unmount();

    await openPage(); // reload, server streak still 7
    expectNoPopup();
  });
});
