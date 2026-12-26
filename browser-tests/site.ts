// Builds the home page as plain files, without its server: nothing here can reach a database, AI or email.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(__dirname, '..');
export const VIDEOS = path.join(ROOT, 'videos');
const SITE = path.join(VIDEOS, 'site');
/** The finished page: plain files that Playwright hands to Chrome. */
export const PAGES = path.join(SITE, 'out');
/** Only a name for the page. Nothing listens there. */
export const ORIGIN = 'http://localhost:4999';

const COPIED = ['app', 'modules', 'public', 'postcss.config.mjs', 'tsconfig.json'];
const LEFT_OUT = ['app/api', 'app/auth', 'app/coach', 'app/habits', 'app/generated'];
const isEnvFile = (file: string) => path.basename(file).startsWith('.env');

function copyPage() {
  for (const name of COPIED) {
    cpSync(path.join(ROOT, name), path.join(SITE, name), {
      recursive: true,
      filter: source => !LEFT_OUT.includes(path.relative(ROOT, source)) && !isEnvFile(source),
    });
  }
  // The page's own code is type-checked by `tsc`; here the left-out folders would only add noise.
  writeFileSync(
    path.join(SITE, 'next.config.mjs'),
    "export default { output: 'export', typescript: { ignoreBuildErrors: true } };\n"
  );
}

/** What must never be built. Its own list, so a mistake in LEFT_OUT stops the run. */
const FORBIDDEN = /^app\/(api|auth|coach|habits|generated)$|(^|\/)(route\.[jt]sx?|\.env[^/]*)$/;

function checkCopy() {
  const unsafe = readdirSync(SITE, { recursive: true, encoding: 'utf8' }).filter(file => FORBIDDEN.test(file));
  if (unsafe.length > 0) throw new Error(`Not building: the copy contains ${unsafe.join(', ')}`);
}

function build() {
  const next = path.join(ROOT, 'node_modules/next/dist/bin/next');
  // Only these: the terminal's other variables may hold secrets.
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production' as const, NEXT_TELEMETRY_DISABLED: '1' };
  try {
    execFileSync(process.execPath, [next, 'build'], { cwd: SITE, env, stdio: 'pipe' });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    throw new Error(`The page could not be built.\n${stdout ?? ''}${stderr ?? ''}`);
  }
}

const removeSite = () => rmSync(SITE, { recursive: true, force: true });

export default function prepare() {
  rmSync(VIDEOS, { recursive: true, force: true });
  mkdirSync(SITE, { recursive: true });
  try {
    copyPage();
    checkCopy();
    build();
  } catch (error) {
    removeSite();
    throw error;
  } finally {
    // Only after the build: Tailwind skips files that git ignores, and the page would have no styles.
    writeFileSync(path.join(VIDEOS, '.gitignore'), '*\n');
  }
  return removeSite;
}
