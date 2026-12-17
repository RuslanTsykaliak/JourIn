// app/components/promptInputSection.tsx
"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';

import JournalingForm from './journalingForm';
import TimeJournalingSection from './timeJournalingSection';

import GeneratePostPromptButton from './generatePostPromptButton';
import PromptTemplateEditor from './promptTemplateEditor';
import { JournalEntries, CustomTitles } from '../types';
import { debounce } from '../utils/debounce';
import { generatePromptText } from '../utils/generatePromptText';
import { defaultPromptTemplate } from '../lib/promptTemplate';
import {
  DEFAULT_QUESTION_TITLES as DEFAULT_CUSTOM_TITLES,
  clearSubmittedAnswers,
  emptyAnswers,
  entryTitles,
  findTooLongAnswer,
  MAX_ANSWER_LENGTH,
  normalizeDraft,
  validateEntry,
} from '@/modules/reflection/domain/entry';
import type { SubmitEntryResult } from '@/modules/reflection/application/submitEntry';

import GeneratePostPromptButtonDB from './generatePostPromptButtonDB';
import GeneratedPostDisplayDB from './generatedPostDisplayDB';

interface PromptInputSectionProps {
  /**
   * Saves the entry. The fields are cleared when `onBackedUp` runs (the text is safe in this browser), or else
   * only when this resolves with ok.
   */
  onPromptGenerated: (
    prompt: string,
    entry: JournalEntries,
    customTitles: CustomTitles,
    onBackedUp: () => void
  ) => Promise<SubmitEntryResult>;
  /** Some entries are kept in this browser because the database does not have them yet. */
  hasUnsavedEntries?: boolean;
}

interface SubmittedEntry {
  entry: JournalEntries;
  customTitles: CustomTitles;
}

