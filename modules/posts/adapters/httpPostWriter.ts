import { withTimeout } from '@/modules/shared/adapters/withTimeout';
import type { PostOutcome } from '../domain/postState';
import type { PostRequest, PostWriter } from '../ports/PostWriter';

/** How long one attempt may take, reply included. */
export const POST_TIMEOUT_MS = 30_000;

async function askRoute(request: PostRequest, signal: AbortSignal): Promise<PostOutcome> {
  const response = await fetch('/api/generate/db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (response.status === 413) return { kind: 'too-long' };
  // Our route checked the request and said no; the same request gets the same answer.
  if (response.status === 400) return { kind: 'refused' };
  if (!response.ok) return { kind: 'failed' };
  const post: unknown = (await response.json())?.post;
  return typeof post === 'string' && post.trim() ? { kind: 'post', post } : { kind: 'failed' };
}

/** jourIn AI through /api/generate/db. */
export const httpPostWriter: PostWriter = {
  async write(request, signal) {
    if (signal.aborted) return { kind: 'failed' };
    // One signal for fetch, aborted by the caller or by the time limit. Older Safari has no AbortSignal.any.
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort);
    try {
      return await withTimeout(
        POST_TIMEOUT_MS,
        timeUp => {
          timeUp.addEventListener('abort', abort);
          return askRoute(request, controller.signal);
        },
        () => new Error('The post was not written in time')
      );
    } catch {
      return { kind: 'failed' };
    } finally {
      signal.removeEventListener('abort', abort);
    }
  },
};
