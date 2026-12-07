// Reflection domain: the Download / Upload file format. No React, Next or Prisma.
//
// Format v1 (newest first, entries separated by a blank line):
//   ## Journal Entry Monday, 12/7/2026, 09:30:15 PM        (readable, in the user's time zone)
//   <!-- jourin:entry {"v":1,"at":"<ISO UTC ms>","q":[[key,title],...]} -->
//   (blank)
//   ### <title>            one section per question, in q order
//   <escaped answer>
//   (blank)
//   ---
// Structural lines only count at column 0. Answer lines that could look like structure get one
// extra leading "\" (and one is removed on reading), so answers survive character for character.
import type { JournalEntryWithTimestamp } from '@/app/types';
import { formatExportHeadingTime } from '@/modules/shared/domain/zonedTime';
import { answeredQuestions, METADATA_KEYS } from './entryText';

export const FORMAT_VERSION = 1;
export const ENTRY_MARKER_PREFIX = '<!-- jourin:entry ';
const MARKER_SUFFIX = ' -->';
const HEADING_PREFIX = '## Journal Entry';
const SECTION_PREFIX = '### ';
const ENTRY_END = '---';
export const MAX_KEY_LENGTH = 200;
export const MAX_ANSWER_LENGTH = 20_000;

export type DecodedAnswer = { key: string; title: string; answer: string };
export type DecodedEntry = { at: number; answers: DecodedAnswer[] };
export type DecodedHistory = { entries: DecodedEntry[]; failed: number; headingsFound: number };

const NEEDS_ESCAPE = /^(\\|#|---|<!--)/;

/** Escape every answer line that could be read as structure. */
export function escapeAnswer(answer: string): string {
  return answer
    .split('\n')
    .map(line => (NEEDS_ESCAPE.test(line) ? `\\${line}` : line))
    .join('\n');
}

export function unescapeAnswerLine(line: string): string {
  return line.startsWith('\\') ? line.slice(1) : line;
}

/** JSON that can't end the HTML comment it sits in. */
function markerJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function encodeEntry(entry: JournalEntryWithTimestamp, timeZone: string): string {
  const questions = answeredQuestions(entry);
  const marker = {
    v: FORMAT_VERSION,
    at: new Date(entry.timestamp).toISOString(),
    q: questions.map(q => [q.key, q.title]),
  };
  const sections = questions
    .map(q => `${SECTION_PREFIX}${q.title.replace(/\r?\n/g, ' ')}\n${escapeAnswer(q.answer)}\n\n`)
    .join('');
  return `${HEADING_PREFIX} ${formatExportHeadingTime(entry.timestamp, timeZone)}\n${ENTRY_MARKER_PREFIX}${markerJson(marker)}${MARKER_SUFFIX}\n\n${sections}${ENTRY_END}`;
}

/** The Download file. Entries in the order given (newest first). */
export function encodeHistory(entries: JournalEntryWithTimestamp[], timeZone: string): string {
  return entries.map(entry => encodeEntry(entry, timeZone)).join('\n\n');
}

function isValidKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= MAX_KEY_LENGTH &&
    !key.startsWith('$') &&
    !key.endsWith('_title') &&
    !METADATA_KEYS.has(key)
  );
}

