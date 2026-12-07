import { normalizeEmail, sameEmail } from '@/modules/identity/domain/email';

describe('normalizeEmail', () => {
  it('trims surrounding spaces and lowercases', () => {
    expect(normalizeEmail('  A@X.com ')).toBe('a@x.com');
  });

  it('leaves an already normalized email unchanged', () => {
    expect(normalizeEmail('a@x.com')).toBe('a@x.com');
  });
});

describe('sameEmail', () => {
  it('compares ignoring case and surrounding spaces', () => {
    expect(sameEmail('Foo@X.com', ' foo@x.com ')).toBe(true);
    expect(sameEmail('foo.bar@x.com', 'fooXbar@x.com')).toBe(false);
    expect(sameEmail(null, 'a@x.com')).toBe(false);
    expect(sameEmail(undefined, 'a@x.com')).toBe(false);
  });
});
