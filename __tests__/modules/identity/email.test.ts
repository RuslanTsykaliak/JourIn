import { normalizeEmail } from '@/modules/identity/domain/email';

describe('normalizeEmail', () => {
  it('trims surrounding spaces and lowercases', () => {
    expect(normalizeEmail('  A@X.com ')).toBe('a@x.com');
  });

  it('leaves an already normalized email unchanged', () => {
    expect(normalizeEmail('a@x.com')).toBe('a@x.com');
  });
});
