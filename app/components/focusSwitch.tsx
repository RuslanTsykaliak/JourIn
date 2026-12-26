"use client";

import React, { useEffect, useRef, useState } from 'react';
import { ALL_QUESTIONS, ALL_VIEW, NO_FOCUS, NO_FOCUS_VIEW, viewName, type Focus, type FocusView } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import { scrollIntoWindow } from '../hooks/useKeepClickInView';
import FocusListEditor from './focusListEditor';
import FocusMenu, { FOCUS_ROW_CLASS } from './focusMenu';
import NewFocusField from './newFocusField';

/** Also the place the keyboard goes when no question is left to go to. */
export const FOCUS_SWITCH_ID = 'focus-switch';

interface FocusListProps {
  focuses: Focus[];
  /** What the page shows now. */
  view: FocusView;
  /** Lists the No focus view. */
  noFocusAvailable: boolean;
  onSwitch: (view: FocusView) => void;
  onCreate: (name: string) => CreateFocusResult;
  onRename: (focusId: string, name: string) => CreateFocusResult;
  /** The ids of the ready-made questions that go with a deleted focus. */
  unusedQuestions: (focusId: string) => string[];
  onDelete: (focusId: string, unusedIds: string[]) => Promise<void>;
}

interface FocusSwitchProps extends FocusListProps {
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  describedBy?: string;
}

/** Not the name: a focus can have the name of a view. */
const viewKey = (view: FocusView) => (view.kind === 'focus' ? view.focusId : `#${view.kind}`);

/** "◐ Career Capital ▾" above the first question: shows the open view and switches between All, the focuses and No focus. */
export default function FocusSwitch({ focuses, view, noFocusAvailable, menuOpen, onMenuOpenChange, describedBy, ...actions }: FocusSwitchProps) {
  const name = viewName(view, focuses);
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
      {close => <SwitchPanel focuses={focuses} view={view} noFocusAvailable={noFocusAvailable} close={close} {...actions} />}
    </FocusMenu>
  );
}

/** The list of the switch, or "Edit focus list". Its state lives in the panel, so closing the menu starts over. */
function SwitchPanel({ focuses, view, noFocusAvailable, onSwitch, onCreate, onRename, unusedQuestions, onDelete, close }: FocusListProps & { close: () => void }) {
  const [isEditing, setIsEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const isDoneRef = useRef(false);
  useEffect(() => {
    if (!isEditing && isDoneRef.current) {
      editButtonRef.current?.focus();
      // The line is at the end of a long list, and moving the keyboard there can push the switch out of the window.
      scrollIntoWindow(document.getElementById(FOCUS_SWITCH_ID)!);
    }
    isDoneRef.current = false;
  }, [isEditing]);

  // A click here can put another button under the mouse. The second click of a double-click is not meant for it.
  const firstClickedRef = useRef<Node | null>(null);
  const ignoreDoubleClick = (event: React.MouseEvent) => {
    if (event.detail <= 1) firstClickedRef.current = event.target as Node;
    else if (!firstClickedRef.current?.isConnected) event.stopPropagation();
  };

  if (isEditing) {
    // The names are plain text: a click on one keeps the keyboard in the menu, so Escape still closes it.
    return (
      <div tabIndex={-1} onClickCapture={ignoreDoubleClick} className="focus:outline-none">
        <FocusListEditor
          focuses={focuses}
          onRename={onRename}
          unusedQuestions={unusedQuestions}
          onDelete={onDelete}
          onLastDeleted={close}
          onDone={() => {
            isDoneRef.current = true;
            setIsEditing(false);
          }}
        />
      </div>
    );
  }
  const rows: { view: FocusView; name: string }[] = [
    { view: ALL_VIEW, name: ALL_QUESTIONS },
    ...focuses.map(focus => ({ view: { kind: 'focus' as const, focusId: focus.id }, name: focus.name })),
    ...(noFocusAvailable ? [{ view: NO_FOCUS_VIEW, name: NO_FOCUS }] : []),
  ];
  return (
    <div onClickCapture={ignoreDoubleClick}>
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
      {focuses.length > 0 && (
        <button ref={editButtonRef} type="button" onClick={() => setIsEditing(true)} className={FOCUS_ROW_CLASS}>
          Edit focus list
        </button>
      )}
    </div>
  );
}
