// app/components/promptInputSection.tsx
"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';

import FocusSwitch from './focusSwitch';
import JournalingForm, { EMPTY_FOCUS_MESSAGE_ID } from './journalingForm';
import TimeJournalingSection from './timeJournalingSection';

import GeneratePostButton from './generatePostButton';
import PostResult from './postResult';
import PromptTemplateEditor from './promptTemplateEditor';
import { JournalEntries, CustomTitles } from '../types';
import { debounce } from '../utils/debounce';
import { generatePromptText } from '../utils/generatePromptText';
import { defaultPromptTemplate } from '../lib/promptTemplate';
import {
  clearSubmittedAnswers,
  emptyAnswers,
  entryTitles,
  findTooLongAnswer,
  hasAnswer,
  hiddenAnswerCount,
  MAX_ANSWER_LENGTH,
  normalizeDraft,
  onlyAnswered,
  validateEntry,
} from '@/modules/reflection/domain/entry';
import type { SubmitEntryResult } from '@/modules/reflection/application/submitEntry';
import { usePostResult } from '@/modules/posts/ui/usePostResult';
import { useOpenFocus } from '@/modules/reflection/ui/useOpenFocus';
import { useQuestions } from '@/modules/reflection/ui/useQuestions';
import { ALL_VIEW, hasQuestionWithoutFocus, isShownIn, viewName } from '@/modules/reflection/domain/focus';
import { unusedTemplateQuestions } from '@/modules/reflection/domain/templates';
import { hasCard, ownQuestionIds, toCustomTitles } from '@/modules/reflection/domain/question';

interface PromptInputSectionProps {
  /**
   * Saves the entry. The fields are cleared when `onBackedUp` runs (the text is safe in this browser), or else
   * only when this resolves with ok.
   */
  onPromptGenerated: (
    prompt: string,
    entry: JournalEntries,
    customTitles: CustomTitles,
    onBackedUp: (entryId: string) => void
  ) => Promise<SubmitEntryResult>;
  /** Some entries are kept in this browser because the database does not have them yet. */
  hasUnsavedEntries?: boolean;
  /** Is this entry still waiting for the database? Without it, only the save of the click counts. */
  isWaiting?: (entryId: string) => boolean;
}

/** `openMenu` while the focus switch is open. Never a question id: those have no `#`. */
const SWITCH_MENU = '#switch';
/** Long enough to see what other tabs stored while a browser question was open, too short to notice. */
const OTHER_TABS_DELAY_MS = 100;

