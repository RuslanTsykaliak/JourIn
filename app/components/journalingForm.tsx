

import React, { useState, useEffect, useRef, ChangeEvent } from "react";
import { JournalEntries, CustomTitles } from "../types";
import EditableTitle from './editableTitle';
import { NEW_QUESTION_TITLE, hasAnswer } from '@/modules/reflection/domain/entry';
import { useReward } from "../hooks/useReward";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface JournalingFormProps {
  journalEntries: JournalEntries;
  onJournalEntriesChange: (entries: JournalEntries) => void;
  customTitles: CustomTitles;
  onCustomTitleChange: (key: string, value: string) => void;
  additionalFields: string[];
  setAdditionalFields: React.Dispatch<React.SetStateAction<string[]>>;
  /** Called after a question was removed, so the caller can save the change right away. */
  onFieldRemoved?: (fieldName: string) => void;
}

/** Id of the "Add question" button; focus goes there when no other question is left. */
export const ADD_QUESTION_ID = 'add-question';

interface SortableItem {
  id: string;
  title: string;
  placeholder: string;
}

function SortableTextareaItem({
  item,
  journalEntries,
  onJournalEntriesChange,
  onCustomTitleChange,
  handleRemoveField,
  handleAddField,
  isRemovable
}: {
  item: SortableItem;
  journalEntries: JournalEntries;
  onJournalEntriesChange: (entries: JournalEntries) => void;
  onCustomTitleChange: (key: string, value: string) => void;
  handleRemoveField: (fieldName: string) => void;
  handleAddField: () => void;
  isRemovable: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const hasContent = journalEntries[item.id] && typeof journalEntries[item.id] === 'string' && (journalEntries[item.id] as string).length > 0;

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const { name, value } = e.target;
    onJournalEntriesChange({
      ...journalEntries,
      [name]: value,
    });
  };

  const dragListeners = isFocused ? {} : listeners;
  const removeLabel = item.title.trim() ? `Remove question "${item.title}"` : 'Remove question';

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className="mb-4"
      data-testid={`sortable-item-${item.id}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="relative">
        <label {...dragListeners} htmlFor={item.id} className={`block min-h-11 text-sm font-medium text-gray-300 text-center ${isRemovable ? 'px-12' : ''} ${!isFocused ? 'cursor-grab' : ''}`}>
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
        {isHovered && !hasContent && !isRemovable && (
          <button
            type="button"
            onClick={handleAddField}
            className="absolute top-0 right-0 mt-1 mr-1 w-6 h-6 bg-gray-600 rounded-full text-white hover:bg-gray-500 flex items-center justify-center"
          >
            +
          </button>
        )}
        {/* Outside the <label> that carries the drag listeners, so Enter/Space here never start a drag. */}
        {isRemovable && (
          <button
            type="button"
            aria-label={removeLabel}
            title={removeLabel}
            onClick={() => handleRemoveField(item.id)}
            className="absolute top-0 right-0 size-11 inline-flex items-center justify-center rounded-full border border-gray-400 text-gray-300 text-2xl leading-none hover:bg-red-600 hover:border-red-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800"
          >
            -
          </button>
        )}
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
}: JournalingFormProps) {
  const { showReward } = useReward();
  // Answer field (or button) to focus once the list has re-rendered, e.g. after a remove.
  const focusAfterRenderRef = useRef<string | null>(null);
  const [items, setItems] = useState<SortableItem[]>([]);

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

    const savedOrderJSON = localStorage.getItem('jourin_dnd_order');
    if (savedOrderJSON) {
      const savedOrder = JSON.parse(savedOrderJSON);
      const orderedItems = savedOrder
        .map((id: string) => allItems.find(item => item.id === id))
        .filter((item: SortableItem | undefined): item is SortableItem => !!item);

      const newItems = allItems.filter(item => !savedOrder.includes(item.id));
      setItems([...orderedItems, ...newItems]);
    } else {
      setItems(allItems);
    }

  }, [additionalFields, customTitles, journalEntries]);


  const handleAddField = () => {
    const newFieldName = `customField_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    setAdditionalFields([...additionalFields, newFieldName]);
    // Store the default title, so a never-renamed question has a real title everywhere (and syncs).
    onCustomTitleChange(`${newFieldName}_title`, NEW_QUESTION_TITLE);
    onJournalEntriesChange({ ...journalEntries, [`${newFieldName}_title`]: NEW_QUESTION_TITLE });
    showReward("New field added!");
  };

  const handleRemoveField = (fieldName: string) => {
    // A question with an answer is removed only after the user confirms; nothing changes on cancel.
    if (hasAnswer(journalEntries, fieldName) && !window.confirm('Delete this question and its answer?')) return;
    const index = items.findIndex(item => item.id === fieldName);
    focusAfterRenderRef.current = items[index - 1]?.id ?? items[index + 1]?.id ?? ADD_QUESTION_ID;
    setAdditionalFields(additionalFields.filter(field => field !== fieldName));
    const newEntries = { ...journalEntries };
    delete newEntries[fieldName];
    delete newEntries[`${fieldName}_title`];
    onJournalEntriesChange(newEntries);
    onFieldRemoved?.(fieldName);
    showReward("Field removed!");

    const savedOrderJSON = localStorage.getItem('jourin_dnd_order');
    if (savedOrderJSON) {
      const savedOrder = JSON.parse(savedOrderJSON);
      const newOrder = savedOrder.filter((id: string) => id !== fieldName);
      localStorage.setItem('jourin_dnd_order', JSON.stringify(newOrder));
    }
  };

  useEffect(() => {
    const id = focusAfterRenderRef.current;
    if (!id) return;
    const element = document.getElementById(id);
    if (element) {
      element.focus();
      focusAfterRenderRef.current = null;
    }
  }, [items]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setItems((items) => {
        const oldIndex = items.findIndex((item) => item.id === active.id);
        const newIndex = items.findIndex((item) => item.id === over.id);
        const newItems = arrayMove(items, oldIndex, newIndex);

        const newOrder = newItems.map(item => item.id);
        localStorage.setItem('jourin_dnd_order', JSON.stringify(newOrder));

        return newItems;
      });
    }
  }

  const defaultFieldIds = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={items.map(i => i.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="mt-6 xs:mt-7 sm:mt-8">
          <form className="space-y-4 xs:space-y-5 sm:space-y-6">
            {items.map(item => (
              <SortableTextareaItem
                key={item.id}
                item={item}
                journalEntries={journalEntries}
                onJournalEntriesChange={onJournalEntriesChange}
                onCustomTitleChange={(id, newTitle) => {
                  if (defaultFieldIds.includes(id)) {
                    onCustomTitleChange(id, newTitle);
                  } else {
                    onCustomTitleChange(`${id}_title`, newTitle);
                    onJournalEntriesChange({ ...journalEntries, [`${id}_title`]: newTitle });
                  }
                }}
                handleRemoveField={handleRemoveField}
                handleAddField={handleAddField}
                isRemovable={!defaultFieldIds.includes(item.id)}
              />
            ))}
          </form>
          {/* End */}
        </div>
      </SortableContext>
    </DndContext>
  );
}