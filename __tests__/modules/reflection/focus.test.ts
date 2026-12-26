// US055: the Focus rules, without a page or a database.
import {
  ALL_VIEW,
  applyFocusChanges,
  checkFocusName,
  focusChanges,
  hasQuestionWithoutFocus,
  isFocusName,
  isShownIn,
  keepFocuses,
  MAX_FOCUSES,
  NO_FOCUS_VIEW,
  viewName,
  withoutFocus,
  withoutUnknownFocuses,
  withTicks,
  type Focus,
  type FocusView,
  type QuestionsAndFocuses,
} from '@/modules/reflection/domain/focus';
import { questionsFromLegacy, withOwnQuestionIds, withTitle, type Question } from '@/modules/reflection/domain/question';

const CAREER: Focus = { id: 'focus_1', name: 'Career Capital' };
const JOB: Focus = { id: 'focus_2', name: 'Job search' };
const questions = questionsFromLegacy(null, ['customField_1']);
const ticksOf = (list: Question[], id: string) => list.find(q => q.id === id)?.focuses;

describe('Focus names', () => {
  it.each([
    ['empty', '', { reason: 'empty' }],
    ['only spaces', '   ', { reason: 'empty' }],
    ['31 characters', 'x'.repeat(31), { reason: 'too-long' }],
    ['All', ' aLL ', { reason: 'all' }],
    ['the same name', 'Job search', { reason: 'duplicate', existing: 'Job search' }],
    ['the same name in another case', 'JOB SEARCH', { reason: 'duplicate', existing: 'Job search' }],
    ['the same name with other spaces', '  Job   search ', { reason: 'duplicate', existing: 'Job search' }],
    ['the same name without spaces', 'Jobsearch', { reason: 'duplicate', existing: 'Job search' }],
    ['the same name with a dot', 'job.search', { reason: 'duplicate', existing: 'Job search' }],
    ['All with dots', 'A.l.l', { reason: 'all' }],
    ['only dots', '...', { reason: 'empty' }],
    ['only dots and spaces', ' . . ', { reason: 'empty' }],
  ])('A duplicate or empty focus name is refused (%s)', (_case, text, problem) => {
    expect(checkFocusName(text, [CAREER, JOB])).toEqual({ ok: false, ...problem });
  });

  it.each(['No focus', ' no FOCUS ', 'nofocus', 'No.Focus'])('A focus cannot be called No focus (%s)', text => {
    expect(checkFocusName(text, [CAREER])).toEqual({ ok: false, reason: 'no-focus' });
  });

  it('trims a good name and accepts 1 to 30 characters', () => {
    expect(checkFocusName('  Leadership ', [CAREER])).toEqual({ ok: true, name: 'Leadership' });
    expect(checkFocusName('x', []).ok).toBe(true);
    expect(checkFocusName('x'.repeat(30), []).ok).toBe(true);
    expect(checkFocusName('🚀'.repeat(30), []).ok).toBe(true); // characters, not code units
  });

  it('keeps a name as typed, dots included, and finds it again without them', () => {
    expect(checkFocusName(' Node.js ', [])).toEqual({ ok: true, name: 'Node.js' });
    expect(checkFocusName('nodejs', [{ id: 'focus_3', name: 'Node.js' }])).toEqual({ ok: false, reason: 'duplicate', existing: 'Node.js' });
  });

  it('allows at most 100 focuses', () => {
    const many = Array.from({ length: MAX_FOCUSES }, (_, i) => ({ id: `focus_${i}`, name: `Focus ${i}` }));
    expect(checkFocusName('One more', many.slice(1)).ok).toBe(true);
    expect(checkFocusName('One more', many)).toEqual({ ok: false, reason: 'too-many' });
  });

  it('a renamed focus may keep its own name', () => {
    expect(checkFocusName('job search', [CAREER, JOB], JOB.id).ok).toBe(true);
    expect(checkFocusName('career capital', [CAREER, JOB], JOB.id).ok).toBe(false);
  });

  it('an unchanged name is always accepted, also one that is reserved now or taken twice', () => {
    const old = { id: 'focus_3', name: 'No focus' };
    const twin = { id: 'focus_4', name: 'Job search' };
    expect(checkFocusName(' No focus ', [CAREER, old], old.id)).toEqual({ ok: true, name: 'No focus' });
    expect(checkFocusName('Job search', [JOB, twin], twin.id)).toEqual({ ok: true, name: 'Job search' });
    expect(checkFocusName('no focus', [CAREER, old], CAREER.id)).toEqual({ ok: false, reason: 'no-focus' });
    expect(checkFocusName('All', [CAREER, old], old.id)).toEqual({ ok: false, reason: 'all' });
  });

  it('checks one name on its own for the server', () => {
    expect(isFocusName('Career Capital')).toBe(true);
    expect(isFocusName('No focus')).toBe(true); // refused on the page only
    expect(isFocusName('All')).toBe(false);
    expect(isFocusName('A.l.l')).toBe(false);
    expect(isFocusName('...')).toBe(false);
    expect(isFocusName('x'.repeat(31))).toBe(false);
  });
});

