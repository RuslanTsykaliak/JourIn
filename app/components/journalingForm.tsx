

import React, { useState, useEffect, useRef, ChangeEvent } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { JournalEntries, CustomTitles } from "../types";
import EditableTitle from './editableTitle';
import { FOCUS_SWITCH_ID } from './focusSwitch';
import QuestionFocusButton, { focusButtonId } from './questionFocusButton';
import type { Focus } from '@/modules/reflection/domain/focus';
import type { CreateFocusResult } from '@/modules/reflection/ui/useQuestions';
import {
  DEFAULT_QUESTION_TITLES,
  NEW_QUESTION_TITLE,
  hasAnswer,
  insertQuestionAfter,
  isDefaultQuestion,
  isDefaultTitle,
  mergeQuestionOrder,
  reorderShown,
} from '@/modules/reflection/domain/entry';
import { loadQuestionOrder, saveQuestionOrder } from '@/modules/reflection/adapters/localQuestionOrder';
import { useKeepClickInView } from "../hooks/useKeepClickInView";
import { useReward } from "../hooks/useReward";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

/** The focus icon on each card, and its menu. */
export interface QuestionFocusMenus {
  focuses: Focus[];
  /** Question id → the ids of its focuses. */
  ticks: Record<string, string[]>;
  /** The question whose menu is open. */
  openId: string | null;
  /** That question no longer belongs in the open focus: its card hides when the menu closes. */
  hidesOnClose: boolean;
  onOpenChange: (questionId: string, open: boolean) => void;
  onTicksChange: (questionId: string, focusIds: string[]) => void;
  onCreate: (questionId: string, name: string) => CreateFocusResult;
}

/** The "Add question" button of an empty focus. */
const ADD_FIRST_QUESTION_ID = 'add-first-question';
/** The message of an empty focus, which also describes the focus switch to screen readers. */
export const EMPTY_FOCUS_MESSAGE_ID = 'empty-focus-message';
const cardId = (questionId: string) => `card-of-${questionId}`;

interface JournalingFormProps {
  journalEntries: JournalEntries;
  onJournalEntriesChange: (entries: JournalEntries) => void;
  customTitles: CustomTitles;
  onCustomTitleChange: (key: string, value: string) => void;
  additionalFields: string[];
  setAdditionalFields: React.Dispatch<React.SetStateAction<string[]>>;
  /** Called after a question was removed, so the caller can save the change right away. */
  onFieldRemoved?: (fieldName: string) => void;
  /** The questions the open focus shows. The others are only hidden: they keep their text and place. Default: all. */
  shownIds?: string[];
  /** The view closes when its last question goes, so it never shows the message of an empty focus. */
  closesWhenEmpty?: boolean;
  /** Opens All, from the message of an empty focus. */
  onShowAll?: () => void;
  /** A drag ended. Its click never reaches the page, so an open menu has to be closed here. */
  onDragFinished?: () => void;
  /** Without it the cards have no focus icon. */
  focusMenus?: QuestionFocusMenus;
}

interface SortableItem {
  id: string;
  title: string;
  placeholder: string;
}

const CARD_BUTTON_CLASS =
  'group/action relative size-11 shrink-0 inline-flex items-center justify-center rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800';

/**
 * Short hint above a card button, shown on hover or keyboard focus. Screen readers get the button's
 * aria-label instead. Right-aligned to the button, so it never runs past the screen edge.
 */
function ButtonHint({ children }: { children: string }) {
  return (
    <span
      aria-hidden="true"
      className="invisible group-hover/action:visible group-focus-visible/action:visible pointer-events-none absolute bottom-full right-0 z-10 mb-1 whitespace-nowrap rounded-md border border-gray-600 bg-gray-900 px-2 py-1 text-xs font-medium leading-none text-gray-100"
    >
      {children}
    </span>
  );
}

