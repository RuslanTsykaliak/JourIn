'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { finishWriting, noPost, startWriting, type PostState } from '../domain/postState';
import type { PostRequest, PostWriter } from '../ports/PostWriter';
import { httpPostWriter } from '../adapters/httpPostWriter';

/** What one click on "Generate Post" led to. */
export interface PostResult {
  /** Numbers the clicks: an answer for an older click is ignored. */
  runId: number;
  /** Whose result it is ('guest' or 'user:<id>'); it is never shown to anyone else. */
  owner: string;
  prompt: string;
  request: PostRequest;
  /** Signed in: jourIn AI writes the post. */
  writes: boolean;
  /** Guests see the result only once their entry is saved. */
  visible: boolean;
  /** The save is still running. */
  saving: boolean;
  backedUp: boolean;
  saveOk: boolean;
  /** The id the entry is saved under, once it is known. */
  entryId?: string;
  post: PostState;
}

/** All texts sent with the prompt: the route refuses any one that is too long. */
const sentTexts = ({ entry, customTitles, promptTemplate }: PostRequest) => [
  ...Object.values(entry),
  ...Object.values(customTitles),
  promptTemplate,
];

/**
 * The result under "Generate Post". The AI is asked only from event handlers (never from an effect, which
 * React Strict Mode runs twice) and only when the post really moves to `writing`.
 */
export function usePostResult(owner: string | null, writer: PostWriter = httpPostWriter) {
  const [result, setResult] = useState<PostResult | null>(null);
  // The ref is the truth, so two fast clicks see each other's change; the state mirrors it for rendering.
  const resultRef = useRef<PostResult | null>(null);
  const runRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const update = useCallback((next: PostResult | null) => {
    resultRef.current = next;
    setResult(next);
  }, []);

  /** Stop the current request. Its answer is ignored and does not count as an attempt. */
  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  const write = useCallback(
    (runId: number) => {
      const current = resultRef.current;
      if (current?.runId !== runId || !current.writes || !(current.backedUp || current.saveOk)) return;
      const next = startWriting(current.post, current.prompt, sentTexts(current.request));
      if (next === current.post) return;
      update({ ...current, post: next });
      if (next.kind !== 'writing') return;

      const controller = new AbortController();
      controllerRef.current = controller;
      void writer.write(current.request, controller.signal).then(outcome => {
        const latest = resultRef.current;
        if (controller.signal.aborted || latest?.runId !== runId) return;
        controllerRef.current = null;
        update({ ...latest, post: finishWriting(latest.post, outcome) });
      });
    },
    [update, writer]
  );

  /** A new click: the old result goes at once. Returns the id of this run. */
  const open = useCallback(
    ({ prompt, request, writes }: { prompt: string; request: PostRequest; writes: boolean }) => {
      cancel();
      const runId = ++runRef.current;
      update(
        owner === null
          ? null
          : {
              runId,
              owner,
              prompt,
              request,
              writes,
              visible: writes,
              saving: true,
              backedUp: false,
              saveOk: false,
              post: noPost,
            }
      );
      return runId;
    },
    [owner, cancel, update]
  );

  /** The entry is safe in this browser: the post may be written while the save goes on. */
  const backedUp = useCallback(
    (runId: number, entryId: string) => {
      const current = resultRef.current;
      if (current?.runId !== runId) return;
      update({ ...current, backedUp: true, entryId });
      write(runId);
    },
    [update, write]
  );

  /** The save finished. Without a backup, the post is written only now, and only when it succeeded. */
  const saved = useCallback(
    (runId: number, ok: boolean, entryId?: string) => {
      const current = resultRef.current;
      if (current?.runId !== runId) return;
      update({
        ...current,
        saving: false,
        saveOk: ok,
        visible: current.visible || ok,
        entryId: current.entryId ?? entryId,
      });
      if (ok && !current.backedUp) write(runId);
    },
    [update, write]
  );

  const tryAgain = useCallback(() => {
    const current = resultRef.current;
    if (current?.post.kind === 'failed') write(current.runId);
  }, [write]);

  // Another account, or signed out: drop the result, so an uncopied post never shows to someone else.
  useEffect(() => {
    if (resultRef.current && resultRef.current.owner !== owner) {
      cancel();
      update(null);
    }
  }, [owner, cancel, update]);

  useEffect(() => cancel, [cancel]);

  const shown = result && result.owner === owner && result.visible ? result : null;
  return { result: shown, open, backedUp, saved, tryAgain };
}
