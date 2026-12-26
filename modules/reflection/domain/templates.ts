// Reflection domain: the Templates, ready-made Focuses with their questions. No React, Next, Prisma or browser
// APIs here. Runtime imports are relative `.ts` paths only, like in focus.ts.
import { MAX_FOCUSES, sameFocusName, TEMPLATE_FOCUS_PREFIX, type Focus, type QuestionsAndFocuses } from './focus.ts';
import { MAX_QUESTIONS, sameQuestionTitle, TEMPLATE_QUESTION_PREFIX, type Question } from './question.ts';

/** A ready-made Focus with its questions, given to every user once. */
export type Template = { id: string; name: string; questions: string[] };

/**
 * In the order they are listed. The ids, and each question's number, are permanent: Answers and ticks are stored
 * under them. Changing the wording is fine and reaches only users who don't have the Template yet; never
 * reorder, insert or remove a question.
 */
export const TEMPLATES: Template[] = [
  {
    id: 'careerCapital',
    name: 'Career Capital',
    questions: [
      'What skill did I practise today?',
      'What did I finish that I could show someone?',
      'What problem did I solve, and how?',
      'What do I want to do better tomorrow?',
    ],
  },
  {
    id: 'jobSearch',
    name: 'Job search',
    questions: [
      'What did I do today to get closer to a job?',
      'Who did I talk to, and what did I learn?',
      'What went well or badly in an application or interview?',
      'What is my next step, and when will I do it?',
    ],
  },
  {
    id: 'careerChange',
    name: 'Career change',
    questions: [
      'What did I learn about the field I want to move into?',
      'Which of my skills would help me there?',
      'What did I try today to test this move?',
      'What is holding me back, and what is one small step?',
    ],
  },
  {
    id: 'tiredOfMyField',
    name: 'Tired of my field',
    questions: [
      'What drained me at work today?',
      'What gave me energy, even a little?',
      'What would have to change for me to want to stay?',
      'What else made me curious today?',
    ],
  },
  {
    id: 'buildingAFeature',
    name: 'Building a feature',
    questions: [
      'What did I build or change today, and which user problem does it solve?',
      'What feature did I leave out or remove, and why?',
      'What did I change in the data model or API, and what problem forced it?',
      'What did I set up in AWS or Docker, and what problem did it solve?',
    ],
  },
  {
    id: 'fixingABug',
    name: 'Fixing a bug',
    questions: [
      'What was broken when I arrived, and how did I make it work again?',
      'Which scheduled job failed silently? How did I find out, and what would catch it next time?',
      'What made a query or batch job slow, and what did I change?',
      'Which React or Next.js bug did I fix, and what was the real cause?',
      'What broke after I deployed, and what check did I add afterward?',
    ],
  },
  {
    id: 'workingWithAI',
    name: 'Working with AI',
    questions: [
      'What did AI-written code get wrong, and how did I catch it?',
      'Which rule, test or instruction did I give an AI tool to stop a repeated mistake?',
      'Which piece of AI-written code did I read line by line, and what did I change?',
      'How did I check that an AI answer was good enough to show a user?',
    ],
  },
  {
    id: 'workingWithUsers',
    name: 'Working with users',
    questions: [
      'What did a real user say or do that changed what I built?',
      'Which vague request did I turn into something small I could build? What did I ask first?',
      'When did I say no to a request, and what smaller version did I offer?',
    ],
  },
  {
    id: 'understandingOldCode',
    name: 'Understanding old code',
    questions: [
      'What old behavior looked like a bug but people depended on it? What did I decide?',
      "What did someone who knew the old system tell me that the code didn't show?",
      'What did I decide not to touch in old code, and why?',
      'How did I work out what undocumented code was meant to do?',
    ],
  },
  {
    id: 'fixingWrongData',
    name: 'Fixing wrong data',
    questions: [
      'Which old query or script did I read and find to be wrong or incomplete? Who was affected?',
      'Which records did a report or alert silently skip? How did I notice?',
      'When two tables disagreed, how did I find the differences and decide which was right?',
      'How did I make a script change only the rows that needed changing? Why did it matter?',
      'What data did I clean up, and how did I make sure nothing important was lost?',
    ],
  },
  {
    id: 'makingWorkSafer',
    name: 'Making work safer',
    questions: [
      'What did I automate that people used to check by hand?',
      "Which rule did I move from people's heads into code or the database?",
      'What did an auditor need to see, and how did I make it easy to prove?',
      'How did I stop one person from making a risky change alone?',
      'What private data does my app handle, and how did I keep it out of the wrong place?',
    ],
  },
  {
    id: 'planningAnUpgrade',
    name: 'Planning an upgrade',
    questions: [
      'How did I find code that would break on the new version before it broke?',
      'What did I test first in a migration, and why that before everything else?',
      'How was a migration split into steps, and what risk did that order reduce?',
      'What hidden dependency did I discover, and how did it change the plan?',
      'What would have happened if the upgrade failed in production? What was the way back?',
    ],
  },
  {
    id: 'checkingAnUpgrade',
    name: 'Checking an upgrade',
    questions: [
      'What behaved differently after an upgrade even though no error appeared? How did I find it?',
      'Which test failed after an upgrade? What was the cause, and what did I do next?',
      'What worked in one environment but failed in another? What was different?',
      'Which connection, driver or setting broke between versions? How did I track it down?',
      'How did I prove the new system gave the same results as the old one?',
    ],
  },
];

