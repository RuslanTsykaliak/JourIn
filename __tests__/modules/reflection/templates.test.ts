// US057: the 13 Templates and how they are added, without a page or a database.
import { addTemplates, startFocus, templateFocusId, TEMPLATES, unusedTemplateQuestions } from '@/modules/reflection/domain/templates';
import { isFocusName, MAX_FOCUSES, withTicks, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import {
  isTemplateQuestionId,
  MAX_QUESTIONS,
  QUESTION_ID_PATTERN,
  questionsFromLegacy,
  withTitle,
  type Question,
} from '@/modules/reflection/domain/question';

/** Written out: an id is permanent, because answers and ticks are stored under it. */
const EXPECTED: [id: string, name: string, questions: number][] = [
  ['careerCapital', 'Career Capital', 4],
  ['jobSearch', 'Job search', 4],
  ['careerChange', 'Career change', 4],
  ['tiredOfMyField', 'Tired of my field', 4],
  ['buildingAFeature', 'Building a feature', 4],
  ['fixingABug', 'Fixing a bug', 5],
  ['workingWithAI', 'Working with AI', 4],
  ['workingWithUsers', 'Working with users', 3],
  ['understandingOldCode', 'Understanding old code', 4],
  ['fixingWrongData', 'Fixing wrong data', 5],
  ['makingWorkSafer', 'Making work safer', 5],
  ['planningAnUpgrade', 'Planning an upgrade', 5],
  ['checkingAnUpgrade', 'Checking an upgrade', 5],
];
const questionIds = EXPECTED.flatMap(([id, , count]) => Array.from({ length: count }, (_, i) => `customField_template_${id}_${i + 1}`));
const newUser: QuestionsAndFocuses = { questions: questionsFromLegacy(null, null), focuses: [] };
const own = (count: number) => questionsFromLegacy(
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`customField_${i}_title`, `Own question ${i}`])),
  Array.from({ length: count }, (_, i) => `customField_${i}`)
);
const inFocus = (questions: Question[], focusId: string) => questions.filter(q => q.focuses.includes(focusId)).map(q => q.title);

describe('The Templates', () => {
  it('have permanent ids, 56 different titles, and fit every limit', () => {
    expect(TEMPLATES.map(t => [t.id, t.name, t.questions.length])).toEqual(EXPECTED);
    const { questions, focuses } = addTemplates(newUser);
    const added = questions.slice(newUser.questions.length);
    expect(added.map(q => q.id)).toEqual(questionIds);
    expect(questionIds).toHaveLength(56);
    expect(questionIds[0]).toBe('customField_template_careerCapital_1');
    expect(new Set(added.map(q => q.title.toLowerCase())).size).toBe(56);
    for (const { id } of added) {
      expect(isTemplateQuestionId(id)).toBe(true);
      expect(id).toMatch(QUESTION_ID_PATTERN);
      expect(`${id}_title`).toMatch(/^\w{1,64}$/); // what the AI route accepts
    }
    for (const { id, name } of focuses) {
      expect(id).toMatch(QUESTION_ID_PATTERN);
      expect(isFocusName(name)).toBe(true);
    }
  });
});

