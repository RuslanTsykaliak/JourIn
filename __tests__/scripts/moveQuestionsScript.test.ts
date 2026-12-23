/** @jest-environment node */
// US055: the move script may connect only when DATABASE_URL was passed on purpose.
// It runs in a copy in a temporary folder, with a dummy .env and an address where nothing listens, so no real
// .env or database can be reached. Copied, never linked: Node would follow a link back to this folder.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const REPO = path.resolve(__dirname, '../..');
const DUMMY_URL = 'mongodb://127.0.0.1:1/test?serverSelectionTimeoutMS=300&connectTimeoutMS=300';
let folder: string;

jest.setTimeout(60_000); // copies the client and starts Node

function run(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, {
    cwd: folder,
    encoding: 'utf8',
    timeout: 20_000,
    // Nothing else from this process: next/jest loads the project's env files into it.
    env: { PATH: process.env.PATH, NODE_NO_WARNINGS: '1' } as unknown as NodeJS.ProcessEnv,
  });
  return { status, stdout, stderr };
}

describe('move-questions script', () => {
  beforeAll(() => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'jourin-move-')));
    if (folder.startsWith(REPO)) throw new Error('The copy must be outside the project');
    mkdirSync(path.join(folder, 'scripts'));
    cpSync(path.join(REPO, 'scripts/move-questions.ts'), path.join(folder, 'scripts/move-questions.ts'));
    cpSync(path.join(REPO, 'modules/reflection'), path.join(folder, 'modules/reflection'), { recursive: true });
    cpSync(path.join(REPO, 'app/generated/prisma'), path.join(folder, 'app/generated/prisma'), { recursive: true });
    // `prisma generate` writes the path of .env into the client only when a .env exists at that moment. Always
    // set it in the copy, so this test says the same on every machine.
    const client = path.join(folder, 'app/generated/prisma/index.js');
    const envPaths = /"relativeEnvPaths": \{[^{}]*\}/;
    const code = readFileSync(client, 'utf8');
    if (!envPaths.test(code)) throw new Error('The generated client has no relativeEnvPaths any more: check how it finds .env');
    writeFileSync(client, code.replace(envPaths, '"relativeEnvPaths": { "rootEnvPath": null, "schemaEnvPath": "../../../.env" }'));
    writeFileSync(path.join(folder, '.env'), `DATABASE_URL="${DUMMY_URL}"\n`);
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it('the generated Prisma client loads .env by itself (why the script imports it late)', () => {
    const { stdout } = run('-e', "require('./app/generated/prisma/index.js'); console.log(process.env.DATABASE_URL)");
    expect(stdout.trim()).toBe(DUMMY_URL);
  });

  it.each([
    ['dry run', []],
    ['--apply', ['--apply']],
  ])('stops before connecting when DATABASE_URL was not passed, even with a .env in the folder (%s)', (_case, args) => {
    const { status, stdout, stderr } = run('scripts/move-questions.ts', ...args);

    expect(stderr).toContain('DATABASE_URL is not set. Run: node --env-file=.env scripts/move-questions.ts [--apply]');
    expect(stdout).toBe('');
    expect(status).toBe(1);
  });

  it('goes on to connect when the env file is passed', () => {
    const { status, stdout, stderr } = run('--env-file=.env', 'scripts/move-questions.ts');

    expect(stdout).toContain('Database host: 127.0.0.1:1\nMode: dry-run');
    expect(stderr).toContain('The move stopped:'); // nothing listens there
    expect(status).toBe(1);
  });
});
