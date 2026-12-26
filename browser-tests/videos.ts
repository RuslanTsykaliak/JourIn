// Each script is a browser test and a video. All names and events are made up.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, expectNoSurprises, test } from './recording';

test('A request without a pretend answer fails the run', async ({ page, surprises, browser }) => {
  await page.goto('/');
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
