"use client";

import React, { useEffect, useId, useRef } from 'react';
import { scrollIntoWindow } from '../hooks/useKeepClickInView';

interface FocusMenuProps {
  buttonId: string;
  /** What screen readers call the button. */
  label: string;
  describedBy?: string;
  button: React.ReactNode;
  buttonClassName: string;
  open: boolean;
  /** `keyboardAt`: the element that has, or is about to get, the keyboard focus. */
  onOpenChange: (open: boolean, keyboardAt: Element | null) => void;
  /** `close` closes the panel and returns the keyboard to the button. */
  children: (close: () => void) => React.ReactNode;
}

/** 44px rows, shared by both focus menus. */
export const FOCUS_ROW_CLASS =
  'flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-base xs:text-lg text-gray-100 hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400';

/** A button and a plain panel, like OpenInChatMenu. Used by the focus switch and by the icon on each question. */
export default function FocusMenu({ buttonId, label, describedBy, button, buttonClassName, open, onOpenChange, children }: FocusMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const pressingRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (!open) return;
    // `click`, not `mousedown`: closing can hide a card and move the page, and the click must land first.
    // The path, not the target: the clicked element may be gone from the panel by now.
    const closeOutside = (event: MouseEvent) => {
      if (!event.composedPath().includes(rootRef.current as EventTarget)) onOpenChangeRef.current(false, document.activeElement);
    };
    // Mouse events too: on a touch screen the keyboard focus moves after `pointerup`, at the later `mousedown`.
    const press = () => (pressingRef.current = true);
    const release = () => (pressingRef.current = false);
    // Opening can move the page, so the second click of a double-click on the button lands elsewhere: it is
    // ignored. Quick clicks that started elsewhere count, and the keyboard always does (`detail` 0).
    let startedOnButton = true;
    const ignoreDoubleClick = (event: MouseEvent) => {
      const onButton = event.composedPath().includes(buttonRef.current as EventTarget);
      if (event.detail <= 1) startedOnButton = onButton;
      else if (startedOnButton && !onButton) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', closeOutside);
    for (const type of ['mousedown', 'click'] as const) window.addEventListener(type, ignoreDoubleClick, true);
    for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, press, true);
    for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(type, release, true);
    return () => {
      pressingRef.current = false;
      document.removeEventListener('click', closeOutside);
      for (const type of ['mousedown', 'click'] as const) window.removeEventListener(type, ignoreDoubleClick, true);
      for (const type of ['pointerdown', 'mousedown']) window.removeEventListener(type, press, true);
      for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.removeEventListener(type, release, true);
    };
  }, [open]);

  // The list opens below the button, often past the bottom of the window.
  useEffect(() => {
    if (open && buttonRef.current) scrollIntoWindow(buttonRef.current);
  }, [open]);

  const close = () => {
    buttonRef.current?.focus({ preventScroll: true });
    onOpenChange(false, buttonRef.current);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') close();
    // The panel can be inside the page's <form>: Enter in a field or on a checkbox would submit it.
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  };

  /** Tab out of the panel closes it. While the mouse is pressed, the click decides (see above). */
  const handleBlur = (event: React.FocusEvent) => {
    const next = event.relatedTarget;
    if (open && !pressingRef.current && next && !rootRef.current?.contains(next)) onOpenChange(false, next);
  };

  return (
    <div ref={rootRef} className="relative w-fit" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-label={label}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open, buttonRef.current)}
        className={buttonClassName}
      >
        {button}
      </button>
      {open && (
        <div
          id={panelId}
          // The scrollbar always shows (macOS hides it otherwise), so a long list is seen to continue.
          className="[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-400 absolute left-0 top-full z-20 mt-1 max-h-96 w-max min-w-56 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-md border border-gray-600 bg-gray-800 py-1 text-left shadow-lg"
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
