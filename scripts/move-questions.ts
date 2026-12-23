// US054: move every user's questions from User.customTitles/additionalFields into User.questions.
//
//   node --env-file=.env scripts/move-questions.ts           1. dry run: reads and counts, writes nothing
//   node --env-file=.env scripts/move-questions.ts --apply   2. moves the users who have no questions yet
// There is no undo option (removed in US055): it would erase which questions belong to which focus.
//
// Node 24 runs this TypeScript file natively (no extra dependency). The database is the one in DATABASE_URL,
// passed on purpose with `--env-file=.env`. Without it the script stops before connecting.
// Run it on DEV first; PROD only with the founder's go-ahead. It prints the database host only, never the URL
// or credentials.
import { prismaQuestionStore } from '../modules/reflection/adapters/prismaQuestionStore.ts';
import { moveQuestions } from '../modules/reflection/application/moveQuestions.ts';
import type { QuestionStore } from '../modules/reflection/ports/QuestionStore.ts';

type Mode = 'dry-run' | 'apply';

const COMMAND = 'node --env-file=.env scripts/move-questions.ts';
const USAGE = [
  `Usage: ${COMMAND} [--apply]`,
  `  1. ${COMMAND}            dry run: counts, writes nothing`,
  `  2. ${COMMAND} --apply    moves the users who have no questions yet`,
].join('\n');
const NO_DATABASE_URL = `DATABASE_URL is not set. Run: ${COMMAND} [--apply]`;

function modeOf(args: string[]): Mode | null {
  if (args.length === 0) return 'dry-run';
  return args.length === 1 && args[0] === '--apply' ? 'apply' : null;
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
  // Checked before the Prisma client is imported: importing it loads .env into process.env by itself.
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(NO_DATABASE_URL);
    return 1;
  }
  console.log(`Database host: ${databaseHost(databaseUrl)}`);
  console.log(`Mode: ${mode}`);

  // Never a static import: that would run before the check above.
  const { default: prismaClientModule } = await import('../app/generated/prisma/index.js');
  const prisma = new prismaClientModule.PrismaClient();
  try {
    const store = prismaQuestionStore(prisma);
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
