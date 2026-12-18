"use client";

import React, { useEffect, useRef, useState } from 'react';
import { chatLink, type Chat } from '@/modules/posts/domain/chatLinks';

const CHATS: { chat: Chat; name: string }[] = [
  { chat: 'claude', name: 'Claude' },
  { chat: 'chatgpt', name: 'ChatGPT' },
  { chat: 'gemini', name: 'Gemini' },
];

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
        <ul className="absolute left-0 z-10 mt-1 w-max max-w-[calc(100vw-2rem)] rounded-md border border-gray-600 bg-gray-800 py-1 shadow-lg">
          {CHATS.map(({ chat, name }) => (
            <li key={chat}>
              <a
                href={chatLink(chat, prompt).href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  onOpen();
                  setOpen(false);
                }}
                className="block px-4 py-2 text-base xs:text-lg text-gray-100 hover:bg-gray-700"
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
