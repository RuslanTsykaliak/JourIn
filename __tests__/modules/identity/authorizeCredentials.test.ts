import { authorizeCredentials, type CredentialsDeps } from '@/modules/identity/application/authorizeCredentials';

type StoredUser = { id: string; email: string | null; password: string | null };

/** Fake port: case-insensitive match like the Mongo regex, oldest first; passwords stored as `hash:<plain>`. */
function makeDeps(users: StoredUser[]) {
  const findUsersByEmailIgnoringCase = jest.fn(async (normalized: string) =>
    users.filter(u => u.email?.toLowerCase() === normalized)
  );
  const comparePassword = jest.fn(async (plain: string, hash: string) => hash === `hash:${plain}`);
  const deps: CredentialsDeps<StoredUser> = { findUsersByEmailIgnoringCase, comparePassword };
  return { deps, findUsersByEmailIgnoringCase, comparePassword };
}

const ann: StoredUser = { id: 'u1', email: 'a@x.com', password: 'hash:Secret1!' };

describe('authorizeCredentials', () => {
  it('Sign-in ignores email case and spaces, and errors are generic', async () => {
    const { deps, findUsersByEmailIgnoringCase } = makeDeps([ann]);

    await expect(authorizeCredentials({ email: ' A@X.com ', password: 'Secret1!' }, deps)).resolves.toEqual(ann);
    expect(findUsersByEmailIgnoringCase).toHaveBeenCalledWith('a@x.com');

    // Unknown email and wrong password produce the same outcome (null), never a thrown, distinguishable message.
    const unknown = await authorizeCredentials({ email: 'nobody@x.com', password: 'Secret1!' }, deps);
    const wrongPassword = await authorizeCredentials({ email: 'a@x.com', password: 'Wrong1!' }, deps);
    expect(unknown).toBeNull();
    expect(wrongPassword).toBeNull();
    expect(unknown).toEqual(wrongPassword);
  });

  describe('legacy mixed-case accounts', () => {
    const legacy: StoredUser = { id: 'legacy', email: 'Foo@x.com', password: 'hash:Old1!' };

    it('a legacy "Foo@x.com" account signs in when typed in lower case', async () => {
      const { deps } = makeDeps([legacy]);
      await expect(authorizeCredentials({ email: 'foo@x.com', password: 'Old1!' }, deps)).resolves.toEqual(legacy);
    });

    it('with a legacy and a lower-case twin sharing a password, the exact-case typed email wins', async () => {
      const twinSame: StoredUser = { id: 'new', email: 'foo@x.com', password: 'hash:Old1!' };
      const { deps } = makeDeps([legacy, twinSame]);

      await expect(authorizeCredentials({ email: ' Foo@x.com ', password: 'Old1!' }, deps)).resolves.toEqual(legacy);
      await expect(authorizeCredentials({ email: 'foo@x.com', password: 'Old1!' }, deps)).resolves.toEqual(twinSame);
    });

    it('with a legacy and a lower-case twin, the account whose password matches is used', async () => {
      const twin: StoredUser = { id: 'new', email: 'foo@x.com', password: 'hash:New1!' };
      const { deps } = makeDeps([legacy, twin]);

      await expect(authorizeCredentials({ email: 'foo@x.com', password: 'Old1!' }, deps)).resolves.toEqual(legacy);
      await expect(authorizeCredentials({ email: 'FOO@X.COM', password: 'New1!' }, deps)).resolves.toEqual(twin);
      await expect(authorizeCredentials({ email: 'foo@x.com', password: 'Wrong1!' }, deps)).resolves.toBeNull();
    });
  });

  it('discards candidates the port over-matched', async () => {
    const other: StoredUser = { id: 'other', email: 'fooXbar@x.com', password: 'hash:Secret1!' };
    const deps: CredentialsDeps<StoredUser> = {
      findUsersByEmailIgnoringCase: jest.fn().mockResolvedValue([other]),
      comparePassword: jest.fn(async () => true),
    };

    await expect(authorizeCredentials({ email: 'foo.bar@x.com', password: 'Secret1!' }, deps)).resolves.toBeNull();
    expect(deps.comparePassword).not.toHaveBeenCalled();
  });

  it('skips candidates without an email or a password', async () => {
    const { deps, comparePassword } = makeDeps([]);
    deps.findUsersByEmailIgnoringCase = jest.fn().mockResolvedValue([
      { id: 'no-email', email: null, password: 'hash:Secret1!' },
      { id: 'no-password', email: 'a@x.com', password: null },
    ]);

    await expect(authorizeCredentials({ email: 'a@x.com', password: 'Secret1!' }, deps)).resolves.toBeNull();
    expect(comparePassword).not.toHaveBeenCalled();
  });

  it('returns null instead of throwing when the lookup fails', async () => {
    const deps: CredentialsDeps<StoredUser> = {
      findUsersByEmailIgnoringCase: jest.fn().mockRejectedValue(new Error('P1001 db down')),
      comparePassword: jest.fn(),
    };
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(authorizeCredentials({ email: 'a@x.com', password: 'Secret1!' }, deps)).resolves.toBeNull();
    jest.restoreAllMocks();
  });

  it.each([
    ['missing credentials', undefined],
    ['missing email', { password: 'Secret1!' }],
    ['missing password', { email: 'a@x.com' }],
    ['non-string email', { email: 42, password: 'Secret1!' }],
    ['non-string password', { email: 'a@x.com', password: ['Secret1!'] }],
  ])('returns null for %s', async (_label, credentials) => {
    const { deps, findUsersByEmailIgnoringCase } = makeDeps([ann]);

    await expect(authorizeCredentials(credentials as never, deps)).resolves.toBeNull();
    expect(findUsersByEmailIgnoringCase).not.toHaveBeenCalled();
  });
});
