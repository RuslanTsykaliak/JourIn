// US054: the guest-to-account merge rule for questions, as a pure function (not wired into login yet).
import {
  addGuestQuestions,
  questionsFromLegacy,
  toCustomTitles,
  withTitle,
} from '@/modules/reflection/domain/question';

const server = questionsFromLegacy(
  { whatWentWell: 'Server wins', customField_s1_title: 'Exercise?' },
  ['customField_s1']
);

describe('addGuestQuestions', () => {
  it('Login merge still adds only new guest questions', () => {
    const guest = withTitle(
      questionsFromLegacy(
        {
          whatWentWell: 'Guest renamed default',
          customField_g1_title: 'Reading?',
          customField_g2_title: '  exercise?  ',
          customField_s1_title: 'Same id, other title',
          customField_g3_title: 'Gratitude',
          customField_g4_title: 'READING?',
        },
        ['customField_g1', 'customField_g2', 'customField_s1', 'customField_g3', 'customField_g4']
      ),
      'nextStep',
      'A default the server does not have'
    );

    const merged = addGuestQuestions(server, guest);

    // The server list first, unchanged.
    expect(merged.slice(0, server.length)).toEqual(server);
    // Then only new guest Own Questions, in guest order, at the end.
    expect(merged.slice(server.length).map(q => [q.id, q.title, q.order])).toEqual([
      ['customField_g1', 'Reading?', 6],
      ['customField_g3', 'Gratitude', 7],
    ]);
    // Default Questions are never imported: the server titles stay.
    expect(toCustomTitles(merged).whatWentWell).toBe('Server wins');
    expect(toCustomTitles(merged).nextStep).toBe(server[3].title);
    expect(merged.filter(q => q.isDefault)).toHaveLength(5);
  });

  it("The merge rule does not copy a guest's template focuses or questions", () => {
    const id = 'customField_template_careerCapital_1';
    const guest = withTitle(questionsFromLegacy({ customField_g1_title: 'Reading?' }, [id, 'customField_g1']), `${id}_title`, 'Renamed by the guest');
    expect(addGuestQuestions(server, guest).slice(server.length).map(q => q.id)).toEqual(['customField_g1']);
  });

  it('never imports a Default Question, even one missing from the server list', () => {
    const partial = server.filter(q => q.id !== 'timeJournaling');
    const guest = questionsFromLegacy({ timeJournaling: 'Guest timeline' }, []);

    expect(addGuestQuestions(partial, guest)).toEqual(partial);
  });

  it('adds nothing when the guest has only default questions', () => {
    expect(addGuestQuestions(server, questionsFromLegacy({ whatWentWell: 'Guest' }, []))).toEqual(server);
  });

  it('never changes the lists it is given', () => {
    const guest = questionsFromLegacy({ customField_g1_title: 'Reading?' }, ['customField_g1']);
    const before = JSON.stringify([server, guest]);

    addGuestQuestions(server, guest);

    expect(JSON.stringify([server, guest])).toBe(before);
  });
});