export const templateFocusId = (template: Template) => `${TEMPLATE_FOCUS_PREFIX}${template.id}`;
const templateQuestionId = (template: Template, index: number) => `${TEMPLATE_QUESTION_PREFIX}${template.id}_${index + 1}`;

/**
 * Adds every Template once. What the user has stays as it is: a Focus with the same name gets the questions, a
 * question with the same title is not copied. A Template that doesn't fit the limits is skipped whole. Running
 * it again after a half-finished write makes no doubles.
 */
export function addTemplates(data: QuestionsAndFocuses): QuestionsAndFocuses {
  let { questions, focuses } = data;
  for (const template of TEMPLATES) {
    const known = focuses.find(focus => focus.id === templateFocusId(template)) ?? focuses.find(focus => sameFocusName(focus.name, template.name));
    const focus: Focus = known ?? { id: templateFocusId(template), name: template.name };
    const all = template.questions.map((title, index) => ({ id: templateQuestionId(template, index), title }));
    const stored = new Set(questions.map(question => question.id));
    const missing = all.filter(({ id, title }) => !stored.has(id) && !questions.some(question => sameQuestionTitle(question.title, title)));
    if ((!known && focuses.length >= MAX_FOCUSES) || questions.length + missing.length > MAX_QUESTIONS) continue;

    const ids = new Set(all.map(({ id }) => id));
    const kept = questions.map(question =>
      ids.has(question.id) && !question.focuses.includes(focus.id) ? { ...question, focuses: [...question.focuses, focus.id] } : question
    );
    const last = questions.reduce((max, question) => Math.max(max, question.order), -1);
    const added = missing.map<Question>(({ id, title }, index) => ({ id, title, isDefault: false, order: last + 1 + index, focuses: [focus.id] }));
    questions = [...kept, ...added];
    if (!known) focuses = [...focuses, focus];
  }
  return { questions, focuses };
}

/**
 * The ids of the questions that go with this Focus when it is deleted: only a ready-made one has them. Each still
 * has exactly the Template's text and is in no other Focus. The caller keeps the ones with typed text.
 */
export function unusedTemplateQuestions(questions: Question[], focusId: string): string[] {
  const template = TEMPLATES.find(template => templateFocusId(template) === focusId);
  const texts = new Map(template?.questions.map((title, index) => [templateQuestionId(template, index), title]));
  return questions
    .filter(({ id, title, focuses }) => texts.get(id) === title && focuses.length === 1 && focuses[0] === focusId)
    .map(question => question.id);
}

/** The Focus jourIn opens in until the user chooses a view: Career Capital, also when it is the user's own. */
export function startFocus(focuses: Focus[]): Focus | undefined {
  const [careerCapital] = TEMPLATES;
  return focuses.find(focus => focus.id === templateFocusId(careerCapital)) ?? focuses.find(focus => sameFocusName(focus.name, careerCapital.name));
}
