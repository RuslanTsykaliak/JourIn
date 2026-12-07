import {
  decodeHistory,
  encodeHistory,
  ENTRY_MARKER_PREFIX,
  escapeAnswer,
  unescapeAnswerLine,
} from '@/modules/reflection/domain/markdownCodec';
import { zonedToEpoch } from '@/modules/shared/domain/zonedTime';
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
    // Export never writes such a key (it becomes customField_N); a hand-edited file with one is refused.
    const exported = encodeHistory([entry({ ['k'.repeat(201)]: 'x' })], TZ);
    expect(decodeHistory(exported, TZ).entries[0].answers).toEqual([{ key: 'customField_1', title: 'k'.repeat(201), answer: 'x' }]);
    const longKey = exported.replace('"customField_1"', `"${'k'.repeat(201)}"`);
    const longAnswer = encodeHistory([entry({ whatWentWell: 'a'.repeat(20_001) })], TZ);
    expect(decodeHistory(longKey, TZ).failed).toBe(1);
    expect(decodeHistory(longAnswer, TZ).failed).toBe(1);
    expect(decodeHistory(encodeHistory([entry({ whatWentWell: 'a'.repeat(20_000) })], TZ), TZ).failed).toBe(0);
  });

  describe('older backups (US038b)', () => {
    const ny = (y: number, m: number, d: number, h: number, mi = 0, sec = 0) => zonedToEpoch({ year: y, month: m, day: d, hour: h, minute: mi, second: sec }, TZ);

    it('reads "# Journal Entry - M/D/YYYY" at 12:00 in the uploader\'s time zone', () => {
      const decoded = decodeHistory('# Journal Entry - 4/3/2026\n### Exercise?\nRan 5k', TZ);
      expect(decoded.entries).toEqual([
        { at: ny(2026, 4, 3, 12), answers: [{ key: 'customField_1', title: 'Exercise?', answer: 'Ran 5k' }] },
      ]);
    });

    it('reads Copy All History headings in the uploader\'s time zone, with their time', () => {
      const decoded = decodeHistory('--- Journal Entry Friday, 4/10/2026, 09:15:30 PM ---\nWhat did I learn today?:\nignored', TZ);
      expect(decoded.headingsFound).toBe(1);
      const withSections = decodeHistory('--- Journal Entry Friday, 4/10/2026, 09:15:30 PM ---\n### What did I learn today?\nClosures', TZ);
      expect(withSections.entries[0].at).toBe(ny(2026, 4, 10, 21, 15, 30));
    });

    it('reads old server-export headings without a marker as UTC', () => {
      const decoded = decodeHistory('## Journal Entry Monday, 12/7/2026, 10:00:00 AM\n\n### Wins\nShipped\n\n---', TZ);
      expect(decoded.entries[0].at).toBe(Date.UTC(2026, 11, 7, 10));
    });

    it('maps default titles in either spelling to their columns, and other titles to extra questions', () => {
      const text = [
        '# Journal Entry - 4/3/2026',
        '### what went well TODAY',
        'a',
        '### What did I learn today?',
        'b',
        "### What I would do differently",
        'c',
        "### What's my next step",
        'd',
        '### Time Journaling',
        'e',
        '### Exercise?',
        'f',
        '### Reading',
        'g',
      ].join('\n');

      expect(decodeHistory(text, TZ).entries[0].answers).toEqual([
        { key: 'whatWentWell', title: 'what went well TODAY', answer: 'a' },
        { key: 'whatILearned', title: 'What did I learn today?', answer: 'b' },
        { key: 'whatWouldDoDifferently', title: 'What I would do differently', answer: 'c' },
        { key: 'nextStep', title: "What's my next step", answer: 'd' },
        { key: 'timeJournaling', title: 'Time Journaling', answer: 'e' },
        { key: 'customField_1', title: 'Exercise?', answer: 'f' },
        { key: 'customField_2', title: 'Reading', answer: 'g' },
      ]);
    });

    it('drops only the closing "---" of an entry and trims blank lines around answers', () => {
      const text = [
        '## Journal Entry Monday, 12/7/2026, 10:00:00 AM',
        '',
        '### Wins',
        '',
        '  first line keeps its spaces',
        '---',
        'still the same answer',
        '',
        '---',
        '',
        '## Journal Entry Sunday, 12/6/2026, 10:00:00 AM',
        '### Wins',
        'other',
      ].join('\n');

      const [first, second] = decodeHistory(text, TZ).entries;
      expect(first.answers[0].answer).toBe('  first line keeps its spaces\n---\nstill the same answer');
      expect(second.answers[0].answer).toBe('other');
    });

    it('counts an older entry without any answer as failed', () => {
      const decoded = decodeHistory('# Journal Entry - 4/3/2026\n### Empty\n\n# Journal Entry - 4/4/2026\n### Q\nA', TZ);
      expect(decoded).toMatchObject({ headingsFound: 2, failed: 1 });
      expect(decoded.entries).toHaveLength(1);
    });
  });

  it('reads a v1 entry and an older entry from the same file, each by its own rules', () => {
    // An indented heading inside a v1 answer is not escaped (only column 0 is), and must stay part of the answer.
    const v1 = encodeHistory([entry({ whatWentWell: '  # Journal Entry - 1/1/2020' })], TZ);
    const decoded = decodeHistory(`${v1}\n\n# Journal Entry - 4/3/2026\n### Exercise?\nRan 5k`, TZ);

    expect(decoded).toMatchObject({ headingsFound: 2, failed: 0 });
    expect(decoded.entries.map(e => e.answers[0].answer)).toEqual(['  # Journal Entry - 1/1/2020', 'Ran 5k']);
  });

  it('counts a Download entry whose marker line was deleted as failed, never guessing its time', () => {
    const download = encodeHistory([entry({ whatWentWell: 'kept' }), entry({ whatILearned: 'marker removed' }, AT - 86_400_000)], TZ);
    const lines = download.split('\n');
    const secondMarker = lines.findIndex((line, i) => i > 1 && line.startsWith(ENTRY_MARKER_PREFIX));
    lines.splice(secondMarker, 1);

    const decoded = decodeHistory(lines.join('\n'), TZ);

    expect(decoded).toMatchObject({ headingsFound: 2, failed: 1 });
    expect(decoded.entries.map(e => e.answers[0].answer)).toEqual(['kept']);
  });

  it('keeps a heading-like line inside an older entry as answer text, even next to a Download', () => {
    const download = encodeHistory([entry({ whatWentWell: 'from Download' })], TZ);
    const older = '# Journal Entry - 4/3/2026\n### Notes\nline1\n## Journal Entry notes\nline3';

    const decoded = decodeHistory(`${download}\n\n${older}`, TZ);

    expect(decoded).toMatchObject({ headingsFound: 2, failed: 0 });
    expect(decoded.entries[1].answers).toEqual([{ key: 'customField_1', title: 'Notes', answer: 'line1\n## Journal Entry notes\nline3' }]);
  });

  it('still counts a marker-less Download heading after an older entry as failed', () => {
    const download = encodeHistory([entry({ whatWentWell: 'kept' }), entry({ whatILearned: 'marker removed' }, AT - 86_400_000)], TZ).split('\n');
    const markers = download.map((line, i) => (line.startsWith(ENTRY_MARKER_PREFIX) ? i : -1)).filter(i => i >= 0);
    const secondEntry = download.slice(markers[1] - 1);
    secondEntry.splice(1, 1); // drop its marker
    const firstEntry = download.slice(0, markers[1] - 1).join('\n');
    const text = `${firstEntry}\n# Journal Entry - 4/3/2026\n### Notes\nolder\n\n${secondEntry.join('\n')}`;

    const decoded = decodeHistory(text, TZ);

    expect(decoded).toMatchObject({ headingsFound: 3, failed: 1 });
    expect(decoded.entries.map(e => e.answers[0].answer)).toEqual(['kept', 'older']);
  });

  it('still reads a whole file of old server exports (no markers) by the older rules', () => {
    const old = '## Journal Entry Monday, 12/7/2026, 10:00:00 AM\n\n### Wins\nShipped\n\n---\n\n## Journal Entry Sunday, 12/6/2026, 10:00:00 AM\n\n### Wins\nRested\n\n---';
    expect(decodeHistory(old, TZ)).toMatchObject({ headingsFound: 2, failed: 0 });
  });

  it('finds no headings in a file that is not a journal', () => {
    expect(decodeHistory('Just some notes\n### Orphan\nx', TZ)).toEqual({ entries: [], failed: 0, headingsFound: 0 });
  });
});