function SortableTextareaItem({
  item,
  journalEntries,
  onJournalEntriesChange,
  onCustomTitleChange,
  handleAddField,
  handleResetTitle,
  handleRemoveField,
  focusMenus,
  handleFocusMenuChange,
}: {
  item: SortableItem;
  journalEntries: JournalEntries;
  onJournalEntriesChange: (entries: JournalEntries) => void;
  onCustomTitleChange: (key: string, value: string) => void;
  handleAddField: (afterId: string) => void;
  handleResetTitle: (id: string) => void;
  handleRemoveField: (fieldName: string) => void;
  focusMenus?: QuestionFocusMenus;
  handleFocusMenuChange: (id: string, open: boolean, keyboardAt: Element | null) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    // Not dnd-kit's default "button": screen readers hide the controls inside a button.
    attributes: { role: 'group' },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const [isFocused, setIsFocused] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const { name, value } = e.target;
    onJournalEntriesChange({
      ...journalEntries,
      [name]: value,
    });
  };

  const dragListeners = isFocused ? {} : listeners;
  const isDefault = isDefaultQuestion(item.id);
  const canReset = isDefault && !isDefaultTitle(item.id, item.title);
  const withTitle = (action: string) => (item.title.trim() ? `${action} "${item.title}"` : action);

  return (
    <div
      ref={setNodeRef}
      id={cardId(item.id)}
      style={style}
      {...attributes}
      className="mb-4"
      data-testid={`sortable-item-${item.id}`}
    >
      <div className="relative">
        {/* Before and outside the <label>, which starts a drag on Enter or Space. */}
        {focusMenus && (
          <div className="absolute top-0 left-0">
            <QuestionFocusButton
              questionId={item.id}
              title={item.title}
              focuses={focusMenus.focuses}
              ticks={focusMenus.ticks[item.id] ?? []}
              onTicksChange={focusIds => focusMenus.onTicksChange(item.id, focusIds)}
              onCreate={name => focusMenus.onCreate(item.id, name)}
              menuOpen={focusMenus.openId === item.id}
              onMenuOpenChange={(open, keyboardAt) => handleFocusMenuChange(item.id, open, keyboardAt)}
            />
          </div>
        )}
        <label {...dragListeners} htmlFor={item.id} className={`block min-h-11 text-sm font-medium text-gray-300 text-center ${focusMenus ? 'pl-12' : 'pl-2'} pr-24 sm:px-24 break-words ${!isFocused ? 'cursor-grab' : ''}`}>
          <EditableTitle
            initialValue={item.title}
            onSave={(newValue) => onCustomTitleChange(item.id, newValue)}
            fieldKey={item.id}
            onFocus={isDragging ? undefined : () => setIsFocused(true)}
            onBlur={isDragging ? undefined : () => setIsFocused(false)}
          />
        </label>
        <div className="mt-1">
          <textarea
            id={item.id}
            name={item.id}
            rows={4}
            className={`shadow-sm focus:ring-indigo-500 focus:border-indigo-500 mt-1 block w-full text-lg xs:text-xl sm:text-2xl md:text-3xl lg:text-4xl border border-gray-600 rounded-md p-4 xs:p-5 sm:p-6 bg-gray-700 text-gray-100 ${!isFocused ? 'cursor-grab' : ''}`}
            placeholder={item.placeholder}
            value={(journalEntries[item.id] as string) || ''}
            onChange={handleChange}
            onFocus={isDragging ? undefined : () => setIsFocused(true)}
            onBlur={isDragging ? undefined : () => setIsFocused(false)}
          />
        </div>
        {/* Outside the <label> that carries the drag listeners, so Enter/Space here never start a drag. */}
        <div className="absolute top-0 right-0 flex gap-1">
          {isDefault ? (
            // aria-disabled, not disabled: the button keeps keyboard focus after a reset. Only the icon and
            // border are dimmed, so the hint stays readable.
            <button
              type="button"
              aria-label={withTitle('Reset question')}
              aria-disabled={!canReset}
              onClick={() => handleResetTitle(item.id)}
              className={`${CARD_BUTTON_CLASS} border-gray-400 text-gray-300 focus-visible:ring-indigo-400 aria-disabled:border-gray-400/50 aria-disabled:text-gray-300/50 aria-disabled:cursor-not-allowed ${canReset ? 'hover:bg-indigo-600 hover:border-indigo-600 hover:text-white' : ''}`}
            >
              <RotateCcw aria-hidden="true" className="size-5" />
              <ButtonHint>Reset question</ButtonHint>
            </button>
          ) : (
            <button
              type="button"
              aria-label={withTitle('Remove question')}
              onClick={() => handleRemoveField(item.id)}
              className={`${CARD_BUTTON_CLASS} border-gray-400 text-gray-300 text-2xl leading-none hover:bg-red-600 hover:border-red-600 hover:text-white focus-visible:ring-red-400`}
            >
              -
              <ButtonHint>Remove question</ButtonHint>
            </button>
          )}
          <button
            type="button"
            aria-label={withTitle('Add question below')}
            onClick={() => handleAddField(item.id)}
            className={`${CARD_BUTTON_CLASS} border-gray-400 text-gray-300 hover:bg-indigo-600 hover:border-indigo-600 hover:text-white focus-visible:ring-indigo-400`}
          >
            <Plus aria-hidden="true" className="size-5" />
            <ButtonHint>Add question</ButtonHint>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function JournalingForm({
  journalEntries,
  onJournalEntriesChange,
  customTitles,
  onCustomTitleChange,
  additionalFields,
  setAdditionalFields,
  onFieldRemoved,
  shownIds,
  closesWhenEmpty = false,
  onShowAll,
  onDragFinished,
  focusMenus,
}: JournalingFormProps) {
  const { showReward } = useReward();
  // Id of the element to focus once the list has re-rendered: an answer field, a focus icon,
  // the focus switch or the "Add question" button of an empty focus.
  const focusAfterRenderRef = useRef<string | null>(null);
  // The same, for a menu that closes: used only if the keyboard was left on its icon, or its place is gone.
  const focusAfterMenuRef = useRef<{ id: string; iconId: string; keyboardAt: Element | null } | null>(null);
  // Every question card, also the hidden ones, so no question ever drops out of the saved order.
  const [items, setItems] = useState<SortableItem[]>([]);
  const shownItems = shownIds ? items.filter(item => shownIds.includes(item.id)) : items;

  useEffect(() => {
    const defaultItems: SortableItem[] = [
      { id: 'whatWentWell', title: customTitles.whatWentWell, placeholder: 'Reflect on your achievements and positive experiences...' },
      { id: 'whatILearned', title: customTitles.whatILearned, placeholder: 'Jot down new insights, skills, or knowledge gained...' },
      { id: 'whatWouldDoDifferently', title: customTitles.whatWouldDoDifferently, placeholder: 'Consider areas for improvement and alternative approaches...' },
      { id: 'nextStep', title: customTitles.nextStep, placeholder: 'Outline the specific actions you’ll take tomorrow or in the near future based on today’s experiences...' },
    ];

    const additionalItems: SortableItem[] = additionalFields.map(fieldName => ({
      id: fieldName,
      // `??` so a title cleared to '' shows the placeholder, matching what validation sees.
      title: (journalEntries[`${fieldName}_title`] as string | undefined) ?? '',
      placeholder: 'Description'
    }));

    const allItems = [...defaultItems, ...additionalItems];

    const order = mergeQuestionOrder(loadQuestionOrder(), allItems.map(item => item.id));
    setItems(order.flatMap(id => allItems.find(item => item.id === id) ?? []));
  }, [additionalFields, customTitles, journalEntries]);


  const handleAddField = (afterId: string) => {
    const newFieldName = `customField_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    // Saved before the state changes: the list is rebuilt from the saved order on the next render.
    const order = mergeQuestionOrder(loadQuestionOrder(), items.map(item => item.id));
    saveQuestionOrder(insertQuestionAfter(order, afterId, newFieldName));
    setAdditionalFields([...additionalFields, newFieldName]);
    // Store the default title, so a never-renamed question has a real title everywhere (and syncs).
    onCustomTitleChange(`${newFieldName}_title`, NEW_QUESTION_TITLE);
    onJournalEntriesChange({ ...journalEntries, [`${newFieldName}_title`]: NEW_QUESTION_TITLE });
    focusAfterRenderRef.current = newFieldName;
    showReward("Question added!");
  };

  /**
   * When closing the menu hides the card the keyboard is in, the keyboard moves to the next card's icon, or to
   * the switch. A click elsewhere wins: on "+" the new question gets it, and in a card that stays it stays.
   */
  const handleFocusMenuChange = (id: string, open: boolean, keyboardAt: Element | null) => {
    if (!open && focusMenus?.openId === id && focusMenus.hidesOnClose && document.getElementById(cardId(id))?.contains(keyboardAt)) {
      const index = shownItems.findIndex(item => item.id === id);
      const next = shownItems[index + 1] ?? shownItems[index - 1];
      focusAfterMenuRef.current = { id: next ? focusButtonId(next.id) : FOCUS_SWITCH_ID, iconId: focusButtonId(id), keyboardAt };
    }
    focusMenus?.onOpenChange(id, open);
  };

  /** The button goes away with the message, so the keyboard moves to the switch, which then says "All". */
  const handleShowAll = () => {
    focusAfterRenderRef.current = FOCUS_SWITCH_ID;
    onShowAll?.();
  };

  const handleResetTitle = (id: string) => {
    if (isDefaultTitle(id, customTitles[id])) return;
    onCustomTitleChange(id, DEFAULT_QUESTION_TITLES[id]);
  };

  const handleRemoveField = (fieldName: string) => {
    // A question with an answer is removed only after the user confirms; nothing changes on cancel.
    if (hasAnswer(journalEntries, fieldName) && !window.confirm('Delete this question and its answer?')) return;
    const index = shownItems.findIndex(item => item.id === fieldName);
    focusAfterRenderRef.current =
      shownItems[index - 1]?.id ?? shownItems[index + 1]?.id ?? (closesWhenEmpty ? FOCUS_SWITCH_ID : ADD_FIRST_QUESTION_ID);
    setAdditionalFields(additionalFields.filter(field => field !== fieldName));
    const newEntries = { ...journalEntries };
    delete newEntries[fieldName];
    delete newEntries[`${fieldName}_title`];
    onJournalEntriesChange(newEntries);
    onFieldRemoved?.(fieldName);
    showReward("Question removed!");

    const order = loadQuestionOrder();
    if (order.includes(fieldName)) saveQuestionOrder(order.filter(id => id !== fieldName));
  };

  useEffect(() => {
    const afterMenu = focusAfterMenuRef.current;
    focusAfterMenuRef.current = null;
    const leftBehind = afterMenu && (afterMenu.keyboardAt?.id === afterMenu.iconId || !afterMenu.keyboardAt?.isConnected);
    const id = focusAfterRenderRef.current ?? (leftBehind ? afterMenu.id : null);
    if (!id) return;
    const element = document.getElementById(id);
    if (element) {
      element.focus();
      focusAfterRenderRef.current = null;
    }
  }, [items, shownIds]);

  // It closes itself when every question has a focus. The user can choose another view only while one has none.
  const everyQuestionHasFocus = focusMenus !== undefined && Object.values(focusMenus.ticks).every(ids => ids.length > 0);
  useKeepClickInView(closesWhenEmpty, everyQuestionHasFocus);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  function closeMenusAfterDrag() {
    if (focusMenus?.openId) handleFocusMenuChange(focusMenus.openId, false, document.activeElement);
    onDragFinished?.();
  }

  function handleDragEnd(event: DragEndEvent) {
    closeMenusAfterDrag();
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const saved = mergeQuestionOrder(loadQuestionOrder(), items.map(item => item.id));
      const order = reorderShown(saved, shownItems.map(item => item.id), String(active.id), String(over.id));
      saveQuestionOrder(order);
      setItems(order.flatMap(id => items.find(item => item.id === id) ?? []));
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      onDragCancel={closeMenusAfterDrag}
    >
      <SortableContext
        items={shownItems.map(i => i.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="mt-6 xs:mt-7 sm:mt-8">
          <form className="space-y-4 xs:space-y-5 sm:space-y-6">
            {shownItems.map(item => (
              <SortableTextareaItem
                key={item.id}
                item={item}
                journalEntries={journalEntries}
                onJournalEntriesChange={onJournalEntriesChange}
                onCustomTitleChange={(id, newTitle) => {
                  if (isDefaultQuestion(id)) {
                    onCustomTitleChange(id, newTitle);
                  } else {
                    onCustomTitleChange(`${id}_title`, newTitle);
                    onJournalEntriesChange({ ...journalEntries, [`${id}_title`]: newTitle });
                  }
                }}
                handleAddField={handleAddField}
                handleResetTitle={handleResetTitle}
                handleRemoveField={handleRemoveField}
                focusMenus={focusMenus}
                handleFocusMenuChange={handleFocusMenuChange}
              />
            ))}
          </form>
          {/* Only once the questions are there, so the message never flashes while they load. */}
          {items.length > 0 && shownItems.length === 0 && (
            <div className="flex flex-col items-center gap-4 py-8">
              <p id={EMPTY_FOCUS_MESSAGE_ID} className="text-lg xs:text-xl text-center text-gray-300">
                No questions in this focus yet. To add one you already have, go to All and tap ○ next to it.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  id={ADD_FIRST_QUESTION_ID}
                  type="button"
                  onClick={() => handleAddField(items[items.length - 1].id)}
                  className="min-h-11 rounded-md bg-indigo-600 px-5 text-lg font-medium text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800 focus-visible:ring-indigo-400"
                >
                  Add question
                </button>
                <button
                  type="button"
                  onClick={handleShowAll}
                  className="min-h-11 rounded-md border border-gray-400 px-5 text-lg font-medium text-gray-100 hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800 focus-visible:ring-indigo-400"
                >
                  Show all questions
                </button>
              </div>
            </div>
          )}
          {/* End */}
        </div>
      </SortableContext>
    </DndContext>
  );
}