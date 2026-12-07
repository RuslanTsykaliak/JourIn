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
import { formatExportHeadingTime, zonedToEpoch } from '@/modules/shared/domain/zonedTime';
import { answeredQuestions, METADATA_KEYS, type AnsweredQuestion } from './entryText';
import { normalizeLineEndings } from './entryFingerprint';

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

/**
 * Keys the format can't carry (e.g. "$100 saved", "*_title", metadata names, > 200 characters) become the next free
 * customField_N of the entry, keeping their titles, so whatever is exported can be restored. Line endings become "\n".
 */
function exportableQuestions(entry: JournalEntryWithTimestamp): AnsweredQuestion[] {
  const questions = answeredQuestions(entry);
  const used = new Set(questions.map(q => q.key).filter(isValidKey));
  let next = 1;
  return questions.map(q => {
    let key = q.key;
    if (!isValidKey(key)) {
      while (used.has(`customField_${next}`)) next++;
      key = `customField_${next}`;
      used.add(key);
    }
    return { key, title: q.title, answer: normalizeLineEndings(q.answer) };
  });
}

function encodeEntry(entry: JournalEntryWithTimestamp, timeZone: string): string {
  const questions = exportableQuestions(entry);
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

// ---- Older backups (files without markers), US038b ----

const WEEKDAY = '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)';
const DATE = '(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})';
const TIME = '(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*(AM|PM)';
/** `# Journal Entry - 4/3/2026`: date only → 12:00 in the uploader's time zone. */
const DATE_ONLY_HEADING = new RegExp(`^# Journal Entry\\s+-\\s+${DATE}\\s*$`);
/** `--- Journal Entry Friday, 4/10/2026, 09:15:00 PM ---` (Copy All History): the uploader's local time. */
const COPY_HEADING = new RegExp(`^---\\s+Journal Entry\\s+(?:${WEEKDAY}\\s*,\\s*)?${DATE}(?:\\s*,\\s*${TIME})?\\s*---\\s*$`, 'i');
/** `## Journal Entry Monday, 12/7/2026, 10:00:00 AM` without a marker (old server export): UTC. */
const OLD_EXPORT_HEADING = new RegExp(`^## Journal Entry\\s+(?:${WEEKDAY}\\s*,\\s*)?${DATE}(?:\\s*,\\s*${TIME})?\\s*$`, 'i');
const SECTION_HEADING = /^###\s+(.+)$/;

/** Default question titles in every spelling the app has used (compared ignoring case, spaces, ’/' and a trailing "?"). */
const DEFAULT_TITLE_SPELLINGS: Record<string, readonly string[]> = {
  whatWentWell: ['What went well today?', 'What went well today'],
  whatILearned: ['What did I learn today?', 'What I learned today'],
  whatWouldDoDifferently: ['What would I do differently?', 'What I would do differently'],
  nextStep: ['What’s my next step?', "What's my next step?"],
  timeJournaling: ['Time Journaling'],
};

const comparableTitle = (title: string) =>
  title.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim().replace(/\?+$/, '').trim();

const DEFAULT_KEY_BY_TITLE = new Map(
  Object.entries(DEFAULT_TITLE_SPELLINGS).flatMap(([key, titles]) => titles.map(title => [comparableTitle(title), key] as const))
);

function headingMoment(line: string, timeZone: string): number | null {
  const toHour = (hour: string, ampm: string) => (Number(hour) % 12) + (ampm.toUpperCase() === 'PM' ? 12 : 0);
  let match = DATE_ONLY_HEADING.exec(line);
  if (match) {
    return zonedToEpoch({ year: Number(match[3]), month: Number(match[1]), day: Number(match[2]), hour: 12 }, timeZone);
  }
  const copy = COPY_HEADING.exec(line);
  const old = copy ? null : OLD_EXPORT_HEADING.exec(line);
  match = copy ?? old;
  if (!match) return null;
  const [, month, day, year, hour, minute, second, ampm] = match;
  const wall = hour
    ? { year: Number(year), month: Number(month), day: Number(day), hour: toHour(hour, ampm), minute: Number(minute), second: Number(second ?? 0) }
    : { year: Number(year), month: Number(month), day: Number(day), hour: 12 };
  return zonedToEpoch(wall, copy ? timeZone : 'UTC');
}

/** Remove blank lines at the start and end of an answer; never touch the text itself. */
function trimBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start++;
  while (end > start && lines[end - 1].trim() === '') end--;
  return lines.slice(start, end);
}

