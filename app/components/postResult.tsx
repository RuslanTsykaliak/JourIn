"use client";

import React, { useEffect, useRef, useState } from 'react';
import type { PostState } from '@/modules/posts/domain/postState';
import OpenInChatMenu from './openInChatMenu';

interface PostResultProps {
  prompt: string;
  post: PostState;
  saved: boolean;
  /** The save without a backup is still running. */
  savingWithoutBackup: boolean;
  onTryAgain: () => void;
  onCustomize: () => void;
}

const SMALL_BUTTON =
  'px-3 py-2 rounded-md text-base xs:text-lg font-medium text-white bg-gray-600 hover:bg-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-400';

function statusText(post: PostState, savingWithoutBackup: boolean): string {
  if (savingWithoutBackup) return 'Saving your reflection...';
  switch (post.kind) {
    case 'writing':
      return 'Writing your post...';
    case 'failed':
      return "We couldn't write your post.";
    case 'unavailable':
      return "jourIn AI isn't available right now. Open your prompt in another AI chat.";
    case 'tooLong':
      return 'This reflection is too long for jourIn AI. Open your prompt in another AI chat.';
    default:
      return '';
  }
}

/** The result right under "Generate Post": prompt buttons on the left, Copy post on the right, the post below. */
export default function PostResult({ prompt, post, saved, savingWithoutBackup, onTryAgain, onCustomize }: PostResultProps) {
  const [promptShown, setPromptShown] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const statusRef = useRef<HTMLParagraphElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  /** Starts the copy without waiting for it: Safari blocks a new tab opened after an await. */
  const copy = (text: string) => {
    const say = (message: string) => {
      setCopyMessage(message);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopyMessage(''), 2000);
    };
    try {
      navigator.clipboard.writeText(text).then(
        () => say('Copied!'),
        () => say('Failed to copy')
      );
    } catch {
      say('Failed to copy'); // no clipboard here
    }
  };

  const tryAgain = () => {
    onTryAgain();
    // The button goes away; keep the focus near, without moving the page.
    statusRef.current?.focus({ preventScroll: true });
  };

  return (
    <div data-testid="post-result" className="mt-4 w-full text-left">
      {saved && <p className="mb-2 text-base xs:text-lg text-green-400">✓ Reflection saved</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={promptShown}
          onClick={() => setPromptShown(value => !value)}
          className={SMALL_BUTTON}
        >
          {promptShown ? 'Hide prompt' : 'Show prompt'}
        </button>
        <button type="button" onClick={() => copy(prompt)} className={SMALL_BUTTON}>
          Copy prompt
        </button>
        <OpenInChatMenu prompt={prompt} onOpen={() => copy(prompt)} buttonClassName={SMALL_BUTTON} />
        <span aria-live="polite" className="text-base text-green-400">
          {copyMessage}
        </span>
        {post.kind === 'ready' && (
          <button
            type="button"
            onClick={() => copy(post.post)}
            className="ml-auto px-3 py-2 rounded-md text-base xs:text-lg font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
          >
            Copy post
          </button>
        )}
      </div>

      {promptShown && (
        <div data-testid="shown-prompt" className="mt-3 rounded-md bg-gray-700 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-medium text-gray-100">Your prompt</h3>
            <button type="button" onClick={onCustomize} className="text-base text-blue-400 hover:underline">
              Customize Prompt
            </button>
            <span className="text-sm text-gray-400">Changes apply from your next post.</span>
          </div>
          <pre className="mt-2 whitespace-pre-wrap break-words text-base xs:text-lg text-gray-300">{prompt}</pre>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p ref={statusRef} role="status" tabIndex={-1} data-testid="post-status" className="text-base xs:text-lg text-gray-200 focus:outline-none">
          {statusText(post, savingWithoutBackup)}
        </p>
        {post.kind === 'failed' && (
          <button type="button" aria-label="Try again to write your post" onClick={tryAgain} className={SMALL_BUTTON}>
            Try again
          </button>
        )}
      </div>

      {post.kind === 'ready' && (
        <pre className="mt-3 whitespace-pre-wrap break-words rounded-md bg-gray-700 p-4 text-base xs:text-lg sm:text-xl text-gray-100">
          {post.post}
        </pre>
      )}
    </div>
  );
}
