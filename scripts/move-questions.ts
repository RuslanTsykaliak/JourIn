// US054: move every user's questions from User.customTitles/additionalFields into User.questions.
//
//   node --env-file=.env scripts/move-questions.ts           1. dry run: reads and counts, writes nothing
//   node --env-file=.env scripts/move-questions.ts --apply   2. moves the users who have no questions yet
//   node --env-file=.env scripts/move-questions.ts --undo    empties User.questions again (the app then reads the old fields)
//
// Node 24 runs this TypeScript file natively (no extra dependency). Plain `node` does not load the env file,
// so pass `--env-file=.env`: the database is the one in DATABASE_URL. Without it the script stops before
// connecting. Run it on DEV first; PROD only with the founder's go-ahead. It prints the database host only,
// never the URL or credentials.
import prismaClientModule from '../app/generated/prisma/index.js';
import { prismaQuestionStore } from '../modules/reflection/adapters/prismaQuestionStore.ts';
import { moveQuestions } from '../modules/reflection/application/moveQuestions.ts';
import type { QuestionStore } from '../modules/reflection/ports/QuestionStore.ts';

const { PrismaClient } = prismaClientModule;

type Mode = 'dry-run' | 'apply' | 'undo';

const COMMAND = 'node --env-file=.env scripts/move-questions.ts';
const USAGE = [
  `Usage: ${COMMAND} [--apply | --undo]`,
  `  1. ${COMMAND}            dry run: counts, writes nothing`,
  `  2. ${COMMAND} --apply    moves the users who have no questions yet`,
  `     ${COMMAND} --undo     empties User.questions again`,
].join('\n');
const NO_DATABASE_URL = `DATABASE_URL is not set. Run: ${COMMAND} [--apply|--undo]`;

function modeOf(args: string[]): Mode | null {
  const known = ['--apply', '--undo'];
  if (args.some(arg => !known.includes(arg)) || args.length > 1) return null;
  if (args[0] === '--apply') return 'apply';
  if (args[0] === '--undo') return 'undo';
  return 'dry-run';
}

/** The host part of the database URL: no user, password, path or options. */
function databaseHost(url: string): string {
  try {
    return new URL(url).host || '(unknown host)';
  } catch {
    return '(unknown host)';
  }
}

async function main(args: string[]): Promise<number> {
  const mode = modeOf(args);
  if (!mode) {
    console.log(USAGE);
    return 2;
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    // Stop before Prisma: plain `node` does not load the env file.
    console.error(NO_DATABASE_URL);
    return 1;
  }
  console.log(`Database host: ${databaseHost(databaseUrl)}`);
  console.log(`Mode: ${mode}`);

  const prisma = new PrismaClient();
  try {
    const store = prismaQuestionStore(prisma);
    if (mode === 'undo') {
      console.log(`Undo: emptied the questions of ${await store.undoAll()} users.`);
      return 0;
    }
    // A dry run goes through the same steps, but its "write" only counts.
    const target: Pick<QuestionStore, 'users' | 'moveUser'> =
      mode === 'apply' ? store : { users: () => store.users(), moveUser: async () => true };
    await moveQuestions(target, line => console.log(line));
    if (mode === 'dry-run') console.log('Dry run: nothing was written. Run with --apply to move.');
    return 0;
  } catch (error) {
    console.error('The move stopped:', error instanceof Error ? error.message : String(error));
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

process.exitCode = await main(process.argv.slice(2));
