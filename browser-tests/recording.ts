// What every video needs: pretend answers, captions and the recording itself.
import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { ORIGIN, PAGES, VIDEOS } from './site';

declare global {
  interface Window {
    copiedText?: string;
  }
}

export { expect };
export type Answer = (route: Route) => Promise<void>;
export const json = (body: object, status = 200): Answer => route => route.fulfill({ status, json: body });

export const LINKEDIN = 'https://www.linkedin.com/';
const SIZE = { width: 1280, height: 720 };
const READING_TIME = 2500;

/** Fails when the page asked for something nobody prepared. */
export const expectNoSurprises = (surprises: string[]) =>
  expect(surprises, 'The page did something without a pretend answer').toEqual([]);

function builtFile(pathname: string): string | null {
  const file = path.join(PAGES, pathname === '/' ? 'index.html' : pathname);
  return file.startsWith(PAGES + path.sep) && existsSync(file) && statSync(file).isFile() ? file : null;
}

type Fixtures = {
  /** Pretend server answers, like 'GET /api/streak'. A guest needs only an empty session. */
  answers: Record<string, Answer>;
  /** Everything that was stopped, and every error in the page. */
  surprises: string[];
  /** Opens the page and starts the recording. */
  start: () => Promise<void>;
  /** Shows a caption and leaves time to read it. It stays until the next one. */
  caption: (text: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  answers: async ({}, provide) => {
    await provide({ 'GET /api/auth/session': json({}) });
  },

  surprises: async ({}, provide) => {
    await provide([]);
  },

  // In the context, so no page and no new tab is ever without it.
  context: async ({ context, answers, surprises }, provide) => {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const name = `${request.method()} ${url.origin === ORIGIN ? url.pathname : url.href}`;

      if (Object.hasOwn(answers, name)) return answers[name](route);
      if (name === `GET ${LINKEDIN}`) return route.fulfill({ contentType: 'text/html', body: '<title>Pretend LinkedIn</title>' });
      // Visitor analytics: an empty script counts nothing.
      if (name === 'GET /_vercel/insights/script.js') return route.fulfill({ contentType: 'text/javascript', body: '' });
      const file = url.origin === ORIGIN && request.method() === 'GET' ? builtFile(url.pathname) : null;
      if (file) return route.fulfill({ path: file });

      surprises.push(name);
      return route.abort();
    });
    await context.routeWebSocket(/.*/, socket => {
      surprises.push(`WebSocket ${socket.url()}`);
      void socket.close();
    });
    context.on('weberror', error => surprises.push(`Error in the page: ${error.error().message}`));
    await context.addInitScript(() => {
      // WebRTC doesn't pass the route above, and can reach a number address. The page doesn't use it.
      Reflect.deleteProperty(window, 'RTCPeerConnection');
      Reflect.deleteProperty(window, 'webkitRTCPeerConnection');
      // Remembers the copied text, and leaves the real clipboard alone.
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, // it runs twice in a new tab
        value: { writeText: async (text: string) => void (window.copiedText = text) },
      });
    });

    await provide(context);
    expectNoSurprises(surprises);
  },

  start: async ({ page }, provide, info) => {
    const name = info.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const file = path.join(VIDEOS, `${name}.webm`);
    let recording = false;

    await provide(async () => {
      await page.goto('/');
      // Bold only with the app's styles: without them the steps would still pass, in an ugly video.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-weight', '800');
      await page.evaluate(() => document.fonts.ready);
      await page.screencast.start({ path: file, size: SIZE });
      recording = true;
      await page.screencast.showActions({
        cursor: 'pointer',
        duration: 900,
        style: { title: 'display: none', highlight: 'outline: 3px solid #818cf8' },
      });
      await page.waitForTimeout(1000);
    });

    // Also after a failed step, so the video shows where it stopped.
    if (!recording) return;
    await page.waitForTimeout(1500);
    await page.screencast.stop();
    info.annotations.push({ type: 'video', description: path.basename(file) });
  },

  caption: async ({ page }, provide) => {
    let shown: { dispose: () => Promise<void> } | undefined;
    await provide(async text => {
      await shown?.dispose();
      shown = await page.screencast.showOverlay(
        `<div style="position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); white-space: nowrap;
          padding: 14px 26px; border: 2px solid #818cf8; border-radius: 12px; background: #111827; color: #fff;
          font: 600 28px system-ui">${text}</div>`
      );
      await page.waitForTimeout(READING_TIME);
    });
  },
});

/** Scrolls at a speed a person can follow. Stays still when the target is already in view, above the caption. */
export async function scrollTo(target: Locator) {
  const scrolled = await target.evaluate((element, captionTop) => {
    const { left, top, width, height, bottom } = element.getBoundingClientRect();
    const onTop = document.elementFromPoint(left + width / 2, top + height / 2);
    if (top >= 0 && bottom <= captionTop && element.contains(onTop)) return false;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  }, SIZE.height - 100);
  if (scrolled) await target.page().waitForTimeout(900);
}

export async function clickSlowly(target: Locator) {
  await scrollTo(target);
  await target.click();
}

export const question = (page: Page, title: string) => page.getByRole('textbox', { name: title });

export async function writeAnswer(page: Page, title: string, text: string) {
  await clickSlowly(question(page, title));
  await page.keyboard.type(text, { delay: 45 });
  await expect(question(page, title)).toHaveValue(text);
}

/** The button above the questions that names the open focus. */
export const focusSwitch = (page: Page, name: string) => page.getByRole('button', { name: `Focus: ${name}`, exact: true });

export async function switchFocus(page: Page, from: string, to: string) {
  await clickSlowly(focusSwitch(page, from));
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: to, exact: true }).click();
  await expect(focusSwitch(page, to)).toBeVisible();
}
