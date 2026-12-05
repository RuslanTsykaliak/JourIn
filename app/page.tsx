// app/page.tsx
"use client";

import React, { useState, useEffect, useMemo } from 'react';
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

export default function Home() {
  const { status } = useSession();
  const [generatedPrompt, setGeneratedPrompt] = useState<string>('');
  const [copyPromptSuccess, setCopyPromptSuccess] = useState<string>('');
  const journal = useJournal();
  const [showRewardPopup, setShowRewardPopup] = useState(false);
  const [currentStreak, setCurrentStreak] = useState(0);

  const MILESTONES = useMemo(() => [7, 30, 365, 1461], []);

  useEffect(() => {
    const checkStreakAndShowPopup = async () => {
      let streak = 0;
      let lastPost: string | null = null;

      if (status === 'authenticated') {
        try {
          const response = await fetch('/api/streak');
          if (response.ok) {
            const data = await response.json();
            streak = data.streak;
            lastPost = new Date().toISOString().split('T')[0];
          }
        } catch (error) {
          console.error("Failed to fetch streak for auth user", error);
        }
      } else if (status === 'unauthenticated') {
        const data = getStreakData();
        streak = data.currentStreak;
        lastPost = data.lastPostDate;
      }

      setCurrentStreak(streak);

      if (MILESTONES.includes(streak)) {
        const lastShownMilestone = localStorage.getItem('jourin_last_shown_milestone');
        if (lastShownMilestone !== `${streak}-${lastPost}`) {
          setShowRewardPopup(true);
          localStorage.setItem('jourin_last_shown_milestone', `${streak}-${lastPost}`);
        }
      }
    };

    if (status === 'authenticated' || status === 'unauthenticated') {
      checkStreakAndShowPopup();
    }

    window.addEventListener('storage', checkStreakAndShowPopup);

    return () => {
      window.removeEventListener('storage', checkStreakAndShowPopup);
    };
  }, [status, MILESTONES]);

  const handlePromptGenerated = async (
    prompt: string,
    entry: JournalEntries,
    customTitles: CustomTitles
  ): Promise<SubmitEntryResult> => {
    const result = await journal.submitEntry({ ...entry, timestamp: Date.now(), customTitles });
    if (!result.ok) {
      return result; // Nothing else happens until the entry is safely stored.
    }

    // The entry is stored. Nothing below may turn that into a "not saved" error, or a retry would duplicate it.
    try {
      setGeneratedPrompt(prompt);
      setCopyPromptSuccess('');

      let newStreak = 0;
      let lastPostDate: string | null = null;

      if (status === 'authenticated') {
        try {
          const response = await fetch('/api/streak', { method: 'POST' });
          if (response.ok) {
            const data = await response.json();
            newStreak = data.streak;
            lastPostDate = new Date().toISOString().split('T')[0]; // Today
          } else {
            console.error('Failed to update streak for authenticated user.');
          }
        } catch (error) {
          console.error('Error updating streak:', error);
        }
      } else {
        await updateStreak(); // For guest users
        const data = getStreakData();
        newStreak = data.currentStreak;
        lastPostDate = data.lastPostDate;
      }

      setCurrentStreak(newStreak);
      window.dispatchEvent(new Event('streakUpdated'));

      if (MILESTONES.includes(newStreak)) {
        const lastShownMilestone = localStorage.getItem('jourin_last_shown_milestone');
        if (lastShownMilestone !== `${newStreak}-${lastPostDate}`) {
          setShowRewardPopup(true);
          localStorage.setItem('jourin_last_shown_milestone', `${newStreak}-${lastPostDate}`);
        }
      }
    } catch (error) {
      console.error('Entry saved, but updating the prompt or streak failed:', error);
    }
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
        <PromptInputSection onPromptGenerated={handlePromptGenerated} />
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
        <JournalHistorySection entries={journal.entries} />
      </div>

      {showRewardPopup && (
        <RewardPopup
          streak={currentStreak}
          onClose={() => setShowRewardPopup(false)}
        />
      )}
    </div>
  );
}