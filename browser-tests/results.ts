// One page with all the videos: videos/index.html
import type { FullResult, Reporter, Suite, TestCase, TestError } from '@playwright/test/reporter';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { VIDEOS } from './site';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Without the terminal's colour codes. */
const errorText = (error: TestError) => (error.message ?? error.value ?? 'Unknown error').replace(/\u001b\[[0-9;]*m/g, '');
const showErrors = (errors: TestError[]) => errors.map(error => `<pre>${escapeHtml(errorText(error))}</pre>`).join('');

function section(test: TestCase): string {
  const result = test.results.at(-1);
  const passed = result?.status === 'passed';
  const video = result?.annotations.find(({ type }) => type === 'video')?.description;
  // A check without a video needs a place here only when it fails.
  if (passed && !video) return '';
  return `<section>
<h2 class="${passed ? 'passed' : 'failed'}">${passed ? '✓' : '✗'} ${escapeHtml(test.title)}</h2>
${result ? showErrors(result.errors) : '<p>This one did not run.</p>'}
${video ? `<video controls preload="metadata" src="${escapeHtml(video)}"></video>` : ''}
</section>`;
}

export default class Results implements Reporter {
  private suite?: Suite;
  /** Errors outside the scripts, like a page that could not be built. */
  private errors: TestError[] = [];

  onBegin(_config: unknown, suite: Suite) {
    this.suite = suite;
  }

  onError(error: TestError) {
    this.errors.push(error);
  }

  onEnd(result: FullResult) {
    const page = path.join(VIDEOS, 'index.html');
    mkdirSync(VIDEOS, { recursive: true });
    writeFileSync(
      page,
      `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>jourIn videos</title>
<style>
  body { max-width: 960px; margin: 40px auto; padding: 0 24px; background: #111827; color: #f3f4f6; font: 18px/1.6 system-ui }
  section { margin: 48px 0 }
  /* Taller than the picture, so the play bar sits under it and never covers a caption. */
  video { width: 100%; aspect-ratio: 1280 / 830; object-position: top; background: #000; border: 1px solid #4b5563; border-radius: 8px }
  pre { padding: 16px; border-radius: 8px; background: #1f2937; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px }
  .passed { color: #4ade80 } .failed { color: #f87171 }
</style>
<h1>jourIn videos</h1>
<p>${result.status === 'passed' ? 'Everything works.' : 'Something failed. See below.'} Recorded ${escapeHtml(result.startTime.toLocaleString())}.</p>
${showErrors(this.errors)}
${(this.suite?.allTests() ?? []).map(section).join('\n')}
</html>
`
    );
    console.log(`\nVideos: ${page}`);
    // Only for a person at a terminal, not when a script or an agent runs this.
    if (process.stdout.isTTY && process.platform === 'darwin') {
      spawn('open', [page], { detached: true, stdio: 'ignore' }).unref();
    }
  }
}