export default function PromptInputSection({
  onPromptGenerated,
  hasUnsavedEntries = false,
  isWaiting,
}: PromptInputSectionProps) {
  const { data: session, status } = useSession();
  // Whose result it is, like the journal's scope: a post is never shown under another account.
  const owner = status === 'authenticated' ? `user:${session?.user?.id ?? ''}` : status === 'unauthenticated' ? 'guest' : null;
  const posts = usePostResult(owner);
  const [journalEntries, setJournalEntries] = useState<JournalEntries>(emptyAnswers);

  const [userGoal, setUserGoal] = useState<string>('');
  const [promptTemplate, setPromptTemplate] = useState<string>(defaultPromptTemplate);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // The answers that were cleared last: a click handled before the page re-rendered still sees them.
  const clearedAnswersRef = useRef<JournalEntries | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // The Reflection Questions: loading, saving and the "never save before a good load" rule live in useQuestions.
  const questions = useQuestions(status, session?.user?.id);
  const { customTitles, ownIds: additionalFields, loadFailed: questionsLoadFailed, load: loadQuestions } = questions;
  // At most one focus menu is open: the switch, or the icon of one question.
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const cards = useMemo(() => questions.questions.filter(hasCard), [questions.questions]);
  // An open icon menu keeps No focus open: the last question leaves it only when that menu closes.
  const noFocusAvailable =
    questions.focuses.length > 0 && (hasQuestionWithoutFocus(cards) || cards.some(question => question.id === openMenu));
  // What the page shows: All, one focus or No focus. Remembered per person in this browser.
  const { view, open: openView, restore: restoreOpenFocus } = useOpenFocus(owner, questions.focuses, {
    ready: questions.canEditFocuses,
    noFocusAvailable,
  });
  const changeMenu = (menu: string, open: boolean) => setOpenMenu(current => (open ? menu : current === menu ? null : current));

  // The view only hides cards. Drafts, checks, saving and the Post Prompt keep using every question.
  const shownIds = useMemo(
    // A question keeps showing while its own menu is open, and hides when that closes.
    () => cards.filter(question => isShownIn(question, view) || question.id === openMenu).map(question => question.id),
    [cards, view, openMenu]
  );
  // Time Journaling has no card and no focus: only All shows it. The Goal too, but that is not an answer.
  const hiddenIds = questions.questions
    .filter(question => (hasCard(question) ? !shownIds.includes(question.id) : view.kind !== 'all'))
    .map(question => question.id);
  const menuQuestion = cards.find(question => question.id === openMenu);

  /** Remembers the view, so a new name never changes what is open: until the user chooses, it depends on the names. */
  const renameFocus = (focusId: string, name: string) => {
    const result = questions.renameFocus(focusId, name);
    if (result.ok) openView(view);
    return result;
  };

  /** The ready-made questions that go with a deleted focus. One with text stays, also text another tab stored. */
  const unusedQuestions = (focusId: string): string[] => {
    const draft = readStoredDraft();
    if (!draft) return []; // unreadable: nothing is sure to be unused
    return unusedTemplateQuestions(questions.questions, focusId).filter(id => !hasAnswer(journalEntries, id) && !hasAnswer(draft, id));
  };

  /** Opens All when the open focus is deleted. Text typed in its questions stays. */
  const deleteNow = (focusId: string, unusedIds: string[]) => {
    const stillUnused = unusedQuestions(focusId); // another tab may have stored text while the user was asked
    openView(view.kind === 'focus' && view.focusId === focusId ? ALL_VIEW : view);
    questions.deleteFocus(focusId, unusedIds.filter(id => stillUnused.includes(id)));
  };
  const deleteNowRef = useRef(deleteNow);
  useEffect(() => {
    deleteNowRef.current = deleteNow;
  });
  /**
   * Waits a moment first: right after the question closes, this tab still reads the old browser storage, without
   * what another tab stored meanwhile. The check and the save must both see that.
   */
  const deleteFocus = async (focusId: string, unusedIds: string[]) => {
    await new Promise(resolve => setTimeout(resolve, OTHER_TABS_DELAY_MS));
    deleteNowRef.current(focusId, unusedIds);
  };

  // --- Data Source: Load on Mount ---
  useEffect(() => {
    if (status === 'loading') {
      return; // Wait until we know whether to read the server or the browser.
    }
    let cancelled = false;
    const loadData = async () => {
      restoreOpenFocus();
      // The server for signed-in users, this browser for guests. Null when the server ones failed to load, or
      // when a guest's stored question list can't be read. Guests get them at once, with no await.
      const pending = loadQuestions();
      const loaded = pending instanceof Promise ? await pending : pending;
      if (cancelled) return; // another session took over while these were loading
      const titlesForSeed: CustomTitles = loaded ? toCustomTitles(loaded) : {};
      // The question list on screen. Unknown when loading it failed: then the draft is not pruned.
      const loadedAdditionalFields: string[] | null = loaded ? ownQuestionIds(loaded) : null;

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
    return () => {
      cancelled = true;
    };
  }, [status, loadQuestions, restoreOpenFocus]);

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
   * Save a removed question right away, as one save. Its title goes with it (it lives on the Question),
   * so the immediate server save never carries an orphan title.
   */
  const handleFieldRemoved = () => {
    debouncedSaveDraft.flush();
    questions.flush();
  };

  const handleGoalInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newGoal = e.target.value;
    setUserGoal(newGoal);
    debouncedSaveUserGoal(newGoal);
  };

  const handleCustomTitleChange = questions.setTitle;

  const handleSaveTemplate = (newTemplate: string) => {
    setPromptTemplate(newTemplate);
    localStorage.setItem('jourin_prompt_template', newTemplate);
    setIsEditorOpen(false);
  };

  /**
   * "Generate Post": validate, build the prompt, open the result and save the entry. The fields are cleared as
   * soon as the entry is backed up in this browser, and jourIn AI starts then. Without a backup both wait for
   * the save; if it fails, the user's writing stays on screen with an error and no post is written.
   */
  const handleGenerateClick = async () => {
    const focusName = view.kind === 'focus' ? viewName(view, questions.focuses) : undefined; // the focus of the click, also when the user switches while it saves
    /** A problem in a hidden question can only be fixed where it shows. */
    const showQuestion = (questionId: string) => {
      if (hiddenIds.includes(questionId)) openView(ALL_VIEW);
    };
    if (submittingRef.current) return; // ignore double clicks while a save is in flight
    if (journalEntries === clearedAnswersRef.current) return; // already submitted
    setSubmitError(null);

    // Only the questions on screen count; leftovers of removed questions are never validated or saved.
    const answers = normalizeDraft(journalEntries, additionalFields);
    const validation = validateEntry(answers, customTitles, additionalFields);
    if (!validation.ok) {
      if (validation.reason === 'missing-title') {
        showQuestion(validation.questionKey);
        alert('One of your questions has no title. Double-click "Write your question" above your answer to name it.');
      }
      return;
    }

    // Guests keep their entries in the browser, which has no such limit.
    const signedIn = status === 'authenticated';
    const tooLong = signedIn ? findTooLongAnswer(answers, customTitles, additionalFields) : null;
    if (tooLong !== null) {
      showQuestion(tooLong.questionKey);
      const limit = MAX_ANSWER_LENGTH.toLocaleString('en-US');
      setSubmitError(`Your answer to "${tooLong.title}" is too long. The limit is ${limit} characters.`);
      return;
    }

    // Without the focus: the Post Prompt and jourIn AI never get it. It is added for saving only.
    const entry: JournalEntries = { ...onlyAnswered(answers), userGoal };
    let prompt: string;
    try {
      // An empty template means the default one, as on the server.
      prompt = generatePromptText(entry, customTitles, promptTemplate || undefined);
    } catch (error) {
      if (error instanceof Error) {
        alert(error.message);
      }
      return;
    }
    const titles = entryTitles(answers, customTitles, additionalFields);
    const submittedAnswers = answers;

    // The post is built only from this entry, never from the history. A new click replaces the old result.
    const run = posts.open({
      prompt,
      request: { entry: toStringFields(entry), customTitles: titles, promptTemplate },
      writes: signedIn,
    });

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
    const handleBackedUp = (entryId: string) => {
      if (backedUp) return;
      backedUp = true;
      clearSubmitted();
      unlock();
      posts.backedUp(run, entryId);
    };

    submittingRef.current = true;
    setIsSubmitting(true);
    let result: SubmitEntryResult;
    try {
      result = await onPromptGenerated(prompt, focusName ? { ...entry, focus: focusName } : entry, titles, handleBackedUp);
    } catch {
      result = { ok: false, error: 'Something went wrong' };
    } finally {
      unlock();
    }
    posts.saved(run, !!result?.ok, result?.ok && typeof result.entry.id === 'string' ? result.entry.id : undefined);

    // Backed up: the entry lives in Your Journey now; a failed save shows there and in the quiet line below.
    if (backedUp) return;
    if (!result?.ok) {
      setSubmitError(
        `Your entry was not saved${result?.error ? ` (${result.error})` : ''}. Your writing is still here, so you can try again.`
      );
      return;
    }
    clearSubmitted();
  };

  const result = posts.result;

  if (!hasHydrated) {
    return <div>Loading...</div>;
  }

  // Disabled until something is answered; titles of extra questions don't count as answers.
  const currentValidation = validateEntry(journalEntries, customTitles, additionalFields);
  const isGenerationDisabled = !currentValidation.ok && currentValidation.reason === 'empty';

  const hiddenAnswers = hiddenAnswerCount(journalEntries, hiddenIds);

  return (
    <>
      {questionsLoadFailed && (
        <p role="alert" className="mb-4 rounded-md bg-yellow-900/60 p-3 text-base xs:text-lg text-yellow-100">
          We couldn&apos;t load your questions from the server, so changes to questions won&apos;t be saved. Reload the page to try again.
        </p>
      )}
      {/* Hidden, not removed: it holds the times picked but not inserted yet. */}
      <div hidden={view.kind !== 'all'}>
        <TimeJournalingSection
          value={journalEntries.timeJournaling || ''}
          onChange={(value) => handleJournalEntriesChange({ ...journalEntries, timeJournaling: value })}
        />
      </div>

      {/* Without the user's questions there is nothing to switch, and a new focus could not be saved. */}
      {questions.canEditFocuses && (
        <div className="mt-6 text-left">
          <FocusSwitch
            focuses={questions.focuses}
            view={view}
            noFocusAvailable={noFocusAvailable}
            onSwitch={openView}
            onCreate={questions.createFocus}
            onRename={renameFocus}
            unusedQuestions={unusedQuestions}
            onDelete={deleteFocus}
            menuOpen={openMenu === SWITCH_MENU}
            onMenuOpenChange={open => changeMenu(SWITCH_MENU, open)}
            describedBy={shownIds.length === 0 ? EMPTY_FOCUS_MESSAGE_ID : undefined}
          />
        </div>
      )}

      <JournalingForm
        journalEntries={journalEntries}
        onJournalEntriesChange={handleJournalEntriesChange}
        customTitles={customTitles}
        onCustomTitleChange={handleCustomTitleChange}
        additionalFields={additionalFields}
        // A new question joins the open focus. In All and No focus it has none.
        setAdditionalFields={ids => questions.setOwnQuestionIds(ids, view.kind === 'focus' ? [view.focusId] : [])}
        onFieldRemoved={handleFieldRemoved}
        shownIds={shownIds}
        closesWhenEmpty={view.kind === 'no-focus'}
        onShowAll={() => openView(ALL_VIEW)}
        onDragFinished={() => setOpenMenu(null)}
        focusMenus={
          questions.canEditFocuses
            ? {
                focuses: questions.focuses,
                ticks: Object.fromEntries(cards.map(question => [question.id, question.focuses])),
                openId: menuQuestion?.id ?? null,
                hidesOnClose: menuQuestion !== undefined && !isShownIn(menuQuestion, view),
                onOpenChange: changeMenu,
                onTicksChange: questions.setTicks,
                onCreate: (questionId, name) => questions.createFocus(name, questionId),
              }
            : undefined
        }
      />

      <div className="mt-8" hidden={view.kind !== 'all'}>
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
        {hiddenAnswers > 0 && (
          <p className="mb-3 w-full text-base text-gray-300">
            Includes {hiddenAnswers} {hiddenAnswers === 1 ? 'answer' : 'answers'} {view.kind === 'no-focus' ? 'not shown here' : 'hidden by this focus'}.
          </p>
        )}
        <GeneratePostButton
          onClick={handleGenerateClick}
          disabled={isGenerationDisabled || isSubmitting}
          signedIn={status === 'authenticated'}
        />
        {result && (
          <PostResult
            key={result.runId}
            prompt={result.prompt}
            post={result.post}
            saved={result.saveOk || (!!result.entryId && !!isWaiting && !isWaiting(result.entryId))}
            savingWithoutBackup={result.writes && result.saving && !result.backedUp}
            onTryAgain={posts.tryAgain}
            onCustomize={() => setIsEditorOpen(true)}
          />
        )}
      </div>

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

/** The answers stored in this browser: empty when there are none, null when they can't be read. */
function readStoredDraft(): JournalEntries | null {
  try {
    const draft: unknown = JSON.parse(localStorage.getItem('jourin_current_draft') ?? '{}');
    return typeof draft === 'object' ? (draft as JournalEntries | null) : null;
  } catch {
    return null;
  }
}

/** Keep only string answers (plus the goal), which is what the post generator accepts. */
function toStringFields(entry: JournalEntries): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === 'string') fields[key] = value;
  }
  return fields;
}