function decodeLegacyEntry(at: number, body: string[]): DecodedEntry | null {
  // The closing "---" is a separator only when it is the last non-blank line of the entry.
  const lines = trimBlankLines(body);
  if (lines.length > 0 && lines[lines.length - 1].trim() === ENTRY_END) lines.pop();

  const sections: { title: string; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = SECTION_HEADING.exec(line.trim());
    if (heading) sections.push({ title: heading[1].trim(), lines: [] });
    else sections[sections.length - 1]?.lines.push(line); // text before the first question is ignored, as before
  }

  const answers: DecodedAnswer[] = [];
  const used = new Set<string>();
  let extra = 0;
  for (const section of sections) {
    const answer = trimBlankLines(section.lines).join('\n');
    if (answer === '') continue;
    if (answer.length > MAX_ANSWER_LENGTH) return null;
    const defaultKey = DEFAULT_KEY_BY_TITLE.get(comparableTitle(section.title));
    const key = defaultKey && !used.has(defaultKey) ? defaultKey : `customField_${++extra}`;
    used.add(key);
    answers.push({ key, title: section.title, answer });
  }
  return answers.length > 0 ? { at, answers } : null;
}

/**
 * Read an uploaded file, heading by heading: a "## Journal Entry" followed by a marker is a v1 entry,
 * any other recognised heading uses the older rules. So a file that joins a Download and an older
 * backup restores both. Damaged entries are counted in `failed`; reading never stops early.
 */
export function decodeHistory(text: string, timeZone: string): DecodedHistory {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const result: DecodedHistory = { entries: [], failed: 0, headingsFound: 0 };
  type Block = { kind: 'v1'; body: string[] } | { kind: 'legacy'; at: number; body: string[] } | { kind: 'unreadable' };
  // In a file written with markers, a "## Journal Entry" heading without its marker was hand-edited:
  // count it as failed rather than guess its time. Files without any marker keep the older rules.
  const hasMarkers = lines.some(line => line.startsWith(ENTRY_MARKER_PREFIX));
  let current: Block | null = null;

  const finish = () => {
    if (!current) return;
    if (current.kind === 'unreadable') {
      result.failed++;
      return;
    }
    const entry = current.kind === 'v1' ? decodeEntry(current.body) : decodeLegacyEntry(current.at, current.body);
    if (entry) result.entries.push(entry);
    else result.failed++;
  };
  const isV1Heading = (index: number) =>
    lines[index].startsWith(HEADING_PREFIX) && (lines[index + 1] ?? '').startsWith(ENTRY_MARKER_PREFIX);
  /** Inside a v1 entry only column-0 lines count (answers are escaped there); older files were read trimmed. */
  const legacyMoment = (line: string) => headingMoment(current?.kind === 'v1' ? line : line.trim(), timeZone);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isV1Heading(i)) {
      finish();
      result.headingsFound++;
      current = { kind: 'v1', body: [] };
      continue;
    }
    // Older formats don't escape answers: inside an older entry only a full export heading (date and time) ends it.
    const cutsOlderEntry = current?.kind !== 'legacy' || OLD_EXPORT_HEADING.test(line.trim());
    if (hasMarkers && line.startsWith(HEADING_PREFIX) && cutsOlderEntry) {
      finish();
      result.headingsFound++;
      current = { kind: 'unreadable' };
      continue;
    }
    const at = legacyMoment(line);
    if (at !== null && Number.isFinite(at)) {
      finish();
      result.headingsFound++;
      current = { kind: 'legacy', at, body: [] };
      continue;
    }
    if (current && current.kind !== 'unreadable') current.body.push(line);
  }
  finish();
  return result;
}
