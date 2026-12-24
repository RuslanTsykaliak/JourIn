// US055: the guest-to-account merge rule for focuses, as a pure function (not wired into login yet).
import { addGuestFocuses, MAX_FOCUSES, withTicks, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import { addTemplates } from '@/modules/reflection/domain/templates';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';

const server: QuestionsAndFocuses = {
  questions: withTicks(questionsFromLegacy({ customField_s1_title: 'Exercise?' }, ['customField_s1']), 'nextStep', ['focus_s1']),
  focuses: [{ id: 'focus_s1', name: 'Job search' }],
};

describe('addGuestFocuses', () => {
  it('The merge rule adds guest focuses without changing server focuses', () => {
    let questions = questionsFromLegacy(
      { customField_g1_title: 'Who did I write to?', customField_g2_title: 'exercise?' },
      ['customField_g1', 'customField_g2']
    );
    questions = withTicks(questions, 'customField_g1', ['focus_g1', 'focus_g2', 'focus_gone']);
    questions = withTicks(questions, 'customField_g2', ['focus_g2']);
    questions = withTicks(questions, 'whatWentWell', ['focus_g2']);
    const guest: QuestionsAndFocuses = {
      questions,
      focuses: [{ id: 'focus_g1', name: ' JOB  search' }, { id: 'focus_g2', name: 'Career Capital' }],
    };
    const before = JSON.stringify([server, guest]);

    const merged = addGuestFocuses(server, guest);

    expect(merged.focuses).toEqual([...server.focuses, { id: 'focus_g2', name: 'Career Capital' }]);
    // Server questions, ticks included, are unchanged; only the new question comes, with its ticks on the known ids.
    expect(merged.questions.slice(0, server.questions.length)).toEqual(server.questions);
    expect(merged.questions.slice(server.questions.length).map(q => [q.id, q.focuses])).toEqual([
      ['customField_g1', ['focus_s1', 'focus_g2']],
    ]);
    expect(JSON.stringify([server, guest])).toBe(before);
    // Running it again adds nothing.
    expect(addGuestFocuses(merged, guest)).toEqual(merged);
  });

  it("The merge rule does not copy a guest's template focuses or questions", () => {
    const own = questionsFromLegacy({ customField_g1_title: 'Reading?' }, ['customField_g1']);
    const guest = addTemplates({ questions: own, focuses: [] });
    const [careerCapital, jobSearch] = guest.focuses;
    // Renamed, and one Own Question is in two template focuses.
    guest.focuses = guest.focuses.map(focus => (focus.id === careerCapital.id ? { ...focus, name: 'My career' } : focus));
    guest.questions = withTicks(guest.questions, 'customField_g1', [careerCapital.id, jobSearch.id]);

    const merged = addGuestFocuses(server, guest);

    expect(merged.focuses).toEqual(server.focuses);
    expect(merged.questions.slice(0, server.questions.length)).toEqual(server.questions);
    // The Own Question comes, with only the tick of a focus the account has (here by name: Job search).
    expect(merged.questions.slice(server.questions.length).map(q => [q.id, q.focuses])).toEqual([['customField_g1', ['focus_s1']]]);
    // An account with the same template focus keeps both ticks.
    const account = addTemplates({ questions: questionsFromLegacy(null, null), focuses: [] });
    expect(addGuestFocuses(account, guest).questions.at(-1)?.focuses).toEqual([careerCapital.id, jobSearch.id]);
    expect(addGuestFocuses(account, guest).focuses).toEqual(account.focuses);
  });

  it('compares names ignoring dots too, and a name of only dots matches nothing', () => {
    const questions = questionsFromLegacy(null, null);
    const merged = addGuestFocuses(
      { questions, focuses: [{ id: 'focus_s1', name: 'Job search' }, { id: 'focus_s2', name: '..' }] },
      { questions, focuses: [{ id: 'focus_g1', name: 'job.search' }, { id: 'focus_g2', name: '...' }] }
    );
    expect(merged.focuses.map(focus => focus.id)).toEqual(['focus_s1', 'focus_s2', 'focus_g2']);
  });

  it('stops at 100 focuses, and such a question has no focus', () => {
    const full = { ...server, focuses: Array.from({ length: MAX_FOCUSES }, (_, i) => ({ id: `focus_${i}`, name: `Focus ${i}` })) };
    const guest: QuestionsAndFocuses = {
      questions: withTicks(questionsFromLegacy({ customField_g1_title: 'New one' }, ['customField_g1']), 'customField_g1', ['focus_g1']),
      focuses: [{ id: 'focus_g1', name: 'Leadership' }],
    };
    const merged = addGuestFocuses(full, guest);
    expect(merged.focuses).toEqual(full.focuses);
    expect(merged.questions.at(-1)).toMatchObject({ id: 'customField_g1', focuses: [] });
  });
});
