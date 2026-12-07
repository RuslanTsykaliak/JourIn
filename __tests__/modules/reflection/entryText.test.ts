import { answeredQuestions, entryHeading, formatEntryText, formatHistoryText } from '@/modules/reflection/domain/entryText';
import { defaultTitles, type JournalEntryWithTimestamp } from '@/app/types';

const TS = 1765100000000;
const heading = (ts: number) =>
  `--- Journal Entry ${new Date(ts).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })} ---`;

const base = (extra: Partial<JournalEntryWithTimestamp> = {}): JournalEntryWithTimestamp => ({
  timestamp: TS,
  whatWentWell: '',
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
  ...extra,
});

describe('answeredQuestions', () => {
  it('lists answered default questions in the default order with default titles', () => {
    const entry = base({ nextStep: 'Ship it', whatWentWell: 'Tests pass', whatILearned: '  ' });
    expect(answeredQuestions(entry)).toEqual([
      { key: 'whatWentWell', title: defaultTitles.whatWentWell, answer: 'Tests pass' },
      { key: 'nextStep', title: defaultTitles.nextStep, answer: 'Ship it' },
    ]);
  });

  it('prefers the title stored on the entry, then customTitles, then the default', () => {
    const entry = base({
      whatWentWell: 'a',
      whatWentWell_title: 'Stored title',
      whatILearned: 'b',
      customTitles: { whatILearned: 'Custom learned' },
    });
    expect(answeredQuestions(entry).map(q => q.title)).toEqual(['Stored title', 'Custom learned']);
  });

  it('lists guest extra questions under their stored titles, in insertion order', () => {
    const entry = base({
      whatWentWell: 'a',
      customField_2: 'Read',
      customField_2_title: 'Reading?',
      customField_1: 'Ran 5k',
      customField_1_title: 'Exercise?',
      customField_3: 'No title stored',
      customTitles: { customField_3_title: 'From customTitles' },
    });
    expect(answeredQuestions(entry).slice(1)).toEqual([
      { key: 'customField_2', title: 'Reading?', answer: 'Read' },
      { key: 'customField_1', title: 'Exercise?', answer: 'Ran 5k' },
      { key: 'customField_3', title: 'From customTitles', answer: 'No title stored' },
    ]);
  });

  it('lists server extra questions from dynamicFields under customTitles', () => {
    const entry = base({
      whatWentWell: 'a',
      dynamicFields: { customField_1: 'Ran 5k', customField_2: ' ' },
      customTitles: { customField_1_title: 'Exercise?' },
    });
    expect(answeredQuestions(entry).slice(1)).toEqual([{ key: 'customField_1', title: 'Exercise?', answer: 'Ran 5k' }]);
  });

  it('never lists metadata, goals or title keys', () => {
    const entry = {
      ...base({ whatWentWell: 'a' }),
      id: 'e1', userId: 'u1', createdAt: '2026-12-01', updatedAt: '2026-12-02', clientId: 'c1',
      userGoal: 'Find a job', promptTemplate: 'Write {{whatWentWell}}', customField_1_title: 'Orphan title',
    } as JournalEntryWithTimestamp;
    expect(answeredQuestions(entry).map(q => q.key)).toEqual(['whatWentWell']);
  });

  it('lists a key only once, the top-level answer first', () => {
    const entry = base({ customField_1: 'top', dynamicFields: { customField_1: 'nested' } });
    expect(answeredQuestions(entry)).toEqual([{ key: 'customField_1', title: 'customField_1', answer: 'top' }]);
  });
});

describe('formatEntryText / formatHistoryText', () => {
  it('formats one entry as heading plus "title:\\nanswer" blocks', () => {
    const entry = base({ whatWentWell: 'a', dynamicFields: { customField_1: 'Ran 5k' }, customTitles: { customField_1_title: 'Exercise?' } });
    expect(entryHeading(TS)).toBe(heading(TS));
    expect(formatEntryText(entry)).toBe(`${heading(TS)}\n${defaultTitles.whatWentWell}:\na\n\nExercise?:\nRan 5k`);
  });

  it('joins entries with a blank line, in the order given', () => {
    const newer = base({ timestamp: TS + 1000, whatWentWell: 'new' });
    const older = base({ whatWentWell: 'old' });
    expect(formatHistoryText([newer, older])).toBe(`${formatEntryText(newer)}\n\n${formatEntryText(older)}`);
  });
});