describe('Ticks', () => {
  const views: FocusView[] = [ALL_VIEW, { kind: 'focus', focusId: CAREER.id }, { kind: 'focus', focusId: JOB.id }, NO_FOCUS_VIEW];

  it('a question shows in All and in its focuses, or in No focus', () => {
    const [ticked, free] = withTicks(questions, 'whatWentWell', [CAREER.id, CAREER.id]);
    expect(ticked.focuses).toEqual([CAREER.id]);
    expect(views.map(view => isShownIn(ticked, view))).toEqual([true, true, false, false]);
    expect(views.map(view => isShownIn(free, view))).toEqual([true, false, false, true]);
  });

  it('each view has a name', () => {
    expect(views.map(view => viewName(view, [CAREER, JOB]))).toEqual(['All', 'Career Capital', 'Job search', 'No focus']);
  });

  it('Time Journaling does not count as a question without a focus', () => {
    const allTicked = questions.map(q => (q.id === 'timeJournaling' ? q : { ...q, focuses: [CAREER.id] }));
    expect(hasQuestionWithoutFocus(allTicked)).toBe(false);
    expect(hasQuestionWithoutFocus(withTicks(allTicked, 'nextStep', []))).toBe(true);
  });

  it('a new Own Question can start in a focus; kept ones keep theirs', () => {
    const list = withOwnQuestionIds(withTicks(questions, 'customField_1', [JOB.id]), ['customField_1', 'customField_2'], [CAREER.id]);
    expect(ticksOf(list, 'customField_1')).toEqual([JOB.id]);
    expect(ticksOf(list, 'customField_2')).toEqual([CAREER.id]);
  });

  it('drops ticks of a focus that does not exist', () => {
    const list = withTicks(questions, 'whatWentWell', ['focus_gone', JOB.id]);
    expect(ticksOf(withoutUnknownFocuses({ questions: list, focuses: [JOB] }).questions, 'whatWentWell')).toEqual([JOB.id]);
  });

  it('stored focuses win over the ones sent with a save', () => {
    const stored = withTicks(questions, 'whatWentWell', [JOB.id]);
    expect(keepFocuses(withTicks(questions, 'nextStep', ['focus_9']), stored)).toEqual(stored);
  });
});

