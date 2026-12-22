"use client";

import React from 'react';
import { ALL_QUESTIONS, type Focus } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import FocusMenu, { FOCUS_ROW_CLASS } from './focusMenu';
import NewFocusField from './newFocusField';

/** Also the place the keyboard goes when no question is left to go to. */
export const FOCUS_SWITCH_ID = 'focus-switch';

interface FocusSwitchProps {
  focuses: Focus[];
  /** null is All. */
  openFocus: Focus | null;
  onSwitch: (focusId: string | null) => void;
  onCreate: (name: string) => CreateFocusResult;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  describedBy?: string;
}

/** "◐ Career Capital ▾" above the first question: shows the open focus and switches between them. */
export default function FocusSwitch({ focuses, openFocus, onSwitch, onCreate, menuOpen, onMenuOpenChange, describedBy }: FocusSwitchProps) {
  const name = openFocus?.name ?? ALL_QUESTIONS;
  const rows: { id: string | null; name: string }[] = [{ id: null, name: ALL_QUESTIONS }, ...focuses];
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
          <span aria-hidden="true">◐</span>
          <span className="min-w-0 wrap-anywhere">{name}</span>
          <span aria-hidden="true">▾</span>
        </>
      }
    >
      {close => (
        <>
          <ul>
            {rows.map(row => {
              const isOpen = row.id === (openFocus?.id ?? null);
              return (
                <li key={row.id ?? ALL_QUESTIONS}>
                  <button
                    type="button"
                    aria-current={isOpen ? 'true' : undefined}
                    onClick={() => {
                      onSwitch(row.id);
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
                onSwitch(result.focus.id);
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
