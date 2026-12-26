// Each script is a browser test and a video. All names and events are made up.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { questionsFromLegacy } from '../modules/reflection/domain/question';
import { addTemplates } from '../modules/reflection/domain/templates';
import {
  clickSlowly,
  expect,
  expectNoSurprises,
  focusSwitch,
  json,
  LINKEDIN,
  question,
  scrollTo,
  switchFocus,
  test,
  writeAnswer,
} from './recording';

test('A request without a pretend answer fails the run', async ({ page, surprises, browser }) => {
  await page.goto('/');
  expect(await page.evaluate(() => typeof RTCPeerConnection)).toBe('undefined');
  const reached = await page.evaluate(async () => {
    const answered = (url: string, method: string) => fetch(url, { method }).then(() => true, () => false);
    return [await answered('/api/real', 'POST'), await answered('https://example.com/', 'GET')];
  });

  expect(reached).toEqual([false, false]);
  expect(surprises).toEqual(['POST /api/real', 'GET https://example.com/']);
  // The same check ends every script, so either request would fail its run.
  expect(() => expectNoSurprises(surprises)).toThrow('/api/real');
  surprises.length = 0;

  // Without the pretend answers, Chrome still can't reach a server on this computer.
  let visits = 0;
  const server = createServer((_, response) => {
    visits += 1;
    response.end('reached');
  });
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
  const unguarded = await browser.newContext();
  try {
    const { port } = server.address() as AddressInfo;
    for (const host of ['127.0.0.1', 'localhost']) {
      await expect((await unguarded.newPage()).goto(`http://${host}:${port}/`)).rejects.toThrow('ERR_NAME_NOT_RESOLVED');
    }
    expect(visits).toBe(0);
  } finally {
    await unguarded.close();
    server.close();
  }
});

const SKILL = 'What skill did I practise today?';
const REPORT = 'I explained a slow report to Sam without technical words.';

test('Write an entry and look back', async ({ page, start, caption }) => {
  await start();
  await caption('Pick a question and write your answer.');
  await writeAnswer(page, SKILL, REPORT);

  await caption('Click Generate Post. Your entry is saved too.');
  await clickSlowly(page.getByRole('button', { name: 'Generate Post' }));
  await expect(page.getByText('✓ Reflection saved')).toBeVisible();
  await page.waitForTimeout(2000);

  await caption('Look back any time in Your Journey.');
  await scrollTo(page.getByRole('heading', { name: 'Your Journey' }));
  await expect(page.getByText(REPORT)).toBeInViewport();
  await page.waitForTimeout(3000);
});

test('Switch focus', async ({ page, start, caption }) => {
  const text = 'Today I said no politely.';
  await start();
  await caption('Your questions are grouped by focus.');
  await writeAnswer(page, SKILL, text);

  await caption('Open the list and pick another focus.');
  await switchFocus(page, 'Career Capital', 'Job search');
  await expect(question(page, 'What did I do today to get closer to a job?')).toBeVisible();
  await expect(question(page, SKILL)).toBeHidden();
  await page.waitForTimeout(500);

  await caption('Go back. Your text is still there.');
  await switchFocus(page, 'Job search', 'Career Capital');
  await expect(question(page, SKILL)).toHaveValue(text);
  await page.waitForTimeout(1000);

  await caption('You can make your own focus too.');
  await clickSlowly(focusSwitch(page, 'Career Capital'));
  await page.waitForTimeout(800);
  await clickSlowly(page.getByRole('button', { name: '+ New focus' }));
  await page.keyboard.type('Public speaking', { delay: 60 });
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(focusSwitch(page, 'Public speaking')).toBeVisible();
  await page.waitForTimeout(1500);
});

test('Sort questions in No focus', async ({ page, start, caption }) => {
  const NEXT_STEP = 'What’s my next step?';
  await start();
  await caption('Some questions have no focus yet.');
  await switchFocus(page, 'Career Capital', 'No focus');
  await page.waitForTimeout(1000);

  const circle = page.locator('#focus-of-nextStep');
  await scrollTo(circle);
  await expect(question(page, NEXT_STEP)).toBeVisible();
  await caption('Click the circle next to a question.');
  await circle.click();

  await caption('Choose a focus for it.');
  await page.getByRole('checkbox', { name: 'Job search', exact: true }).click();
  await page.waitForTimeout(1200);
  // A click on an empty place beside the title closes the list.
  await page.getByTestId('sortable-item-nextStep').click({ position: { x: 1000, y: 22 } });
  await expect(question(page, NEXT_STEP)).toBeHidden();
  await page.waitForTimeout(1000);

  await caption('Open Job search. Your question is there now.');
  await switchFocus(page, 'No focus', 'Job search');
  await scrollTo(question(page, NEXT_STEP));
  await expect(question(page, NEXT_STEP)).toBeInViewport();
  await page.waitForTimeout(1500);
});

test('Take a post to LinkedIn', async ({ page, context, answers, start, caption }) => {
  // Like the real AI, the pretend one uses only what the entry says.
  const ENTRY = 'I explained a slow report to Sam without technical words. I compared it to a phone book. Sam understood at once.';
  const POST = [
    'Today I explained a slow report to Sam without technical words.',
    'I compared it to a phone book.',
    'Sam understood at once.',
  ].join('\n\n');
  Object.assign(answers, {
    'GET /api/auth/session': json({ user: { id: 'pretend-user', name: 'Alex' }, expires: '2099-01-01T00:00:00.000Z' }),
    'GET /api/questions': json(addTemplates({ questions: questionsFromLegacy(null, null), focuses: [] })),
    'GET /api/streak': json({ streak: 3 }),
    'POST /api/streak': json({ streak: 4 }),
    'GET /api/journal': json([]),
    'POST /api/journal': async route => {
      const entry = route.request().postDataJSON();
      await json({ ...entry, createdAt: new Date(entry.timestamp).toISOString() }, 201)(route);
    },
    'POST /api/generate/db': async route => {
      await page.waitForTimeout(1500); // so "Writing your post..." is seen
      await json({ post: POST })(route);
    },
  } satisfies typeof answers);

  await start();
  await caption('Signed in, jourIn writes the post for you.');
  await writeAnswer(page, SKILL, ENTRY);

  await caption('Click Generate Post.');
  await clickSlowly(page.getByRole('button', { name: 'Generate Post' }));
  const copyAndOpen = page.getByRole('link', { name: 'Copy post and open LinkedIn' });
  await expect(copyAndOpen).toBeVisible();

  await scrollTo(copyAndOpen);
  await caption('Read your post first.');
  await expect(page.getByText(POST)).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(3000);

  await caption('One click copies it and opens LinkedIn.');
  const [tab] = await Promise.all([context.waitForEvent('page'), copyAndOpen.click()]);
  await expect(tab).toHaveURL(LINKEDIN);
  expect(await page.evaluate(() => window.copiedText)).toBe(POST);
  await tab.close();

  await caption('LinkedIn opens in a new tab. Paste your post there.');
});