export default function PromptInputSection({ onPromptGenerated, hasUnsavedEntries = false }: PromptInputSectionProps) {
  const { status } = useSession();
  const [journalEntries, setJournalEntries] = useState<JournalEntries>(emptyAnswers);

  const [userGoal, setUserGoal] = useState<string>('');
  const [customTitles, setCustomTitles] = useState<CustomTitles>(DEFAULT_CUSTOM_TITLES);
  const [promptTemplate, setPromptTemplate] = useState<string>(defaultPromptTemplate);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [additionalFields, setAdditionalFields] = useState<string[]>([]);
  const [generatedPostDB, setGeneratedPostDB] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // The answers that were cleared last: a click handled before the page re-rendered still sees them.
  const clearedAnswersRef = useRef<JournalEntries | null>(null);
  // Generate Post clicks, numbered, so a slow AI answer never replaces a newer one.
  const postRequestRef = useRef(0);
  const shownPostRef = useRef(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [generatePostError, setGeneratePostError] = useState<string | null>(null);
  // Questions are saved to the server only after they were loaded from it successfully, so the
  // defaults (or guest questions) on screen can never overwrite a signed-in user's real questions.
  const [questionsLoadFailed, setQuestionsLoadFailed] = useState(false);
  const questionsReadyRef = useRef(false);

  // --- Data Source: Load on Mount ---
  useEffect(() => {
    if (status === 'loading') {
      return; // Wait until we know whether to read the server or the browser.
    }
    const loadData = async () => {
      let titlesForSeed: CustomTitles = {};
      // The question list on screen. Unknown when loading it failed: then the draft is not pruned.
      let loadedAdditionalFields: string[] | null = null;
      if (status === 'authenticated') {
        // Load from database for authenticated users. Block server saves until this succeeds.
        questionsReadyRef.current = false;
        let loaded = false;
        try {
          const response = await fetch('/api/custom-titles');
          if (response.ok) {
            const data = await response.json();
            if (data.customTitles) {
              // Merge with DEFAULT_CUSTOM_TITLES to ensure all default keys have titles
              titlesForSeed = { ...DEFAULT_CUSTOM_TITLES, ...data.customTitles };
              setCustomTitles(titlesForSeed);
            }
            if (data.additionalFields && data.additionalFields.length > 0) {
              setAdditionalFields(data.additionalFields);
            }
            loadedAdditionalFields = Array.isArray(data.additionalFields) ? data.additionalFields : [];
            loaded = true;
          }
        } catch (error) {
          console.error('Failed to load custom titles from database:', error);
        }
        questionsReadyRef.current = loaded;
        setQuestionsLoadFailed(!loaded);
      } else {
        // Load from localStorage for guest users
        const savedCustomTitles = localStorage.getItem('jourin_custom_titles');
        if (savedCustomTitles) {
          try {
            // Merge with DEFAULT_CUSTOM_TITLES to ensure all default keys have titles
            titlesForSeed = { ...DEFAULT_CUSTOM_TITLES, ...JSON.parse(savedCustomTitles) };
            setCustomTitles(titlesForSeed);
          } catch (e) {
            console.error("Failed to parse saved custom titles from localStorage", e);
          }
        }

        const savedAdditionalFields = localStorage.getItem('jourin_additional_fields');
        loadedAdditionalFields = [];
        if (savedAdditionalFields) {
          try {
            const parsed = JSON.parse(savedAdditionalFields);
            setAdditionalFields(parsed);
            loadedAdditionalFields = Array.isArray(parsed) ? parsed : null;
          } catch (e) {
            loadedAdditionalFields = null;
            console.error("Failed to parse saved additional fields from localStorage", e);
          }
        }
      }

      // Load journal entries and goal from localStorage (always from localStorage)
      let draftEntries: JournalEntries = emptyAnswers();
      const savedDraft = localStorage.getItem('jourin_current_draft');
      if (savedDraft) {
        try {
          draftEntries = JSON.parse(savedDraft);
        } catch (e) {
          console.error("Failed to parse saved draft from localStorage", e);
        }
      }

      // Seed custom field titles from customTitles (DB for auth users, localStorage for guests)
      // so fields created on another device/browser still render their titles.
      Object.keys(titlesForSeed).forEach(key => {
        if (key.endsWith('_title') && typeof titlesForSeed[key] === 'string') {
          draftEntries[key] = titlesForSeed[key] as string;
        }
      });
      // Ignore anything left in the draft for a question that is no longer on screen
      // (removed here or on another device). Never prune against a question list that failed to load.
      setJournalEntries(loadedAdditionalFields ? normalizeDraft(draftEntries, loadedAdditionalFields) : draftEntries);

      const savedGoal = localStorage.getItem('jourin_user_goal');
      if (savedGoal) {
        try {
          setUserGoal(JSON.parse(savedGoal));
        } catch (e) {
          console.error("Failed to parse saved user goal from localStorage", e);
        }
      }

      const savedTemplate = localStorage.getItem('jourin_prompt_template');
      if (savedTemplate) {
        setPromptTemplate(savedTemplate);
      }

      setHasHydrated(true);
    };

    loadData();
  }, [status]);

  // --- Local Storage: Debounced Save ---
  // Created once so they really debounce, and so a pending draft write can be cancelled on submit.
  const debouncedSaveDraft = useMemo(
    () =>
      debounce((entries: JournalEntries) => {
        localStorage.setItem('jourin_current_draft', JSON.stringify(entries));
      }, 500),
    []
  );

  const debouncedSaveUserGoal = useMemo(
    () =>
      debounce((goal: string) => {
        localStorage.setItem('jourin_user_goal', JSON.stringify(goal));
      }, 500),
    []
  );

  // --- Database: Debounced Save for Authenticated Users ---
  // Keep the latest titles/fields/status in a ref so the single debounced
  // request always sends the most recent state and pending saves are cancelled.
  const dbSaveRef = useRef({ titles: customTitles, fields: additionalFields, status });
  useEffect(() => {
    dbSaveRef.current = { titles: customTitles, fields: additionalFields, status };
  });

  const debouncedSaveToDatabase = useMemo(
    () =>
      debounce(async () => {
        const { titles, fields, status: currentStatus } = dbSaveRef.current;
        if (currentStatus !== 'authenticated' || !questionsReadyRef.current) {
          return;
        }
        try {
          const response = await fetch('/api/custom-titles', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              customTitles: titles,
              additionalFields: fields,
            }),
          });

          if (!response.ok) {
            console.error('Failed to save custom titles to database');
          }
        } catch (error) {
          console.error('Error saving custom titles to database:', error);
        }
      }, 500),
    []
  );

  const saveCustomTitles = useCallback(
    (titles: CustomTitles) => {
      if (status === 'authenticated') {
        debouncedSaveToDatabase();
      } else {
        localStorage.setItem('jourin_custom_titles', JSON.stringify(titles));
      }
    },
    [status, debouncedSaveToDatabase]
  );

  const saveAdditionalFields = useCallback(
    (fields: string[]) => {
      if (status === 'authenticated') {
        debouncedSaveToDatabase();
      } else {
        localStorage.setItem('jourin_additional_fields', JSON.stringify(fields));
      }
    },
    [status, debouncedSaveToDatabase]
  );

  useEffect(() => {
    if (hasHydrated) {
      saveCustomTitles(customTitles);
    }
  }, [customTitles, saveCustomTitles, hasHydrated]);

  // A removed question is saved right away, so a reload straight after removing it can't bring it back.
  const flushQuestionsRef = useRef(false);
  useEffect(() => {
    if (hasHydrated) {
      saveAdditionalFields(additionalFields);
      if (flushQuestionsRef.current) {
        flushQuestionsRef.current = false;
        debouncedSaveToDatabase.flush();
      }
    }
  }, [additionalFields, saveAdditionalFields, hasHydrated, debouncedSaveToDatabase]);

  // No load-time clean-up of question titles: loading must never change stored titles (US030).
  // A removed question's title is dropped in handleFieldRemoved, in the same event as the remove.

  // --- Event Handlers ---
  // Latest answers, read after an awaited save to keep anything typed meanwhile.
  const latestEntriesRef = useRef(journalEntries);
  useEffect(() => {
    latestEntriesRef.current = journalEntries;
  });

  const handleJournalEntriesChange = (entries: JournalEntries) => {
    setJournalEntries(entries);
    debouncedSaveDraft(entries);
  };

  /**
   * Save a removed question right away, as one save: drop its title in the same render as the
   * question list, so the immediate server save never carries the orphan title.
   */
  const handleFieldRemoved = (fieldName: string) => {
    debouncedSaveDraft.flush();
    setCustomTitles(prevTitles => {
      const titleKey = `${fieldName}_title`;
      if (!(titleKey in prevTitles)) return prevTitles;
      const next = { ...prevTitles };
      delete next[titleKey];
      return next;
    });
    flushQuestionsRef.current = true;
  };

  const handleGoalInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newGoal = e.target.value;
    setUserGoal(newGoal);
    debouncedSaveUserGoal(newGoal);
  };

  const handleCustomTitleChange = (key: string, value: string) => {
    setCustomTitles(prevTitles => ({ ...prevTitles, [key]: value }));
  };

  const handleSaveTemplate = (newTemplate: string) => {
    setPromptTemplate(newTemplate);
    localStorage.setItem('jourin_prompt_template', newTemplate);
    setIsEditorOpen(false);
  };

  /**
   * Validate, build the prompt, and save the entry. The fields are cleared as soon as the entry is backed up
   * in this browser. Without a backup they are cleared only after the save succeeds; if it fails, the user's
   * writing stays on screen with an error.
   */
  const submitCurrentEntry = async (): Promise<SubmittedEntry | null> => {
    if (submittingRef.current) return null; // ignore double clicks while a save is in flight
    if (journalEntries === clearedAnswersRef.current) return null; // already submitted
    setSubmitError(null);

    // Only the questions on screen count; leftovers of removed questions are never validated or saved.
    const answers = normalizeDraft(journalEntries, additionalFields);
    const validation = validateEntry(answers, customTitles, additionalFields);
    if (!validation.ok) {
      if (validation.reason === 'missing-title') {
        alert('One of your questions has no title. Double-click "Write your question" above your answer to name it.');
      }
      return null;
    }

    // Guests keep their entries in the browser, which has no such limit.
    const tooLong = status === 'authenticated' ? findTooLongAnswer(answers, customTitles, additionalFields) : null;
    if (tooLong !== null) {
      const limit = MAX_ANSWER_LENGTH.toLocaleString('en-US');
      setSubmitError(`Your answer to "${tooLong}" is too long. The limit is ${limit} characters.`);
      return null;
    }

    const entry: JournalEntries = { ...answers, userGoal };
    let prompt: string;
    try {
      prompt = generatePromptText(entry, customTitles, promptTemplate);
    } catch (error) {
      if (error instanceof Error) {
        alert(error.message);
      }
      return null;
    }
    const titles = entryTitles(answers, customTitles, additionalFields);
    const submittedAnswers = answers;

    // Clear what was submitted, but keep anything typed while the save was in flight.
    const clearSubmitted = () => {
      debouncedSaveDraft.cancel();
      const cleared = clearSubmittedAnswers(latestEntriesRef.current, submittedAnswers);
      clearedAnswersRef.current = journalEntries;
      setJournalEntries(cleared);
      try {
        localStorage.setItem('jourin_current_draft', JSON.stringify(cleared));
      } catch (error) {
        console.error('Failed to clear the saved draft:', error);
      }
    };

    // Each submission releases the button once, so a slow one never unlocks it for a later one.
    let holdsLock = true;
    const unlock = () => {
      if (!holdsLock) return;
      holdsLock = false;
      submittingRef.current = false;
      setIsSubmitting(false);
    };
    let backedUp = false;
    const handleBackedUp = () => {
      if (backedUp) return;
      backedUp = true;
      clearSubmitted();
      unlock();
    };

    submittingRef.current = true;
    setIsSubmitting(true);
    let result: SubmitEntryResult;
    try {
      result = await onPromptGenerated(prompt, entry, titles, handleBackedUp);
    } catch {
      result = { ok: false, error: 'Something went wrong' };
    } finally {
      unlock();
    }

    if (backedUp) {
      // The entry lives in Your Journey now; a failed save shows there and in the quiet line below.
      return result?.ok ? { entry, customTitles: titles } : null;
    }
    if (!result?.ok) {
      setSubmitError(
        `Your entry was not saved${result?.error ? ` (${result.error})` : ''}. Your writing is still here, so you can try again.`
      );
      return null;
    }

    clearSubmitted();
    return { entry, customTitles: titles };
  };

  const handleGenerateClick = async () => {
    await submitCurrentEntry();
  };

  /** Generate Post uses only the entry just written, never the rest of the history. */
  const handleGeneratePostDB = async () => {
    setGeneratePostError(null);
    const request = ++postRequestRef.current;
    const submitted = await submitCurrentEntry();
    if (!submitted) {
      return;
    }

    try {
      const response = await fetch('/api/generate/db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          entry: toStringFields(submitted.entry),
          customTitles: submitted.customTitles,
          promptTemplate,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate post');
      }

      const { post } = await response.json();
      if (request < shownPostRef.current) return; // a newer post is already shown
      shownPostRef.current = request;
      setGeneratedPostDB(post);
    } catch (error) {
      console.error('Error generating post:', error);
      if (request !== postRequestRef.current) return; // the user has moved on to a newer post
      setGeneratePostError('Your entry was saved, but the post could not be generated. Please try again later.');
    }
  };

  if (!hasHydrated) {
    return <div>Loading...</div>;
  }

  // Disabled until something is answered; titles of extra questions don't count as answers.
  const currentValidation = validateEntry(journalEntries, customTitles, additionalFields);
  const isGenerationDisabled = !currentValidation.ok && currentValidation.reason === 'empty';

  return (
    <>
      {questionsLoadFailed && (
        <p role="alert" className="mb-4 rounded-md bg-yellow-900/60 p-3 text-base xs:text-lg text-yellow-100">
          We couldn&apos;t load your questions from the server, so changes to questions won&apos;t be saved. Reload the page to try again.
        </p>
      )}
      <TimeJournalingSection
        value={journalEntries.timeJournaling || ''}
        onChange={(value) => handleJournalEntriesChange({ ...journalEntries, timeJournaling: value })}
      />

      <JournalingForm
        journalEntries={journalEntries}
        onJournalEntriesChange={handleJournalEntriesChange}
        customTitles={customTitles}
        onCustomTitleChange={handleCustomTitleChange}
        additionalFields={additionalFields}
        setAdditionalFields={setAdditionalFields}
        onFieldRemoved={handleFieldRemoved}
      />

      <div className="mt-8">
        <div className="mt-4 space-y-4">
          <div>
            <textarea
              id="userGoal"
              name="userGoal"
              rows={3} // Or any other number of rows you prefer
              className="shadow-sm focus:ring-indigo-500 focus:border-indigo-500 mt-1 block w-full text-lg xs:text-xl sm:text-2xl md:text-3xl lg:text-4xl border border-gray-600 rounded-md p-4 xs:p-5 sm:p-6 bg-gray-700 text-gray-100"
              placeholder="What's your goal? (e.g., 'Find a full-stack position', 'Build a following for my tech blog')"
              value={userGoal}
              onChange={handleGoalInputChange}
            />
          </div>
        </div>
      </div>

      <div className="mt-6 xs:mt-7 sm:mt-8 flex flex-col items-center">
        {submitError && (
          <p role="alert" className="mb-3 w-full rounded-md bg-red-900/60 p-3 text-base xs:text-lg text-red-100">
            {submitError}
          </p>
        )}
        {hasUnsavedEntries && (
          <p role="status" className="mb-3 w-full text-base text-gray-300">
            Not saved to the database yet. Your writing is kept in this browser, under Your Journey.
          </p>
        )}
        <GeneratePostPromptButton
          onClick={handleGenerateClick}
          disabled={isGenerationDisabled || isSubmitting}
        />
        {status === 'unauthenticated' && (
          <a href="/auth" className="mt-3 xs:mt-4 sm:mt-5 w-full">
            <button
              className="w-full flex justify-center py-2 xs:py-3 sm:py-4 md:py-5 px-3 xs:px-4 sm:px-5 md:px-6 border border-transparent rounded-md shadow-sm text-base xs:text-lg sm:text-xl md:text-2xl font-medium text-white bg-green-700 hover:bg-green-800  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
            >
              Log in to Generate a Post
            </button>
          </a>
        )}
        {status === 'authenticated' && (
          <div className="mt-3 xs:mt-4 sm:mt-5 w-full">
            <GeneratePostPromptButtonDB
              onClick={handleGeneratePostDB}
              disabled={isGenerationDisabled || isSubmitting}
            />
            {generatePostError && (
              <p role="alert" className="mt-2 text-base text-red-300">
                {generatePostError}
              </p>
            )}
          </div>
        )}
        <button
          onClick={() => setIsEditorOpen(true)}
          className="mt-2 text-base xs:text-lg sm:text-xl md:text-2xl text-blue-500 hover:underline"
        >
          Customize Prompt
        </button>
      </div>

      {generatedPostDB && <GeneratedPostDisplayDB post={generatedPostDB} />}

      {isEditorOpen && (
        <PromptTemplateEditor
          initialTemplate={promptTemplate}
          onSave={handleSaveTemplate}
          onClose={() => setIsEditorOpen(false)}
        />
      )}
    </>
  );
}

/** Keep only string answers (plus the goal), which is what the post generator accepts. */
function toStringFields(entry: JournalEntries): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === 'string') fields[key] = value;
  }
  return fields;
}