function parseMarker(line: string | undefined): { at: number; q: [string, string][] } | null {
  if (!line?.startsWith(ENTRY_MARKER_PREFIX) || !line.endsWith(MARKER_SUFFIX)) return null;
  let value: unknown;
  try {
    value = JSON.parse(line.slice(ENTRY_MARKER_PREFIX.length, -MARKER_SUFFIX.length));
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { v, at, q } = value as { v?: unknown; at?: unknown; q?: unknown };
  if (v !== FORMAT_VERSION || typeof at !== 'string' || !Array.isArray(q)) return null;
  const atMs = Date.parse(at);
  if (!Number.isFinite(atMs)) return null;
  const pairs: [string, string][] = [];
  const keys = new Set<string>();
  for (const pair of q) {
    if (!Array.isArray(pair) || pair.length !== 2 || !isValidKey(pair[0]) || typeof pair[1] !== 'string') return null;
    if (keys.has(pair[0])) return null;
    keys.add(pair[0]);
    pairs.push([pair[0], pair[1]]);
  }
  return { at: atMs, q: pairs };
}

/** One v1 entry: the lines after its heading. Null when anything doesn't add up. */
function decodeEntry(block: string[]): DecodedEntry | null {
  const marker = parseMarker(block[0]);
  if (!marker) return null;

  const sections: string[][] = [];
  let current: string[] | null = null;
  let ended = false;
  for (const line of block.slice(1)) {
    if (!ended && line.startsWith(SECTION_PREFIX)) {
      current = [];
      sections.push(current);
    } else if (!ended && line === ENTRY_END) {
      current = null;
      ended = true;
    } else if (current) {
      current.push(unescapeAnswerLine(line));
    } else if (line.trim() !== '') {
      return null; // stray text outside any question
    }
  }
  if (sections.length !== marker.q.length) return null;

  const answers: DecodedAnswer[] = [];
  for (let i = 0; i < sections.length; i++) {
    const joined = sections[i].join('\n');
    const answer = joined.endsWith('\n') ? joined.slice(0, -1) : joined; // the blank line after each answer
    if (answer.length > MAX_ANSWER_LENGTH) return null;
    answers.push({ key: marker.q[i][0], title: marker.q[i][1], answer });
  }
  return { at: marker.at, answers };
}

function decodeV1(lines: string[]): DecodedHistory {
  const result: DecodedHistory = { entries: [], failed: 0, headingsFound: 0 };
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith(HEADING_PREFIX)) {
      i++;
      continue;
    }
    result.headingsFound++;
    let j = i + 1;
    while (j < lines.length && !lines[j].startsWith(HEADING_PREFIX)) j++;
    const entry = decodeEntry(lines.slice(i + 1, j));
    if (entry) result.entries.push(entry);
    else result.failed++;
    i = j;
  }
  return result;
}

/**
 * Files without markers (written before format v1). Moved here unchanged from the upload route;
 * US038b improves it. The date is read at 12:00 in the server's time zone.
 */
function parseLegacyMarkdown(content: string): { timestamp: number; fields: { title: string; content: string }[] }[] {
  const entries: { timestamp: number; fields: { title: string; content: string }[] }[] = [];
  const lines = content.split('\n');
  let currentEntry: { timestamp: number; fields: { title: string; content: string }[] } | null = null;
  let currentField: { title: string; content: string } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedLine = line.trim();

    // Skip standalone --- lines
    if (trimmedLine === '---') {
      continue;
    }

    // Check for entry title: # Journal Entry - 4/3/2026 OR --- Journal Entry Friday, 4/3/2026, 12:00:00 PM ---
    const entryMatch = trimmedLine.match(/^# Journal Entry\s+-\s+(\d{1,2}\/\d{1,2}\/\d{4})$/) ||
                      trimmedLine.match(/^---\s+Journal Entry\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*,\s+(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (entryMatch) {
      // Save current field if exists
      if (currentField && currentEntry) {
        currentEntry.fields.push(currentField);
      }
      // Save current entry if it exists
      if (currentEntry && currentEntry.fields.length > 0) {
        entries.push(currentEntry);
      }

      // Start new entry
      const dateStr = entryMatch[1];
      const [month, day, year] = dateStr.split('/').map(Number);
      const entryDate = new Date(year, month - 1, day, 12, 0, 0);
      currentEntry = { timestamp: entryDate.getTime(), fields: [] };
      currentField = null;
      continue;
    }

    // Check for field header: ### What went well today
    const fieldMatch = trimmedLine.match(/^###\s+(.+)$/);
    if (fieldMatch) {
      // Save current field if it has content
      if (currentField && currentEntry) {
        currentEntry.fields.push(currentField);
      }
      // Start new field
      currentField = { title: fieldMatch[1].trim(), content: '' };
      continue;
    }

    // Add content to current field
    if (currentField && currentEntry) {
      currentField.content += (currentField.content ? '\n' : '') + line;
    }
  }

  // Save final field and entry
  if (currentField && currentEntry) {
    currentEntry.fields.push(currentField);
  }
  if (currentEntry && currentEntry.fields.length > 0) {
    entries.push(currentEntry);
  }

  return entries;
}

function decodeLegacy(text: string): DecodedHistory {
  const parsed = parseLegacyMarkdown(text);
  return {
    // As before: each titled, non-empty section is stored under its title.
    entries: parsed.map(entry => ({
      at: entry.timestamp,
      answers: entry.fields
        .filter(field => field.title && field.content)
        .map(field => ({ key: field.title, title: field.title, answer: field.content })),
    })),
    failed: 0,
    headingsFound: parsed.length,
  };
}

/** Read an uploaded file. Damaged entries are counted in `failed`; reading never stops early. */
export function decodeHistory(text: string, timeZone: string): DecodedHistory {
  void timeZone; // used by the legacy rules in US038b
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.some(line => line.startsWith(ENTRY_MARKER_PREFIX))) return decodeV1(lines);
  return decodeLegacy(normalized);
}