describe('addTemplates', () => {
  it('A new user has the ready-made focuses with their questions', () => {
    const { questions, focuses } = addTemplates(newUser);
    expect(focuses).toEqual(EXPECTED.map(([id, name]) => ({ id: `focus_template_${id}`, name })));
    for (const template of TEMPLATES) expect(inFocus(questions, templateFocusId(template))).toEqual(template.questions);
    // The general questions first, unchanged; then the templates, in order.
    expect(questions.slice(0, 5)).toEqual(newUser.questions);
    expect(questions.map(q => q.order)).toEqual(questions.map((_, i) => i));
    expect(questions.slice(5).every(q => !q.isDefault)).toBe(true);
  });

  const JOB = { id: 'focus_1', name: 'Leadership' };
  const existing: QuestionsAndFocuses = {
    questions: withTicks(withTitle(own(2), 'whatWentWell', 'Wins'), 'customField_1', [JOB.id]),
    focuses: [JOB],
  };

  it('An existing user gets the ready-made focuses after their own', () => {
    expect(addTemplates(existing).focuses.map(focus => focus.name)).toEqual(['Leadership', ...EXPECTED.map(([, name]) => name)]);
  });

  it("An existing user's questions, order, focuses and typed text do not change", () => {
    const before = JSON.stringify(existing);
    const { questions, focuses } = addTemplates(existing);
    expect(questions.slice(0, existing.questions.length)).toEqual(existing.questions);
    expect(focuses[0]).toEqual(JOB);
    expect(JSON.stringify(existing)).toBe(before);
  });

  it('A focus with the same name gets the template questions and keeps its own', () => {
    const mine = { id: 'focus_7', name: 'career.capital' };
    const data = { questions: withTicks(own(1), 'customField_0', [mine.id]), focuses: [mine, JOB] };
    const { questions, focuses } = addTemplates(data);
    expect(focuses.slice(0, 3)).toEqual([mine, JOB, { id: 'focus_template_jobSearch', name: 'Job search' }]);
    expect(focuses).toHaveLength(14);
    expect(inFocus(questions, mine.id)).toEqual(['Own question 0', ...TEMPLATES[0].questions]);
  });

  it('A question with the same title is not copied or changed', () => {
    const data = { ...newUser, questions: withTitle(own(1), 'customField_0_title', ' what SKILL  did I practise today? ') };
    const { questions, focuses } = addTemplates(data);
    expect(questions.slice(0, 6)).toEqual(data.questions);
    expect(questions.some(q => q.id === 'customField_template_careerCapital_1')).toBe(false);
    expect(inFocus(questions, 'focus_template_careerCapital')).toEqual(TEMPLATES[0].questions.slice(1));
    expect(questions).toHaveLength(6 + 55);
    expect(focuses).toHaveLength(13);
  });

  it('still adds a focus when the user has all of its questions', () => {
    const titles = Object.fromEntries(TEMPLATES[0].questions.map((title, i) => [`customField_${i}_title`, title]));
    const data = { questions: questionsFromLegacy(titles, ['customField_0', 'customField_1', 'customField_2', 'customField_3']), focuses: [] };
    const { questions, focuses } = addTemplates(data);
    expect(focuses[0].name).toBe('Career Capital');
    expect(inFocus(questions, focuses[0].id)).toEqual([]);
  });

  it('Templates stop at the limit of 100 focuses', () => {
    const focuses = Array.from({ length: MAX_FOCUSES - 2 }, (_, i) => ({ id: `focus_${i}`, name: i === 0 ? 'Checking an upgrade' : `Focus ${i}` }));
    const next = addTemplates({ ...newUser, focuses });
    expect(next.focuses).toHaveLength(MAX_FOCUSES);
    expect(next.focuses.slice(-2).map(focus => focus.name)).toEqual(['Career Capital', 'Job search']);
    // The skipped ones bring no questions; one whose focus is already there still does.
    expect(next.questions.slice(5).map(q => q.id.split('_')[2])).toEqual([
      ...Array(4).fill('careerCapital'), ...Array(4).fill('jobSearch'), ...Array(5).fill('checkingAnUpgrade'),
    ]);
    expect(inFocus(next.questions, 'focus_0')).toEqual(TEMPLATES[12].questions);
  });

  it('A template that does not fit the question limit is skipped whole', () => {
    // Room for 7: Career Capital (4), then no other of 4 or 5, but Working with users (3).
    const next = addTemplates({ questions: own(MAX_QUESTIONS - 5 - 7), focuses: [] });
    expect(next.questions).toHaveLength(MAX_QUESTIONS);
    expect(next.focuses.map(focus => focus.name)).toEqual(['Career Capital', 'Working with users']);
  });

  it('makes no doubles after a half-finished write', () => {
    const once = addTemplates(existing);
    expect(addTemplates(once)).toEqual(once);
    // Questions written, focuses not yet; one was renamed meanwhile.
    const id = 'customField_template_jobSearch_2';
    const half = { questions: withTitle(once.questions.map(q => ({ ...q, focuses: q.id === 'customField_1' ? [JOB.id] : [] })), `${id}_title`, 'Mine'), focuses: [JOB] };
    expect(addTemplates(half)).toEqual({ ...once, questions: withTitle(once.questions, `${id}_title`, 'Mine') });
  });
});

describe('startFocus', () => {
  const template = { id: 'focus_template_careerCapital', name: 'Renamed' };
  const mine = { id: 'focus_7', name: 'career.capital' };
  it('is Career Capital by its id, else by its name, else none', () => {
    expect(startFocus([mine, template])).toBe(template);
    expect(startFocus([{ id: 'focus_1', name: 'Job search' }, mine])).toBe(mine);
    expect(startFocus([{ id: 'focus_1', name: 'Job search' }])).toBeUndefined();
  });
});

describe('The questions that go with a deleted ready-made focus', () => {
  const added = addTemplates({ questions: questionsFromLegacy(null, ['customField_1']), focuses: [] });
  const [template] = TEMPLATES;
  const focusId = templateFocusId(template);
  const ids = template.questions.map((_, i) => `customField_template_${template.id}_${i + 1}`);
  const unused = (questions: Question[]) => unusedTemplateQuestions(questions, focusId);

  it('are its own questions that still have their text and no other focus', () => {
    expect(unused(added.questions)).toEqual(ids);
    expect(unused(withTitle(added.questions, `${ids[0]}_title`, 'My question?'))).toEqual(ids.slice(1));
    expect(unused(withTitle(added.questions, `${ids[0]}_title`, `${template.questions[0]} `))).toEqual(ids.slice(1));
    expect(unused(withTicks(added.questions, ids[0], [focusId, 'focus_1']))).toEqual(ids.slice(1));
    expect(unused(withTicks(added.questions, ids[0], []))).toEqual(ids.slice(1)); // the user took it out before
    expect(unused(withTicks(added.questions, 'customField_1', [focusId]))).toEqual(ids);
  });

  it("are none for the user's own focus", () => {
    const own = addTemplates({ questions: questionsFromLegacy(null, null), focuses: [{ id: 'focus_1', name: template.name }] });
    expect(own.questions.find(q => q.id === ids[0])?.focuses).toEqual(['focus_1']);
    expect(unusedTemplateQuestions(own.questions, 'focus_1')).toEqual([]);
    expect(unusedTemplateQuestions(own.questions, focusId)).toEqual([]);
  });
});
