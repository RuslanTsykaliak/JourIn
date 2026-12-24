"use client";

import React from 'react';
import { ALL_QUESTIONS, ALL_VIEW, NO_FOCUS, NO_FOCUS_VIEW, viewName, type Focus, type FocusView } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import FocusMenu, { FOCUS_ROW_CLASS } from './focusMenu';
import NewFocusField from './newFocusField';

/** Also the place the keyboard goes when no question is left to go to. */
export const FOCUS_SWITCH_ID = 'focus-switch';

interface FocusSwitchProps {
  focuses: Focus[];
  /** What the page shows now. */
  view: FocusView;
  /** Lists the No focus view. */
  noFocusAvailable: boolean;
  onSwitch: (view: FocusView) => void;
  onCreate: (name: string) => CreateFocusResult;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  describedBy?: string;
}

/** Not the name: a focus can have the name of a view. */
const viewKey = (view: FocusView) => (view.kind === 'focus' ? view.focusId : `#${view.kind}`);

/** "◐ Career Capital ▾" above the first question: shows the open view and switches between All, the focuses and No focus. */
export default function FocusSwitch({ focuses, view, noFocusAvailable, onSwitch, onCreate, menuOpen, onMenuOpenChange, describedBy }: FocusSwitchProps) {
  const name = viewName(view, focuses);
  const rows: { view: FocusView; name: string }[] = [
    { view: ALL_VIEW, name: ALL_QUESTIONS },
    ...focuses.map(focus => ({ view: { kind: 'focus' as const, focusId: focus.id }, name: focus.name })),
    ...(noFocusAvailable ? [{ view: NO_FOCUS_VIEW, name: NO_FOCUS }] : []),
  ];
  return (
    <FocusMenu
      buttonId={FOCUS_SWITCH_ID}
      label={`Focus: ${name}`}
      describedBy={describedBy}
      open={menuOpen}
      onOpenChange={onMenuOpenChange}
      buttonClassName="flex min-h-11 items-center gap-2 rounded-md px-3 text-left text-lg xs:text-xl text-gray-300 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      button={
        <>
          <span aria-hidden="true">{view.kind === 'no-focus' ? '○' : '◐'}</span>
          <span className="min-w-0 wrap-anywhere">{name}</span>
          <span aria-hidden="true">▾</span>
        </>
      }
    >
      {close => (
        <>
          <ul>
            {rows.map(row => {
              const isOpen = viewKey(row.view) === viewKey(view);
              return (
                <li key={viewKey(row.view)}>
                  <button
                    type="button"
                    aria-current={isOpen ? 'true' : undefined}
                    onClick={() => {
                      onSwitch(row.view);
                      close();
                    }}
                    className={`${FOCUS_ROW_CLASS} ${isOpen ? 'bg-gray-700/60 font-medium' : ''}`}
                  >
                    <span className="min-w-0 wrap-anywhere">{row.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <NewFocusField
            onCreate={text => {
              const result = onCreate(text);
              if (result.ok) {
                onSwitch({ kind: 'focus', focusId: result.focus.id });
                close();
              }
              return result;
            }}
          />
        </>
      )}
    </FocusMenu>
  );
}
