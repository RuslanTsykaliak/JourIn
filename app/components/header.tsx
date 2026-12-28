// app/components/header.tsx
"use client";

import React, { useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import StreakCounter from './streakCounter'; // Import StreakCounter

/** Shared by the field and its copy: with other sizes the text would be cut off. */
const SENTENCE_CLASS =
  'col-start-1 row-start-1 w-full min-w-0 text-center text-lg md:text-xl text-gray-300 whitespace-pre-wrap wrap-anywhere';

export default function Header() {
  const { data: session } = useSession();
  const router = useRouter();
  const [headerText, setHeaderText] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('headerText');
      return saved || 'Transform your personal reflections into powerful, shareable insights for your professional network.\nReflect, refine, and connect with your community.';
    }
    return 'Transform your personal reflections into powerful, shareable insights for your professional network.\nReflect, refine, and connect with your community.';
  });

  /** Saved only on an edit: with a full browser storage a save fails, and opening the page may not depend on it. */
  const changeHeaderText = (text: string) => {
    setHeaderText(text);
    try {
      localStorage.setItem('headerText', text);
    } catch (error) {
      console.error('Failed to save the header sentence:', error);
    }
  };

  return (
    <div className="w-full">
      {/* Equal columns on both sides keep the title in the centre, however wide the button is. */}
      <div className="grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-4">
        <StreakCounter />
        {!session ? (
          <button
            onClick={() => router.push('/auth')}
            className="col-start-3 justify-self-end size-11 text-xl text-white rounded-full hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-600"
            aria-label="Login or Register"
          >
            🔑
          </button>
        ) : (
          <button
            onClick={() => signOut()}
            className="col-start-3 justify-self-end min-h-11 px-3 text-xl bg-red-600 hover:bg-red-700 text-white rounded"
          >
            Logout
          </button>
        )}
      </div>

      {/* The invisible copy makes the field as tall as its text. The space keeps a new empty line at the end. */}
      <div className="mt-2 grid grid-cols-1">
        <div aria-hidden="true" className={`${SENTENCE_CLASS} invisible`}>{`${headerText} `}</div>
        <textarea
          value={headerText}
          onChange={(e) => changeHeaderText(e.target.value)}
          className={`${SENTENCE_CLASS} h-full bg-transparent border-none resize-none overflow-hidden focus:outline-none`}
          rows={1}
          placeholder="Write your most important sentence here"
        />
      </div>
    </div>
  );
}