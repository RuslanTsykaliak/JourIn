/** @jest-environment node */
// US032: everyone (developers, Vercel) installs with the same pnpm.
import fs from 'fs';
import path from 'path';

it('package.json pins pnpm 11.5.0', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  expect(pkg.packageManager).toBe('pnpm@11.5.0');
});
