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
import type { QuestionRepository } from '../ports/QuestionRepository';
import { httpQuestionRepository } from '../adapters/httpQuestionRepository';
import { localQuestionRepository, type BrowserQuestionRepository } from '../adapters/localQuestionRepository';

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

/** How long edits wait before one server save. */
export const QUESTION_SAVE_DELAY_MS = 500;

const defaultQuestions = () => questionsFromLegacy(null, null);

/**
 * The user's Reflection Questions on the page: loaded from the server (signed in) or this browser (guest),
 * and saved back after each edit. `customTitles` and `ownIds` are the old shapes the components still use.
 * - Nothing is saved before a good load, so defaults or guest questions never overwrite a user's real ones.
 * - Signed in: one debounced save per burst of edits; `flush()` makes the next save immediate (remove).
 * - Guest: every edit is written to this browser right away.
 */
export function useQuestions(status: SessionStatus, repositories?: { server: QuestionRepository; browser: BrowserQuestionRepository }) {
  const server = repositories?.server ?? httpQuestionRepository;
  const browser = repositories?.browser ?? localQuestionRepository;
  const [questions, setQuestions] = useState<Question[]>(defaultQuestions);
  const [loadFailed, setLoadFailed] = useState(false);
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

  /**
   * Loads the questions for the current session. Signed in: resolves with null when they could not be loaded.
   * Guest: returns at once (no await), so the page is ready in the same pass as before; null when a stored
   * question list can't be read (what could be read is shown, but never pruned against or saved).
   */
  const load = useCallback((): Question[] | null | Promise<Question[] | null> => {
    if (status === 'authenticated') {
      return loadFromServer();
    }
    const { questions: loaded, complete } = browser.loadNow();
    browserWritableRef.current = complete;
    editedRef.current = false;
    setQuestions(loaded);
    return complete ? loaded : null;

    async function loadFromServer() {
      readyRef.current = false;
      try {
        const { questions: loaded } = await server.load();
        readyRef.current = true;
        setLoadFailed(false);
        editedRef.current = false;
        setQuestions(loaded);
        return loaded;
      } catch (error) {
        console.error('Failed to load questions from the server:', error);
        setLoadFailed(true);
        return null;
      }
    }
  }, [status, server, browser]);

  const saveToServer = useMemo(
    () =>
      debounce(async (latest: Question[]) => {
        if (statusRef.current !== 'authenticated' || !readyRef.current) return;
        try {
          await server.save({ questions: latest, focuses: [] }, null);
        } catch (error) {
          console.error('Error saving questions to the server:', error);
        }
      }, QUESTION_SAVE_DELAY_MS),
    [server]
  );

  useEffect(() => {
    if (!editedRef.current) return;
    editedRef.current = false;
    if (status === 'authenticated') {
      saveToServer(questions);
      if (flushRef.current) {
        flushRef.current = false;
        saveToServer.flush();
      }
    } else if (status === 'unauthenticated' && browserWritableRef.current) {
      try {
        browser.saveNow({ questions, focuses: [] }, null);
      } catch (error) {
        console.error('Failed to save questions in this browser:', error);
      }
    }
  }, [questions, status, saveToServer, browser]);

  /** Rename by the old `customTitles` key: a Default Question key, or `<id>_title` for an Own Question. */
  const setTitle = useCallback((key: string, title: string) => {
    editedRef.current = true;
    setQuestions(prev => withTitle(prev, key, title));
  }, []);

  /** Add, remove or reorder Own Questions by id, like a state setter of the old `additionalFields`. */
  const setOwnQuestionIds = useCallback((action: SetStateAction<string[]>) => {
    editedRef.current = true;
    setQuestions(prev => withOwnQuestionIds(prev, typeof action === 'function' ? action(ownQuestionIds(prev)) : action));
  }, []);

  /** Save the next change at once instead of after the debounce (a removed question must not come back). */
  const flush = useCallback(() => {
    flushRef.current = true;
  }, []);

  const customTitles: CustomTitles = useMemo(() => toCustomTitles(questions), [questions]);
  const ownIdsKey = JSON.stringify(ownQuestionIds(questions));
  // Same array while the ids are the same, so a rename doesn't look like a list change.
  const ownIds = useMemo<string[]>(() => JSON.parse(ownIdsKey), [ownIdsKey]);

  return { questions, customTitles, ownIds, loadFailed, load, setTitle, setOwnQuestionIds, flush };
}
