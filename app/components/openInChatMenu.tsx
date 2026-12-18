"use client";

import React, { useEffect, useId, useRef, useState } from 'react';
import { chatLink, type Chat } from '@/modules/posts/domain/chatLinks';

const CHATS: { chat: Chat; name: string }[] = [
  { chat: 'claude', name: 'Claude' },
  { chat: 'chatgpt', name: 'ChatGPT' },
  { chat: 'gemini', name: 'Gemini' },
];
/** Shown inside a link whose chat gets the prompt already typed in, so nobody pastes a second copy. */
const PREFILLED_NOTE = 'already typed in';

interface OpenInChatMenuProps {
  prompt: string;
  /** Called inside the click, so the copy starts before the new tab takes the focus. */
  onOpen: () => void;
  buttonClassName: string;
}

/** A button and a plain list of links. Real links, so popup blockers leave the new tab alone. */
export default function OpenInChatMenu({ prompt, onOpen, buttonClassName }: OpenInChatMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Every link points to the line, so someone who Tabs straight to a link still hears it.
  const lineId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);

  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  /**
   * Tab past the last link closes the menu. A blur to nowhere is left alone: some browsers (Safari) don't focus a
   * clicked link, and closing then would swallow the click. A click outside is handled above.
   */
  const closeWhenFocusLeaves = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && !rootRef.current?.contains(next)) setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={closeOnEscape} onBlur={closeWhenFocusLeaves}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className={buttonClassName}
      >
        Open in Chat <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 z-10 mt-1 w-max max-w-[calc(100vw-2rem)] rounded-md border border-gray-600 bg-gray-800 py-1 shadow-lg">
          <p id={lineId} className="px-4 py-2 text-sm text-gray-300">We copy your prompt. Paste it into the chat.</p>
          <ul>
            {CHATS.map(({ chat, name }) => {
              const { href, prefilled } = chatLink(chat, prompt);
              return (
                <li key={chat}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-describedby={lineId}
                    onClick={() => {
                      onOpen();
                      setOpen(false);
                    }}
                    className="block px-4 py-2 text-base xs:text-lg text-gray-100 hover:bg-gray-700"
                  >
                    {name}
                    {prefilled && (
                      <>
                        {' '}
                        <span className="text-sm text-gray-400">{PREFILLED_NOTE}</span>
                      </>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
