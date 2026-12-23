"use client";

import React from 'react';
import type { Focus } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import FocusMenu, { FOCUS_ROW_CLASS } from './focusMenu';
import NewFocusField from './newFocusField';

/** The id of a question's focus icon, so the keyboard can be sent there. */
export const focusButtonId = (questionId: string) => `focus-of-${questionId}`;

interface QuestionFocusButtonProps {
  questionId: string;
  title: string;
  focuses: Focus[];
  /** The ids of the focuses this question is in. */
  ticks: string[];
  onTicksChange: (focusIds: string[]) => void;
  /** Creates a focus with this question in it. */
  onCreate: (name: string) => CreateFocusResult;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean, keyboardAt: Element | null) => void;
}

/** The faint ○ (no focus) or ◐ (in a focus) beside a question's title. A click opens the focuses as checkboxes. */
export default function QuestionFocusButton({
  questionId,
  title,
  focuses,
  ticks,
  onTicksChange,
  onCreate,
  menuOpen,
  onMenuOpenChange,
}: QuestionFocusButtonProps) {
  const names = focuses.filter(focus => ticks.includes(focus.id)).map(focus => focus.name);
  const hint = names.length > 0 ? `Focus: ${names.join(', ')}` : 'No focus: shown only in All';
  return (
    <FocusMenu
      buttonId={focusButtonId(questionId)}
      // Never only the hint: the switch is called "Focus: ..." too.
      label={`${title.trim() || 'Question without a title'} (${hint})`}
      open={menuOpen}
      onOpenChange={onMenuOpenChange}
      // Only the sign is faint, so the hint stays readable.
      buttonClassName="group/focus relative inline-flex size-11 items-center justify-center rounded-full text-2xl leading-none text-gray-300/50 pointer-coarse:text-gray-300 hover:text-gray-100 focus-visible:text-gray-100 aria-expanded:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      button={
        <>
          <span aria-hidden="true">{names.length > 0 ? '◐' : '○'}</span>
          <span
            aria-hidden="true"
            className="invisible group-hover/focus:visible group-focus-visible/focus:visible pointer-events-none absolute bottom-full left-0 z-10 mb-1 w-max max-w-[calc(100vw-3rem)] rounded-md border border-gray-600 bg-gray-900 px-2 py-1 text-left text-xs font-medium text-gray-100 wrap-anywhere"
          >
            {hint}
          </span>
        </>
      }
    >
      {() => (
        <>
          {focuses.length > 0 && <ul>
            {focuses.map(focus => {
              const isTicked = ticks.includes(focus.id);
              return (
                <li key={focus.id}>
                  <label className={`${FOCUS_ROW_CLASS} cursor-pointer`}>
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={() => onTicksChange(isTicked ? ticks.filter(id => id !== focus.id) : [...ticks, focus.id])}
                      className="size-5 shrink-0 accent-indigo-500"
                    />
                    <span className="min-w-0 wrap-anywhere">{focus.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>}
          <NewFocusField onCreate={onCreate} />
        </>
      )}
    </FocusMenu>
  );
}
