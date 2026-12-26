// app/components/header.tsx
"use client";

import React, { useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import StreakCounter from './streakCounter'; // Import StreakCounter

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
      <div className="flex items-center justify-between gap-4">
        <StreakCounter />
        {!session ? (
          <button
            onClick={() => router.push('/auth')}
            className="size-11 shrink-0 text-xl text-white rounded-full hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-600"
            aria-label="Login or Register"
          >
            🔑
          </button>
        ) : (
          <button
            onClick={() => signOut()}
            className="min-h-11 shrink-0 px-3 text-xl bg-red-600 hover:bg-red-700 text-white rounded"
          >
            Logout
          </button>
        )}
      </div>

      <textarea
        value={headerText}
        onChange={(e) => changeHeaderText(e.target.value)}
        className="mt-2 w-full text-lg xs:text-xl sm:text-2xl md:text-3xl lg:text-4xl text-gray-300 bg-transparent border-none resize-none focus:outline-none text-center leading-relaxed"
        rows={6}
        placeholder="Write your most important sentence here"
      />
    </div>
  );
}