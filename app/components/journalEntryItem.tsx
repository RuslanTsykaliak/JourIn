import React, { useState } from 'react';
import { JournalEntryWithTimestamp } from '../types';
import { generatePromptText } from '../utils/generatePromptText';
import { answeredQuestions, formatEntryText } from '@/modules/reflection/domain/entryText';

interface JournalEntryItemProps {
  entry: JournalEntryWithTimestamp;
}

const JournalEntryItem: React.FC<JournalEntryItemProps> = ({ entry }) => {
  const [copyPastEntryPromptSuccess, setCopyPastEntryPromptSuccess] = useState<number | null>(null);
  const [copyPastEntryTextSuccess, setCopyPastEntryTextSuccess] = useState<number | null>(null);

  // The answered questions, each under the title it was saved with (shared with Copy All History).
  const getAllDisplayFields = () =>
    answeredQuestions(entry).map(({ key, title, answer }) => ({ key, title, value: answer }));

  const copyPastEntryPromptToClipboard = async () => {
    const promptToCopy = generatePromptText(entry, entry.customTitles || {}, entry.promptTemplate); // Pass empty object if undefined
    try {
      await navigator.clipboard.writeText(promptToCopy);
      setCopyPastEntryPromptSuccess(entry.timestamp);
      setTimeout(() => setCopyPastEntryPromptSuccess(null), 2000);
    } catch (err) {
      console.error('Failed to copy past entry prompt: ', err);
    }
  };

  const copyPastEntryTextToClipboard = async () => {
    const textToCopy = formatEntryText(entry);

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopyPastEntryTextSuccess(entry.timestamp);
      setTimeout(() => setCopyPastEntryTextSuccess(null), 2000);
    } catch (err) {
      console.error('Failed to copy past entry text: ', err);
    }
  };

  const displayFields = getAllDisplayFields();

  return (
    <div key={entry.timestamp} className="p-4 bg-gray-700 rounded-md shadow-md">
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-base xs:text-lg sm:text-xl md:text-2xl font-semibold text-gray-100">
          Journal Entry {new Date(entry.timestamp).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </h3>
        <div className="flex space-x-2">
          <button
            onClick={copyPastEntryPromptToClipboard}
            className="inline-flex items-center px-3 xs:px-4 py-2 xs:py-3 border border-transparent text-base xs:text-lg sm:text-xl md:text-2xl font-medium rounded-md shadow-sm text-white bg-purple-600 hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500"
          >
            {copyPastEntryPromptSuccess === entry.timestamp ? 'Copied!' : 'Copy Prompt'}
          </button>
          <button
            onClick={copyPastEntryTextToClipboard}
            className="inline-flex items-center px-3 xs:px-4 py-2 xs:py-3 border border-transparent text-base xs:text-lg sm:text-xl md:text-2xl font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
          >
            {copyPastEntryTextSuccess === entry.timestamp ? 'Copied!' : 'Copy Text'}
          </button>
        </div>
      </div>
      {displayFields.map(field => (
        <div key={field.key} className="mb-4">
          <h4 className="text-base xs:text-lg sm:text-xl md:text-2xl font-medium text-gray-200 mb-1">
            {field.title}:
          </h4>
          <div className="text-base xs:text-lg sm:text-xl md:text-2xl text-gray-300 whitespace-pre-wrap break-words">
            {field.value}
          </div>
        </div>
      ))}
    </div>
  );
};

export default JournalEntryItem;
