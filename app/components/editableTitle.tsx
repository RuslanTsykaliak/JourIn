import React, { useState, useEffect, useRef, useId } from 'react';

interface EditableTitleProps {
  initialValue: string;
  onSave: (newValue: string) => void;
  fieldKey: string; // To identify which title this is (e.g., 'whatWentWell')
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string; // New prop for placeholder
}

export default function EditableTitle({
  initialValue,
  onSave,
  onFocus,
  onBlur,
  placeholder,
}: EditableTitleProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [currentValue, setCurrentValue] = useState(initialValue);
  const [isHovered, setIsHovered] = useState(false);
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const hintId = useId();
  const showHint = isHovered || isTitleFocused;
  const inputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  // Set when Enter/Escape closes the editor: the input unmounts without a blur event.
  const closedByKeyRef = useRef(false);

  useEffect(() => {
    setCurrentValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select(); // Select all text when editing starts
    } else if (!isEditing && closedByKeyRef.current) {
      closedByKeyRef.current = false;
      // Keyboard users keep their place: focus goes back to the title, not to <body>.
      titleRef.current?.focus();
    }
  }, [isEditing]);

  const startEditing = () => {
    // The title text unmounts now, so its blur may never fire: don't leave the hint stuck on.
    setIsTitleFocused(false);
    setIsEditing(true);
  };

  const handleDoubleClick = () => {
    startEditing();
  };

  const handleTitleFocus = () => {
    setIsTitleFocused(true);
    if (onFocus) onFocus();
  };

  const handleTitleBlur = () => {
    setIsTitleFocused(false);
    if (onBlur) onBlur();
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter') {
      // Keep Enter away from the card's drag handlers (dnd-kit keyboard sensor).
      e.preventDefault();
      e.stopPropagation();
      startEditing();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCurrentValue(e.target.value);
  };

  const handleBlur = () => {
    setIsEditing(false);
    // Always save the current value, even if it's empty
    if (currentValue !== initialValue) {
      onSave(currentValue);
    }
    if (onBlur) onBlur();
  };

  const closeByKey = () => {
    closedByKeyRef.current = true;
    setIsEditing(false);
    // The input leaves without a blur event, so tell the parent editing has ended (re-enables dragging).
    if (onBlur) onBlur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      // Always save the current value, even if it's empty
      if (currentValue !== initialValue) {
        onSave(currentValue);
      }
      closeByKey();
    } else if (e.key === 'Escape') {
      // Cancel editing and revert to original value
      setCurrentValue(initialValue);
      closeByKey();
    }
  };

  return (
    <span
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onDoubleClick={handleDoubleClick}
      className="cursor-pointer block w-full"
    >
      {isEditing ? (
        <input
          ref={inputRef}
          type="text"
          value={currentValue}
          onChange={handleChange}
          onFocus={onFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className="bg-gray-700 text-gray-100 border border-gray-600 rounded-md p-1 text-lg xs:text-xl sm:text-2xl md:text-3xl lg:text-4xl font-medium w-full"
          autoFocus
          aria-label={`Edit ${initialValue}`}
          placeholder={placeholder || "Write your question"}
        />
      ) : (
        <>
          <span
            ref={titleRef}
            tabIndex={0}
            aria-describedby={hintId}
            onFocus={handleTitleFocus}
            onBlur={handleTitleBlur}
            onKeyDown={handleTitleKeyDown}
            className={`
              block w-full p-1 rounded-md text-lg xs:text-xl sm:text-2xl md:text-3xl lg:text-4xl
              ${currentValue.trim() === '' ? 'text-gray-400 italic' : 'text-gray-100'}
              ${isHovered ? 'hover:text-indigo-400 transition-colors duration-200' : ''}
            `}
          >
            {currentValue.trim() === '' ? (placeholder || "Write your question") : currentValue}
          </span>
          {/* In-flow line under the title: stays inside the card and never covers the remove button. */}
          <span
            id={hintId}
            className={`block text-xs italic text-gray-500 whitespace-normal ${showHint ? 'visible' : 'invisible'} pointer-coarse:visible`}
          >
            <span className="pointer-coarse:hidden">(Double-click to edit)</span>
            <span className="hidden pointer-coarse:inline">(Double-tap to edit)</span>
          </span>
        </>
      )}
    </span>
  );
}