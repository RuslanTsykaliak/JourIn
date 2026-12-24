"use client";

import React, { useEffect, useId, useRef, useState } from 'react';
import type { FocusNameProblem } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import { FOCUS_ROW_CLASS } from './focusMenu';

function messageFor(problem: FocusNameProblem): string {
  switch (problem.reason) {
    case 'empty':
      return 'Give your focus a name.';
    case 'too-long':
      return 'Use 30 characters or fewer.';
    case 'all':
      return 'All is already used. Choose another name.';
    case 'no-focus':
      return '“No focus” is already used. Choose another name.';
    case 'duplicate':
      return `You already have a focus called ${problem.existing}.`;
    case 'too-many':
      return 'You can have up to 100 focuses.';
  }
}

/** "+ New focus": a button that turns into a name field, and back once the focus is created. */
export default function NewFocusField({ onCreate }: { onCreate: (name: string) => CreateFocusResult }) {
  const [isNaming, setIsNaming] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const messageId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const createdRef = useRef(false);

  useEffect(() => {
    if (isNaming) inputRef.current?.focus();
    else if (createdRef.current) buttonRef.current?.focus();
    createdRef.current = false;
  }, [isNaming]);

  const create = () => {
    const result = onCreate(name);
    if (!result.ok) {
      setMessage(messageFor(result));
      inputRef.current?.focus();
      return;
    }
    createdRef.current = true;
    setName('');
    setMessage(null);
    setIsNaming(false);
  };

  if (!isNaming) {
    return (
      <button ref={buttonRef} type="button" onClick={() => setIsNaming(true)} className={FOCUS_ROW_CLASS}>
        + New focus
      </button>
    );
  }

  return (
    <div className="px-4 py-2">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={name}
          onChange={event => {
            setName(event.target.value);
            setMessage(null);
          }}
          onKeyDown={event => {
            // While an input method is composing, Enter only picks the word.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault(); // never submits the page's form around it
            create();
          }}
          aria-label="Focus name"
          aria-invalid={message !== null}
          aria-describedby={message ? messageId : undefined}
          placeholder="e.g. Career Capital"
          className="min-h-11 w-full min-w-0 rounded-md border border-gray-600 bg-gray-700 px-3 text-base xs:text-lg text-gray-100"
        />
        <button
          type="button"
          onClick={create}
          className="min-h-11 shrink-0 rounded-md bg-indigo-600 px-4 text-base xs:text-lg font-medium text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          Create
        </button>
      </div>
      {message && (
        <p id={messageId} role="alert" className="mt-2 text-sm text-red-300">
          {message}
        </p>
      )}
    </div>
  );
}
