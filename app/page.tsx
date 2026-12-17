// app/page.tsx
"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';
import Header from './components/header';
import PromptInputSection from './components/promptInputSection';
import GeneratedPromptDisplay from './components/generatedPromptDisplay';
import JournalHistorySection from './components/journalHistorySection';
import RewardPopup from './components/rewardPopup';
import { getStreakData, updateStreak } from './lib/fireUp';
import { CustomTitles, JournalEntries } from './types';
import { useJournal } from '@/modules/reflection/ui/useJournal';
import type { SubmitEntryResult } from '@/modules/reflection/application/submitEntry';
import { useMilestonePopup } from '@/modules/engagement/ui/useMilestonePopup';
import type { MilestoneScope } from '@/modules/engagement/adapters/localMilestoneLog';

export default function Home() {
  const { data: session, status } = useSession();
  const [generatedPrompt, setGeneratedPrompt] = useState<string>('');
  const [copyPromptSuccess, setCopyPromptSuccess] = useState<string>('');
  const [currentStreak, setCurrentStreak] = useState(0);

  // Whose milestones: guest and each account are remembered apart. Unknown while loading.
  const userId = session?.user?.id;
  const milestoneScope: MilestoneScope | null = useMemo(() => {
    if (status === 'authenticated') return userId ? { kind: 'user', userId } : null;
    if (status === 'unauthenticated') return { kind: 'guest' };
    return null;
  }, [status, userId]);
  const { showRewardPopup, closePopup, observeStreak } = useMilestonePopup(milestoneScope);

  // Counts the streak updates after a save, so a slower page-load check never brings the old number back.
  const streakUpdatesRef = useRef(0);

  useEffect(() => {
    const checkStreakAndShowPopup = async () => {
      const updatesBefore = streakUpdatesRef.current;
      let streak = 0;
      let known = false; // a failed request tells us nothing about the streak

      if (status === 'authenticated') {
        try {
          const response = await fetch('/api/streak');
          if (response.ok) {
            const data = await response.json();
            streak = data.streak;
            known = true;
          }
        } catch (error) {
          console.error("Failed to fetch streak for auth user", error);
        }
      } else if (status === 'unauthenticated') {
        streak = getStreakData().currentStreak;
        known = true;
      }

      if (streakUpdatesRef.current !== updatesBefore) return;
      setCurrentStreak(streak);
      if (known) observeStreak(streak);
    };

    if (status === 'authenticated' || status === 'unauthenticated') {
      checkStreakAndShowPopup();
    }

    window.addEventListener('storage', checkStreakAndShowPopup);

    return () => {
      window.removeEventListener('storage', checkStreakAndShowPopup);
    };
  }, [status, observeStreak]);

  /** Runs after a confirmed save: right after the click, or later when a waiting entry is sent again. */
  const handleEntrySaved = async () => {
    let newStreak = 0;
    let known = false;

    if (status === 'authenticated') {
      try {
        const response = await fetch('/api/streak', { method: 'POST' });
        if (response.ok) {
          const data = await response.json();
          newStreak = data.streak;
          known = true;
        } else {
          console.error('Failed to update streak for authenticated user.');
        }
      } catch (error) {
        console.error('Error updating streak:', error);
      }
    } else {
      await updateStreak(); // For guest users
      newStreak = getStreakData().currentStreak;
      known = true;
    }

    if (known) streakUpdatesRef.current += 1;
    setCurrentStreak(newStreak);
    window.dispatchEvent(new Event('streakUpdated'));

    if (known) observeStreak(newStreak);
  };

  const journal = useJournal({ onEntrySaved: handleEntrySaved });

  const handlePromptGenerated = async (
    prompt: string,
    entry: JournalEntries,
    customTitles: CustomTitles,
    onBackedUp?: () => void
  ): Promise<SubmitEntryResult> => {
    const showPrompt = () => {
      setGeneratedPrompt(prompt);
      setCopyPromptSuccess('');
    };
    // The prompt is built in the browser. Signed-in users get it even when the save is slow or fails.
    const signedIn = status === 'authenticated';
    if (signedIn) showPrompt();
    const result = await journal.submitEntry({ ...entry, timestamp: Date.now(), customTitles }, onBackedUp);
    if (!signedIn && result.ok) showPrompt();
    return result;
  };

  const copyGeneratedPromptToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopyPromptSuccess('Copied!');
      setTimeout(() => setCopyPromptSuccess(''), 2000);
    } catch (err) {
      setCopyPromptSuccess('Failed to copy!');
      console.error('Failed to copy prompt: ', err);
    }
  };

  if (status === 'loading') {
    return <div className="flex justify-center items-center h-screen">Loading...</div>;
  }



  return (
    <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center py-4 xs:py-6 sm:py-8 md:py-10 lg:py-12 px-0 xs:px-0 sm:px-0 md:px-0 lg:px-0">
      <div className="w-full mx-auto px-0 xs:px-0 sm:px-0 md:px-0 lg:px-0 xs:max-w-none sm:max-w-none md:max-w-none lg:max-w-none space-y-6 xs:space-y-7 sm:space-y-8 text-center bg-gray-800 p-4 xs:p-5 sm:p-6 md:p-7 lg:p-8 rounded-lg shadow-lg text-gray-100">
        <Header />
        <PromptInputSection onPromptGenerated={handlePromptGenerated} hasUnsavedEntries={journal.unsaved.length > 0} />
        {generatedPrompt && (
          <GeneratedPromptDisplay
            prompt={generatedPrompt}
            onCopy={copyGeneratedPromptToClipboard}
            copySuccess={copyPromptSuccess}
          />
        )}
        {journal.loadError && (
          <p role="alert" className="rounded-md bg-red-900/60 p-3 text-base xs:text-lg text-red-100">
            {journal.loadError}
          </p>
        )}
        <JournalHistorySection
          entries={journal.entries}
          unsaved={journal.unsaved}
          onRetry={journal.retry}
          waitingForSignIn={journal.waitingForSignIn}
          onImported={journal.reload}
        />
      </div>

      {showRewardPopup && (
        <RewardPopup
          streak={currentStreak}
          onClose={closePopup}
        />
      )}
    </div>
  );
}