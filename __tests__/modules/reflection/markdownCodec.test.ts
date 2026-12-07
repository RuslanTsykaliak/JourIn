import {
  decodeHistory,
  encodeHistory,
  ENTRY_MARKER_PREFIX,
  escapeAnswer,
  unescapeAnswerLine,
} from '@/modules/reflection/domain/markdownCodec';
import type { JournalEntryWithTimestamp } from '@/app/types';

const TZ = 'America/New_York';
const AT = Date.UTC(2026, 11, 8, 2, 30, 15, 123); // Monday 12/7/2026 9:30:15 PM in New York

const entry = (extra: Partial<JournalEntryWithTimestamp>, timestamp = AT): JournalEntryWithTimestamp => ({
  timestamp,
  whatWentWell: '',
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
  ...extra,
});

describe('markdownCodec', () => {
  it('writes readable Markdown plus one machine-readable line per entry', () => {
    const text = encodeHistory(
      [entry({ whatWentWell: 'Shipped', customField_1: 'Ran 5k', customField_1_title: 'Exercise?', customTitles: { whatWentWell: 'Wins' } })],
      TZ
    );

    expect(text).toBe(
      [
        '## Journal Entry Monday, 12/7/2026, 09:30:15 PM',
        `${ENTRY_MARKER_PREFIX}{"v":1,"at":"2026-12-08T02:30:15.123Z","q":[["whatWentWell","Wins"],["customField_1","Exercise?"]]} -->`,
        '',
        '### Wins',
        'Shipped',
        '',
        '### Exercise?',
        'Ran 5k',
        '',
        '---',
      ].join('\n')
    );
  });

  it('escapes < > & inside the marker JSON so it cannot close the comment', () => {
    const text = encodeHistory([entry({ customField_1: 'x', customField_1_title: 'a --> <b> & c' })], TZ);
    const marker = text.split('\n')[1];
    expect(marker).toContain('a --\\u003e \\u003cb\\u003e \\u0026 c');
    expect(marker.indexOf('-->')).toBe(marker.length - 3);
  });

  it('escapes answer lines that look like structure, and decodes them back', () => {
    for (const line of ['\\path', '# title', '## Journal Entry x', '### q', '---', '--- Journal Entry x ---', '<!-- jourin:entry {} -->']) {
      expect(escapeAnswer(line)).toBe(`\\${line}`);
      expect(unescapeAnswerLine(escapeAnswer(line))).toBe(line);
    }
    expect(escapeAnswer('plain\n# heading\nmore')).toBe('plain\n\\# heading\nmore');
    expect(escapeAnswer(' # not at column 0')).toBe(' # not at column 0');
  });

  it('decodes what it encodes, character for character, newest first', () => {
    const tricky = [
      '  leading spaces and trailing  ',
      '',
      '### looks like a question',
      '---',
      '## Journal Entry Friday, 1/1/2027',
      '<!-- jourin:entry {"v":1} -->',
      '\\ backslash start',
      '<script>alert(1)</script> <button>Go</button> & &amp;',
      'ends with blank lines',
      '',
      '',
    ].join('\n');
    const entries = [
      entry({ whatWentWell: tricky, nextStep: 'x\n', customField_2: 'Read', customField_2_title: 'Reading?' }, AT),
      entry({ whatILearned: 'older' }, AT - 86_400_000),
    ];

    const decoded = decodeHistory(encodeHistory(entries, TZ), TZ);

    expect(decoded.failed).toBe(0);
    expect(decoded.headingsFound).toBe(2);
    expect(decoded.entries).toEqual([
      {
        at: AT,
        answers: [
          { key: 'whatWentWell', title: 'What went well today?', answer: tricky },
          { key: 'nextStep', title: 'What’s my next step?', answer: 'x\n' },
          { key: 'customField_2', title: 'Reading?', answer: 'Read' },
        ],
      },
      { at: AT - 86_400_000, answers: [{ key: 'whatILearned', title: 'What did I learn today?', answer: 'older' }] },
    ]);
  });

  it('reads Windows line endings and a byte-order mark', () => {
    const text = '﻿' + encodeHistory([entry({ whatWentWell: 'a\nb' })], TZ).replace(/\n/g, '\r\n');
    expect(decodeHistory(text, TZ).entries[0].answers[0].answer).toBe('a\nb');
  });

  it('counts a damaged entry as failed and keeps the others', () => {
    const good = encodeHistory([entry({ whatWentWell: 'good' })], TZ);
    const badCount = good.replace('"q":[["whatWentWell","What went well today?"]]', '"q":[["whatWentWell","t"],["nextStep","t"]]');
    const badAt = good.replace('2026-12-08T02:30:15.123Z', 'yesterday');
    const badKey = good.replace('"whatWentWell",', '"$where",');
    const titleKey = good.replace('"whatWentWell",', '"customField_1_title",');
    const metaKey = good.replace('"whatWentWell",', '"userId",');
    const badJson = good.replace('{"v":1', '{"v":1,,');
    const badVersion = good.replace('{"v":1', '{"v":2');

    const decoded = decodeHistory([good, badCount, badAt, badKey, titleKey, metaKey, badJson, badVersion].join('\n\n'), TZ);

    expect(decoded.entries).toHaveLength(1);
    expect(decoded.failed).toBe(7);
    expect(decoded.headingsFound).toBe(8);
  });

  it('refuses over-long keys and answers', () => {
    const longKey = encodeHistory([entry({ ['k'.repeat(201)]: 'x' })], TZ);
    const longAnswer = encodeHistory([entry({ whatWentWell: 'a'.repeat(20_001) })], TZ);
    expect(decodeHistory(longKey, TZ).failed).toBe(1);
    expect(decodeHistory(longAnswer, TZ).failed).toBe(1);
    expect(decodeHistory(encodeHistory([entry({ whatWentWell: 'a'.repeat(20_000) })], TZ), TZ).failed).toBe(0);
  });

  it('reads a file without markers with the legacy rules, unchanged', () => {
    const legacy = [
      '# Journal Entry - 4/3/2026',
      '### Exercise?',
      'Ran 5k',
      '',
      '--- Journal Entry Friday, 4/10/2026, 9:15:00 PM ---',
      '### What did I learn today?',
      'Closures',
    ].join('\n');

    const decoded = decodeHistory(legacy, TZ);

    expect(decoded.headingsFound).toBe(2);
    expect(decoded.entries).toEqual([
      { at: new Date(2026, 3, 3, 12).getTime(), answers: [{ key: 'Exercise?', title: 'Exercise?', answer: 'Ran 5k\n' }] },
      { at: new Date(2026, 3, 10, 12).getTime(), answers: [{ key: 'What did I learn today?', title: 'What did I learn today?', answer: 'Closures' }] },
    ]);
  });

  it('finds no headings in a file that is not a journal', () => {
    expect(decodeHistory('Just some notes\n### Orphan\nx', TZ)).toEqual({ entries: [], failed: 0, headingsFound: 0 });
  });
});
