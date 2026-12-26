'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';

/**
 * Checks who is signed in when the user comes back to the tab, instead of next-auth. That one takes a failed check
 * for a sign-out, and the page would lose the post and the typed text (US062). Here only a clear answer counts:
 * after a sign-out, or with another account, the page starts again. Never twice for the same answer, because the
 * new page starts from it and checks only when the user comes back.
 */
export function SessionCheck({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const { data: session } = useSession();
  const latestRef = useRef({ userId: session?.user?.id, reload });
  useEffect(() => {
    latestRef.current = { userId: session?.user?.id, reload };
  });

  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible' || !latestRef.current.userId) return;
      let answer: { user?: { id?: string } } | null;
      try {
        const response = await fetch('/api/auth/session', { cache: 'no-store' });
        answer = response.ok ? await response.json() : null;
      } catch {
        return; // no connection, or no JSON
      }
      if (typeof answer !== 'object' || answer === null) return;
      const signedOut = Object.keys(answer).length === 0; // next-auth answers {}
      // The user of now: it may have changed while the server answered.
      const { userId, reload } = latestRef.current;
      if (userId && (signedOut || (answer.user?.id && answer.user.id !== userId))) reload();
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  return null;
}
