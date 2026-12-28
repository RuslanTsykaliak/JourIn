"use client";

import React, { useEffect, useRef, useState } from 'react';
import type { Focus } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import { FOCUS_ROW_CLASS } from './focusMenu';
import FocusNameField from './focusNameField';

const ROW_BUTTON_CLASS =
  'min-h-11 shrink-0 rounded-md px-3 text-base xs:text-lg text-gray-300 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400';

function deleteMessage(name: string, unused: number): string {
  if (unused === 0) return `Delete focus '${name}'? Your questions stay.`;
  const questions = unused === 1 ? "1 ready-made question? It won't" : `${unused} ready-made questions? They won't`;
  return `Delete focus '${name}' and its ${questions} come back. Your own questions and old entries stay.`;
}

interface FocusListEditorProps {
  focuses: Focus[];
  onRename: (focusId: string, name: string) => CreateFocusResult;
  /** The ids of the ready-made questions that go with this focus. */
  unusedQuestions: (focusId: string) => string[];
  /** `unusedIds`: the questions the user agreed to delete with it. */
  onDelete: (focusId: string, unusedIds: string[]) => Promise<void>;
  onDone: () => void;
  /** Closes the menu: there is nothing left to edit. */
  onLastDeleted: () => void;
}

/** Every focus with Rename and Delete. It stays open after a change, so several can be done in a row. */
export default function FocusListEditor({ focuses, onRename, unusedQuestions, onDelete, onDone, onLastDeleted }: FocusListEditorProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /** The button that gets the keyboard after the next render. */
  const nextButtonRef = useRef<{ focusId: string; action: 'rename' | 'delete' } | null>({ focusId: focuses[0].id, action: 'rename' });

  useEffect(() => {
    const next = nextButtonRef.current;
    nextButtonRef.current = null;
    if (next) listRef.current?.querySelector<HTMLElement>(`[data-${next.action}="${next.focusId}"]`)?.focus();
  }, [focuses, renamingId]);

  // A delete takes a moment: a second Enter on the same button must not ask again.
  const isDeletingRef = useRef(false);
  const remove = async ({ id, name }: Focus) => {
    if (isDeletingRef.current) return;
    const unusedIds = unusedQuestions(id);
    if (!window.confirm(deleteMessage(name, unusedIds.length))) return;
    const index = focuses.findIndex(focus => focus.id === id);
    const next = focuses[index + 1] ?? focuses[index - 1];
    if (next) nextButtonRef.current = { focusId: next.id, action: 'delete' };
    setRenamingId(null);
    if (!next) onLastDeleted();
    isDeletingRef.current = true;
    await onDelete(id, unusedIds);
    isDeletingRef.current = false;
  };

  return (
    <>
      <ul ref={listRef}>
        {focuses.map(focus => (
          <li key={focus.id}>
            {focus.id === renamingId ? (
              <FocusNameField
                initialName={focus.name}
                submitLabel="Save"
                onSubmit={name => {
                  const result = onRename(focus.id, name);
                  if (result.ok) {
                    nextButtonRef.current = { focusId: focus.id, action: 'rename' };
                    setRenamingId(null);
                  }
                  return result;
                }}
              />
            ) : (
              <div className="flex items-center gap-1 pl-4 pr-1 text-base xs:text-lg text-gray-100">
                <span className="mr-3 min-w-0 flex-1 wrap-anywhere">{focus.name}</span>
                <button
                  type="button"
                  data-rename={focus.id}
                  aria-label={`Rename ${focus.name}`}
                  onClick={() => setRenamingId(focus.id)}
                  className={ROW_BUTTON_CLASS}
                >
                  Rename
                </button>
                <button
                  type="button"
                  data-delete={focus.id}
                  aria-label={`Delete ${focus.name}`}
                  onClick={() => remove(focus)}
                  className={ROW_BUTTON_CLASS}
                >
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onDone} className={FOCUS_ROW_CLASS}>
        Done
      </button>
    </>
  );
}
