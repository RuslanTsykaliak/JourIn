// app/utils/generatePromptText.ts

import { JournalEntries, CustomTitles, defaultTitles } from "../types";
import { defaultPromptTemplate } from '../lib/promptTemplate';
import { PromptTooLongError } from '@/modules/posts/domain/postPrompt';

/**
 * Fills the template in a single pass, so a placeholder inside the user's own text stays plain text.
 * Throws PromptTooLongError as soon as the result would pass `maxChars`; it never returns a cut prompt.
 */
function fillTemplate(template: string, values: Map<string, string>, maxChars: number): string {
  const parts: string[] = [];
  let length = 0;
  const add = (text: string) => {
    if (length + text.length > maxChars) throw new PromptTooLongError(length);
    length += text.length;
    parts.push(text);
  };

  let end = 0;
  for (const match of template.matchAll(/{{([^{}]*)}}/g)) {
    add(template.slice(end, match.index));
    add(values.get(match[1]) ?? match[0]); // an unknown placeholder stays as written
    end = match.index + match[0].length;
  }
  add(template.slice(end));
  return parts.join('');
}

export const generatePromptText = (
  entries: JournalEntries,
  customTitles?: CustomTitles,
  promptTemplate: string = defaultPromptTemplate,
  maxChars = Infinity
): string => {

  const titles = { ...defaultTitles, ...customTitles };

  const filledEntries = Object.keys(entries)
    .filter((key) => {
      // `focus` is the Entry focus, not an Answer.
      if (key === 'userGoal' || key.endsWith('_title') || key === 'customTitles' || key === 'promptTemplate' || key === 'timestamp' || key === 'focus') {
        return false;
      }
      const value = entries[key];
      if (typeof value === 'string') {
        return value.trim() !== '';
      }
      return !!value;
    })
    .map((key) => {
      const title = entries[`${key}_title`] || titles[key] || key;
      const value = entries[key];
      return `${title}: ${value}`;
    })
    .join('\n\n');

  if (!filledEntries) {
    throw new Error("Please fill out at least one journal entry to generate a prompt.");
  }

  let goalSection = '';
  if (entries.userGoal) {
    goalSection = `

User's Goal for this post: ${entries.userGoal}. Please tailor the tone and content of the LinkedIn post to align with this goal, making it relevant and appealing to an audience that can help achieve it.`;
  }

  const values = new Map<string, string>();
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value === 'string' && key !== 'focus') values.set(key, value);
  }
  values.set('journalEntries', filledEntries).set('goalSection', goalSection);

  return fillTemplate(promptTemplate, values, maxChars);
};
