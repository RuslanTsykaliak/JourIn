"use client";

import React, { useEffect, useRef, useState } from 'react';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import { FOCUS_ROW_CLASS } from './focusMenu';
import FocusNameField from './focusNameField';

/** "+ New focus": a button that turns into a name field, and back once the focus is created. */
export default function NewFocusField({ onCreate }: { onCreate: (name: string) => CreateFocusResult }) {
  const [isNaming, setIsNaming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const createdRef = useRef(false);

  useEffect(() => {
    if (!isNaming && createdRef.current) buttonRef.current?.focus();
    createdRef.current = false;
  }, [isNaming]);

  if (!isNaming) {
    return (
      <button ref={buttonRef} type="button" onClick={() => setIsNaming(true)} className={FOCUS_ROW_CLASS}>
        + New focus
      </button>
    );
  }

  return (
    <FocusNameField
      submitLabel="Create"
      onSubmit={name => {
        const result = onCreate(name);
        if (result.ok) {
          createdRef.current = true;
          setIsNaming(false);
        }
        return result;
      }}
    />
  );
}