describe('Focus changes', () => {
  it('name the template questions the user removed, and no others', () => {
    const template = { id: 'customField_template_careerCapital_1', title: 'T', isDefault: false, order: 9, focuses: [CAREER.id] };
    const loaded = { questions: [...questions, template], focuses: [CAREER] };
    expect(focusChanges(loaded, { ...loaded, questions })).toEqual({ put: [], ticks: {}, removedQuestions: [template.id] });
    expect(focusChanges(loaded, { ...loaded, questions: loaded.questions.filter(q => q.id !== 'customField_1') })).toBeNull();
    expect(focusChanges({ ...loaded, questions }, loaded)).not.toHaveProperty('removedQuestions');
  });

  const base: QuestionsAndFocuses = { questions: withTicks(questions, 'whatWentWell', [CAREER.id]), focuses: [CAREER] };

  it('finds only what the user changed', () => {
    expect(focusChanges(base, { ...base, questions: withTitle(base.questions, 'nextStep', 'Next?') })).toBeNull();
    expect(focusChanges(base, { questions: withTicks(base.questions, 'nextStep', [JOB.id]), focuses: [CAREER, JOB] })).toEqual({
      put: [JOB],
      ticks: { nextStep: [JOB.id] },
    });
  });

  it('a deliberate untick is a change', () => {
    const changes = focusChanges(base, { ...base, questions: withTicks(base.questions, 'whatWentWell', []) });
    expect(changes).toEqual({ put: [], ticks: { whatWentWell: [] } });
    expect(ticksOf(applyFocusChanges(base, questions, changes).questions, 'whatWentWell')).toEqual([]);
  });

  it("two devices keep each other's focuses", () => {
    const here = focusChanges(base, { questions: withTicks(base.questions, 'nextStep', [JOB.id]), focuses: [CAREER, JOB] });
    const other: Focus = { id: 'focus_3', name: 'Leadership' };
    const stored = { questions: withTicks(base.questions, 'whatILearned', [other.id]), focuses: [CAREER, other] };

    const result = applyFocusChanges(stored, base.questions, here);

    expect(result.focuses).toEqual([CAREER, other, JOB]);
    expect(ticksOf(result.questions, 'whatWentWell')).toEqual([CAREER.id]);
    expect(ticksOf(result.questions, 'whatILearned')).toEqual([other.id]);
    expect(ticksOf(result.questions, 'nextStep')).toEqual([JOB.id]);
  });

  it('the same id again is a rename, not a second focus, and ticks of unknown focuses are dropped', () => {
    const result = applyFocusChanges(base, base.questions, {
      put: [{ id: CAREER.id, name: 'Career' }],
      ticks: { nextStep: ['focus_9'], constructor: [CAREER.id] } as unknown as Record<string, string[]>,
    });
    expect(result.focuses).toEqual([{ id: CAREER.id, name: 'Career' }]);
    expect(ticksOf(result.questions, 'nextStep')).toEqual([]);
  });

  describe('renames and deletes', () => {
    const both: QuestionsAndFocuses = {
      questions: withTicks(withTicks(questions, 'whatWentWell', [CAREER.id, JOB.id]), 'nextStep', [JOB.id]),
      focuses: [CAREER, JOB],
    };

    it('Renaming a focus keeps its questions', () => {
      const renamed = { ...both, focuses: [CAREER, { ...JOB, name: 'New job' }] };
      const changes = focusChanges(both, renamed);
      expect(changes).toEqual({ put: [], ticks: {}, renamedFocuses: [{ id: JOB.id, name: 'New job' }] });
      expect(applyFocusChanges(both, both.questions, changes)).toEqual(renamed);
    });

    it('Deleting a focus keeps all questions', () => {
      const without = withoutFocus(both, JOB.id);
      expect(without.focuses).toEqual([CAREER]);
      expect(without.questions.map(q => q.id)).toEqual(questions.map(q => q.id));
      expect(ticksOf(without.questions, 'whatWentWell')).toEqual([CAREER.id]);
      expect(ticksOf(without.questions, 'nextStep')).toEqual([]);
      expect(applyFocusChanges(both, both.questions, focusChanges(both, without))).toEqual(without);
    });

    it("a delete sends no tick lists, so another device's new tick stays", () => {
      const changes = focusChanges(both, withoutFocus(both, JOB.id));
      expect(changes).toEqual({ put: [], ticks: {}, removedFocuses: [JOB.id] });
      const elsewhere = { ...both, questions: withTicks(both.questions, 'nextStep', [JOB.id, CAREER.id]) };
      expect(ticksOf(applyFocusChanges(elsewhere, both.questions, changes).questions, 'nextStep')).toEqual([CAREER.id]);
    });

    it('a rename, a tick or a whole old list never brings a deleted focus back', () => {
      const stored = withoutFocus(both, JOB.id);
      const old = { questions: withTicks(both.questions, 'whatILearned', [JOB.id]), focuses: [CAREER, { ...JOB, name: 'New job' }] };
      expect(applyFocusChanges(stored, old.questions, focusChanges(both, old))).toEqual(stored);
    });

    describe('with unused template questions', () => {
      const T1 = 'customField_template_careerCapital_1';
      const template = (focuses: string[], title = 'T'): Question => ({ id: T1, title, isDefault: false, order: 9, focuses });
      const loaded = { questions: [...both.questions, template([JOB.id])], focuses: [CAREER, JOB] };
      const without = withoutFocus(both, JOB.id);
      const changes = focusChanges(loaded, without);

      it('names them apart, with the title they had', () => {
        expect(changes).toEqual({ put: [], ticks: {}, removedFocuses: [JOB.id], unusedQuestions: [{ id: T1, title: 'T' }] });
        expect(applyFocusChanges(loaded, without.questions, changes)).toEqual(without);
      });

      it.each([
        ['renamed', template([JOB.id], 'Mine?'), []],
        ['put in another focus', template([JOB.id, CAREER.id]), [CAREER.id]],
      ])('A ready-made question that was renamed, has text or is in another focus stays (%s on another device)', (_case, elsewhere, ticks) => {
        const stored = { ...loaded, questions: [...both.questions, elsewhere] };
        const result = applyFocusChanges(stored, without.questions, changes);
        expect(result.focuses).toEqual([CAREER]);
        expect(result.questions.find(q => q.id === T1)).toMatchObject({ title: elsewhere.title, focuses: ticks });
      });
    });

    it('makes room for a new focus in the same save', () => {
      const many = Array.from({ length: MAX_FOCUSES }, (_, i) => ({ id: `focus_x${i}`, name: `Focus ${i}` }));
      const full = { questions, focuses: many };
      const next = { questions, focuses: [...many.slice(1), JOB] };
      expect(applyFocusChanges(full, questions, focusChanges(full, next))).toEqual(next);
    });
  });

  it('never stores more than 100 focuses', () => {
    const many = Array.from({ length: MAX_FOCUSES }, (_, i) => ({ id: `focus_${i}`, name: `Focus ${i}` }));
    expect(applyFocusChanges({ questions, focuses: many }, questions, { put: [{ id: 'focus_x', name: 'More' }], ticks: {} }).focuses).toEqual(many);
  });
});
