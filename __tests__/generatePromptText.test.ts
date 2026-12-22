import { generatePromptText } from '../app/utils/generatePromptText';
import { JournalEntries } from '../app/types';
import { defaultPromptTemplate } from '../app/lib/promptTemplate';
import { PromptTooLongError } from '../modules/posts/domain/postPrompt';

describe('generatePromptText', () => {
  it('should include the journal entries in the prompt', () => {
    const entries: JournalEntries = {
      whatWentWell: 'I successfully completed a major project.',
      whatILearned: 'I learned the importance of clear communication.',
      whatWouldDoDifferently: 'I would delegate more tasks to my team.',
      nextStep: 'I will work on the core feature of my app.',
    };

    const prompt = generatePromptText(entries);

    expect(prompt).toContain('I successfully completed a major project.');
    expect(prompt).toContain('I learned the importance of clear communication.');
    expect(prompt).toContain('I would delegate more tasks to my team.');
    expect(prompt).toContain('I will work on the core feature of my app.');
  });

  it('should include key instructions in the prompt', () => {
    const entries: JournalEntries = {
      whatWentWell: 'A test entry.',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
    };

    const prompt = generatePromptText(entries);

    expect(prompt).toContain('end the post with 3-5 relevant and popular hashtags');
  });

  it('should throw an error for empty journal entries', () => {
    const entries: JournalEntries = {
      whatWentWell: '',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
    };

    expect(() => generatePromptText(entries, { type: '', specifics: '' })).toThrow(
      'Please fill out at least one journal entry to generate a prompt.'
    );
  });

  it('should handle special characters in the prompt', () => {
    const entries: JournalEntries = {
      whatWentWell: 'Project with @user & special chars like !@#$%^&*()_+',
      whatILearned: 'Learned about <script>alert("XSS")</script> vulnerabilities.',
      whatWouldDoDifferently: 'Use more emojis 😊👍🎉.',
      nextStep: 'Achieved 100% test coverage.',
    };

    const prompt = generatePromptText(entries);

    expect(prompt).toContain('Project with @user & special chars like !@#$%^&*()_+');
    expect(prompt).toContain('Learned about <script>alert("XSS")</script> vulnerabilities.');
    expect(prompt).toContain('Use more emojis 😊👍🎉.');
    expect(prompt).toContain('Achieved 100% test coverage.');
  });

  it('Placeholders are filled', () => {
    const entries: JournalEntries = {
      whatWentWell: 'Shipped the fix',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: 'Write tests',
      userGoal: 'Find a job',
    };
    const template = 'ENTRIES[{{journalEntries}}] GOAL[{{goalSection}}] WELL[{{whatWentWell}}]';

    const prompt = generatePromptText(entries, {}, template);

    expect(prompt).toBe(
      'ENTRIES[What went well today?: Shipped the fix\n\nWhat’s my next step?: Write tests] ' +
        "GOAL[\n\nUser's Goal for this post: Find a job. Please tailor the tone and content of the LinkedIn post to align with this goal, making it relevant and appealing to an audience that can help achieve it.] " +
        'WELL[Shipped the fix]'
    );
  });

  it('The goal shapes the Post Prompt', () => {
    const entries: JournalEntries = {
      whatWentWell: 'Shipped the fix',
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
      userGoal: 'Find a full-stack position',
    };

    expect(generatePromptText(entries)).toContain("User's Goal for this post: Find a full-stack position.");
    expect(generatePromptText({ ...entries, userGoal: '' })).not.toContain("User's Goal for this post");
  });

  describe('placeholders are filled once, in the template only (US051)', () => {
    const answers = (text: string, more: Partial<JournalEntries> = {}): JournalEntries => ({
      whatWentWell: text,
      whatILearned: '',
      whatWouldDoDifferently: '',
      nextStep: '',
      ...more,
    });

    it('the default template gets every answer, the goal and nothing else', () => {
      const prompt = generatePromptText(
        answers('Fixed the bug', {
          timeJournaling: '9:00am - 10:00am deep work',
          customField_1: 'Ran 5k',
          customField_1_title: 'Exercise?',
          userGoal: 'Find a job',
        }),
        { whatWentWell: 'Wins' }
      );
      const [start, end] = defaultPromptTemplate.split('{{journalEntries}}\n{{goalSection}}');
      expect(prompt).toBe(
        `${start}Wins: Fixed the bug\n\nTime Journaling: 9:00am - 10:00am deep work\n\nExercise?: Ran 5k\n` +
          "\n\nUser's Goal for this post: Find a job. Please tailor the tone and content of the LinkedIn post to align with this goal, making it relevant and appealing to an audience that can help achieve it." +
          end
      );
    });

    it('placeholders inside answers, titles and the goal stay as plain text', () => {
      const prompt = generatePromptText(
        answers('I typed {{nextStep}}', { nextStep: 'SECRET', userGoal: 'Learn {{whatWentWell}} and {{goalSection}}' }),
        { whatWentWell: 'Title {{nextStep}}' },
        '{{whatWentWell}} | {{journalEntries}} | {{goalSection}}'
      );
      expect(prompt).toContain('I typed {{nextStep}} | Title {{nextStep}}: I typed {{nextStep}}\n\n');
      expect(prompt).toContain('this post: Learn {{whatWentWell}} and {{goalSection}}.');
      expect(prompt.split('SECRET')).toHaveLength(2); // only its own answer in {{journalEntries}}
    });

    it('a placeholder in the template that no answer fills stays as written', () => {
      expect(generatePromptText(answers('Win'), {}, '{{unknown}} {{userGoal}} {{{whatWentWell}}} [{{nextStep}}] {{')).toBe(
        '{{unknown}} {{userGoal}} {Win} [] {{'
      );
    });

    it('dollar signs in answers arrive as they were typed', () => {
      const text = "Saved $$ and $& and $1 and $` and $'";
      expect(generatePromptText(answers(text), { whatWentWell: 'Win' }, '{{journalEntries}}|{{whatWentWell}}')).toBe(
        `Win: ${text}|${text}`
      );
    });

    it('chained placeholders in answers do not multiply the text', () => {
      const chain = answers('');
      for (let i = 0; i < 20; i += 1) chain[`f${i}`] = `{{f${i + 1}}}{{f${i + 1}}}`;
      chain.f20 = 'x'.repeat(100);
      expect(generatePromptText(chain, {}, '{{f0}}')).toBe('{{f1}}{{f1}}');
      expect(generatePromptText(chain, {}, '{{journalEntries}}').length).toBeLessThan(1000);
    });

    it('a repeated {{journalEntries}} stops building at the limit', () => {
      const entry = answers('a'.repeat(25_000));
      let error: unknown;
      try {
        generatePromptText(entry, {}, '{{journalEntries}}'.repeat(1_600), 30_000);
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(PromptTooLongError);
      expect((error as PromptTooLongError).builtChars).toBeGreaterThan(25_000);
      expect((error as PromptTooLongError).builtChars).toBeLessThanOrEqual(30_000);
    });

    it('the limit itself still fits, and the text after the last placeholder counts too', () => {
      const entry = answers('abc');
      expect(generatePromptText(entry, {}, '{{whatWentWell}}12345', 8)).toBe('abc12345');
      expect(() => generatePromptText(entry, {}, '{{whatWentWell}}123456', 8)).toThrow(PromptTooLongError);
    });

    it('the entry focus never reaches the prompt, even through {{focus}}', () => {
      const entry = { ...answers('Shipped it'), focus: 'Career Capital' };
      expect(generatePromptText(entry, {}, '{{journalEntries}} {{focus}}')).toBe(generatePromptText(answers('Shipped it'), {}, '{{journalEntries}} {{focus}}'));
      expect(generatePromptText(entry, {}, '{{journalEntries}} {{focus}}')).not.toContain('Career Capital');
    });

    it('without a limit a long prompt is complete', () => {
      const long = 'a'.repeat(100_000);
      expect(generatePromptText(answers(long), {}, '{{whatWentWell}}')).toBe(long);
    });
  });
});
