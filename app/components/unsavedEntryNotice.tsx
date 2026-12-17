"use client";

import React from 'react';
import type { UnsavedEntry, UnsavedReason } from '@/modules/reflection/ui/useJournal';

const DETAILS: Record<UnsavedReason, string | null> = {
  waiting: null,
  'signed-out': 'You are signed out.',
  'wrong-account': 'Another account is signed in. Sign in again as the account that wrote this.',
  rejected: 'The server did not accept this entry, so it will not be sent again. Use Copy Text to keep it.',
};

interface UnsavedEntryNoticeProps {
  notice: UnsavedEntry;
  onRetry?: (entryId: string) => void;
}

/** Shown above an entry in Your Journey that the database does not have yet. */
export default function UnsavedEntryNotice({ notice, onRetry }: UnsavedEntryNoticeProps) {
  const { id, reason, sending } = notice;
  const needsSignIn = reason === 'signed-out' || reason === 'wrong-account';

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-base text-gray-200">
      <span className="rounded-full bg-yellow-900/60 px-3 py-1 font-medium text-yellow-100">Not saved to database yet</span>
      {DETAILS[reason] && <span>{DETAILS[reason]}</span>}
      {needsSignIn && (
        <a href="/auth" className="text-blue-400 underline">
          Sign in again
        </a>
      )}
      {reason !== 'rejected' && (
        <button
          type="button"
          onClick={() => onRetry?.(id)}
          disabled={sending}
          className="text-blue-400 underline disabled:text-gray-400 disabled:no-underline"
        >
          {sending ? 'Sending...' : 'Try again'}
        </button>
      )}
    </div>
  );
}
