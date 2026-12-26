'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import type { CustomTitles } from '@/app/types';
import { debounce } from '@/app/utils/debounce';
import {
  ownQuestionIds,
  questionsFromLegacy,
  toCustomTitles,
  withOwnQuestionIds,
  withTitle,
  type Question,
} from '../domain/question';
import {
  checkFocusName,
  focusChanges,
  withoutFocus,
  withTicks,
  type Focus,
  type FocusNameProblem,
  type QuestionsAndFocuses,
} from '../domain/focus';
import type { QuestionRepository } from '../ports/QuestionRepository';
import { httpQuestionRepository } from '../adapters/httpQuestionRepository';
import { localQuestionRepository, type BrowserQuestionRepository } from '../adapters/localQuestionRepository';

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

/** How long edits wait before one server save. */
export const QUESTION_SAVE_DELAY_MS = 500;

const NO_FOCUSES: Focus[] = [];
const defaultData = (): QuestionsAndFocuses => ({ questions: questionsFromLegacy(null, null), focuses: NO_FOCUSES });
const newFocusId = () => `focus_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

export type CreateFocusResult = { ok: true; focus: Focus } | ({ ok: false } & FocusNameProblem);

/**
 * The user's Reflection Questions and Focuses on the page: loaded from the server (signed in) or this browser
 * (guest), and saved back after each edit. `customTitles` and `ownIds` are the old shapes the components still use.
 * - Nothing is saved before a good load, so defaults or guest questions never overwrite a user's real ones.
 * - Signed in: one debounced save per burst of edits, and one save at a time; `flush()` makes the next save
 *   immediate (remove). Guest: every edit is written to this browser right away.
 * - A save carries only the focus changes made here since the last confirmed one, so a failed save's changes go
 *   with the next save and another device's focuses stay (US055).
 * - A save also says for which account the questions were loaded, so it is never stored in another one (US062).
 */
export function useQuestions(status: SessionStatus, userId?: string, repositories?: { server: QuestionRepository; browser: BrowserQuestionRepository }) {
  const server = repositories?.server ?? httpQuestionRepository;
  const browser = repositories?.browser ?? localQuestionRepository;
  // The ref is the latest list, also between two edits in one event; the state mirrors it for rendering.
  const [data, setData] = useState<QuestionsAndFocuses>(defaultData);
  const dataRef = useRef(data);
  const [loadFailed, setLoadFailed] = useState(false);
  // False while loading, and when the questions could not be loaded: a focus made then could not be saved.
  const [canEditFocuses, setCanEditFocuses] = useState(false);
  // True once the signed-in user's questions were loaded successfully.
  const readyRef = useRef(false);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  });
  // Set by an edit, so a change made by loading is never saved back.
  const editedRef = useRef(false);
  const flushRef = useRef(false);
  // False while a guest's stored question list can't be read: then nothing is saved over it.
  const browserWritableRef = useRef(true);
  // The last list the storage confirmed: focus changes are worked out against it.
  const confirmedRef = useRef<QuestionsAndFocuses>(data);
  // Counts the loads. A save that belongs to an earlier one (maybe another account) is never sent or confirmed.
  const loadCountRef = useRef(0);
  const loadedForRef = useRef<string | undefined>(undefined);

  const show = useCallback((next: QuestionsAndFocuses) => {
    dataRef.current = next;
    setData(next);
  }, []);
  const edit = useCallback(
    (change: (current: QuestionsAndFocuses) => QuestionsAndFocuses) => {
      const current = dataRef.current;
      const next = change(current);
      if (next.questions === current.questions && next.focuses === current.focuses) return; // nothing to save
      editedRef.current = true;
      show(next);
    },
    [show]
  );

  /**
   * Loads the questions for the current session. Signed in: resolves with null when they could not be loaded.
   * Guest: returns at once (no await), so the page is ready in the same pass as before; null when a stored
   * question list can't be read (what could be read is shown, but never pruned against or saved).
   */
  const load = useCallback((): Question[] | null | Promise<Question[] | null> => {
    loadCountRef.current += 1;
    const thisLoad = loadCountRef.current;
    if (status === 'authenticated') {
      loadedForRef.current = userId;
      return loadFromServer();
    }
    const { complete, ...loaded } = browser.loadNow();
    browserWritableRef.current = complete;
    showLoaded(loaded);
    setCanEditFocuses(complete);
    return complete ? loaded.questions : null;

    function showLoaded(loaded: QuestionsAndFocuses) {
      editedRef.current = false;
      confirmedRef.current = loaded;
      show(loaded);
    }

    async function loadFromServer() {
      readyRef.current = false;
      setCanEditFocuses(false);
      try {
        const loaded = await server.load();
        if (thisLoad !== loadCountRef.current) return null; // a newer load took over
        readyRef.current = true;
        setLoadFailed(false);
        showLoaded(loaded);
        setCanEditFocuses(true);
        return loaded.questions;
      } catch (error) {
        console.error('Failed to load questions from the server:', error);
        if (thisLoad === loadCountRef.current) setLoadFailed(true);
        return null;
      }
    }
  }, [status, userId, server, browser, show]);

  const savingRef = useRef(false);
  const nextSaveRef = useRef<{ data: QuestionsAndFocuses; load: number } | null>(null);
  /** One save at a time: while one is running, only the latest list waits for it. */
  const sendSaves = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    while (nextSaveRef.current) {
      const { data: latest, load: savedLoad } = nextSaveRef.current;
      nextSaveRef.current = null;
      if (statusRef.current !== 'authenticated' || !readyRef.current || savedLoad !== loadCountRef.current) continue;
      try {
        await server.save(latest, focusChanges(confirmedRef.current, latest), loadedForRef.current);
        if (savedLoad === loadCountRef.current) confirmedRef.current = latest;
      } catch (error) {
        console.error('Error saving questions to the server:', error);
      }
    }
    savingRef.current = false;
  }, [server]);

  const saveToServer = useMemo(
    () =>
      debounce((latest: QuestionsAndFocuses, savedLoad: number) => {
        nextSaveRef.current = { data: latest, load: savedLoad };
        void sendSaves();
      }, QUESTION_SAVE_DELAY_MS),
    [sendSaves]
  );

  useEffect(() => {
    if (!editedRef.current) return;
    editedRef.current = false;
    if (status === 'authenticated') {
      if (!readyRef.current) return;
      saveToServer(data, loadCountRef.current);
      if (flushRef.current) {
        flushRef.current = false;
        saveToServer.flush();
      }
    } else if (status === 'unauthenticated' && browserWritableRef.current) {
      try {
        browser.saveNow(data, focusChanges(confirmedRef.current, data));
        confirmedRef.current = data;
      } catch (error) {
        console.error('Failed to save questions in this browser:', error);
      }
    }
  }, [data, status, saveToServer, browser]);

  /** Rename by the old `customTitles` key: a Default Question key, or `<id>_title` for an Own Question. */
  const setTitle = useCallback(
    (key: string, title: string) => edit(({ questions, focuses }) => ({ questions: withTitle(questions, key, title), focuses })),
    [edit]
  );

  /**
   * Add, remove or reorder Own Questions by id, like a state setter of the old `additionalFields`. A new one
   * joins `focusesForNew` in the same update.
   */
  const setOwnQuestionIds = useCallback(
    (action: SetStateAction<string[]>, focusesForNew: string[] = []) =>
      edit(({ questions, focuses }) => ({
        questions: withOwnQuestionIds(questions, typeof action === 'function' ? action(ownQuestionIds(questions)) : action, focusesForNew),
        focuses,
      })),
    [edit]
  );

  /** Creates a Focus, and puts it on `questionId` when given. Returns why the name can't be used otherwise. */
  const createFocus = useCallback(
    (text: string, questionId?: string): CreateFocusResult => {
      const check = checkFocusName(text, dataRef.current.focuses);
      if (!check.ok) return check;
      const focus: Focus = { id: newFocusId(), name: check.name };
      edit(({ questions, focuses }) => {
        const ticked = questions.find(question => question.id === questionId);
        return {
          questions: ticked ? withTicks(questions, ticked.id, [...ticked.focuses, focus.id]) : questions,
          focuses: [...focuses, focus],
        };
      });
      return { ok: true, focus };
    },
    [edit]
  );

  /** Renames a Focus, or returns why the name can't be used. Entries keep the name they were written with. */
  const renameFocus = useCallback(
    (focusId: string, text: string): CreateFocusResult => {
      const known = dataRef.current.focuses;
      const check = checkFocusName(text, known, focusId);
      if (!check.ok) return check;
      const renamed: Focus = { id: focusId, name: check.name };
      if (known.some(focus => focus.id === focusId && focus.name !== check.name)) {
        edit(({ questions, focuses }) => ({ questions, focuses: focuses.map(focus => (focus.id === focusId ? renamed : focus)) }));
      }
      return { ok: true, focus: renamed };
    },
    [edit]
  );

  /**
   * Deletes a Focus and keeps its questions, except these unused Template Questions. Saved at once, so nothing
   * comes back after a quick reload.
   */
  const deleteFocus = useCallback(
    (focusId: string, unusedIds: string[] = []) => {
      flushRef.current = true;
      edit(current => {
        const { questions, focuses } = withoutFocus(current, focusId);
        return { questions: questions.filter(question => !unusedIds.includes(question.id)), focuses };
      });
    },
    [edit]
  );

  /** The full list of focuses one question is in. */
  const setTicks = useCallback(
    (questionId: string, focusIds: string[]) =>
      edit(({ questions, focuses }) => ({ questions: withTicks(questions, questionId, focusIds), focuses })),
    [edit]
  );

  /** Save the next change at once instead of after the debounce (a removed question must not come back). */
  const flush = useCallback(() => {
    flushRef.current = true;
  }, []);

  const { questions } = data;
  const customTitles: CustomTitles = useMemo(() => toCustomTitles(questions), [questions]);
  const ownIdsKey = JSON.stringify(ownQuestionIds(questions));
  // Same array while the ids are the same, so a rename doesn't look like a list change.
  const ownIds = useMemo<string[]>(() => JSON.parse(ownIdsKey), [ownIdsKey]);

  return {
    questions,
    /** Empty while they can't be edited: focuses that belong to a guest never show under an account. */
    focuses: canEditFocuses ? data.focuses : NO_FOCUSES,
    canEditFocuses,
    customTitles,
    ownIds,
    loadFailed,
    load,
    setTitle,
    setOwnQuestionIds,
    createFocus,
    renameFocus,
    deleteFocus,
    setTicks,
    flush,
  };
}
