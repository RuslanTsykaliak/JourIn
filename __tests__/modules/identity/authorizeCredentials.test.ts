import { authorizeCredentials, type CredentialsDeps } from '@/modules/identity/application/authorizeCredentials';

type StoredUser = { id: string; email: string; password: string | null };

function makeDeps(users: StoredUser[], realPassword = 'Secret1!') {
  const findUserByEmail = jest.fn(async (email: string) => users.find((u) => u.email === email) ?? null);
  const comparePassword = jest.fn(async (plain: string, hash: string) => hash === `hash:${plain}` && plain === realPassword);
  const deps: CredentialsDeps<StoredUser> = { findUserByEmail, comparePassword };
  return { deps, findUserByEmail, comparePassword };
}

const ann: StoredUser = { id: 'u1', email: 'a@x.com', password: 'hash:Secret1!' };

describe('authorizeCredentials', () => {
  it('Sign-in ignores email case and spaces, and errors are generic', async () => {
    const { deps, findUserByEmail } = makeDeps([ann]);

    await expect(authorizeCredentials({ email: ' A@X.com ', password: 'Secret1!' }, deps)).resolves.toEqual(ann);
    expect(findUserByEmail).toHaveBeenCalledWith('a@x.com');

    // Unknown email and wrong password produce the same outcome (null), never a thrown, distinguishable message.
    const unknown = await authorizeCredentials({ email: 'nobody@x.com', password: 'Secret1!' }, deps);
    const wrongPassword = await authorizeCredentials({ email: 'a@x.com', password: 'Wrong1!' }, deps);
    expect(unknown).toBeNull();
    expect(wrongPassword).toBeNull();
    expect(unknown).toEqual(wrongPassword);
  });

  it('falls back to the exact trimmed email for legacy mixed-case accounts', async () => {
    const legacy: StoredUser = { id: 'u2', email: 'Foo@X.com', password: 'hash:Secret1!' };
    const { deps, findUserByEmail } = makeDeps([legacy]);

    await expect(authorizeCredentials({ email: ' Foo@X.com ', password: 'Secret1!' }, deps)).resolves.toEqual(legacy);
    expect(findUserByEmail).toHaveBeenNthCalledWith(1, 'foo@x.com');
    expect(findUserByEmail).toHaveBeenNthCalledWith(2, 'Foo@X.com');
  });

  it('does not run the legacy lookup when the email is already normalized', async () => {
    const { deps, findUserByEmail } = makeDeps([]);

    await expect(authorizeCredentials({ email: 'a@x.com', password: 'Secret1!' }, deps)).resolves.toBeNull();
    expect(findUserByEmail).toHaveBeenCalledTimes(1);
  });

  it('returns null for a user without a password', async () => {
    const { deps, comparePassword } = makeDeps([{ id: 'u3', email: 'a@x.com', password: null }]);

    await expect(authorizeCredentials({ email: 'a@x.com', password: 'Secret1!' }, deps)).resolves.toBeNull();
    expect(comparePassword).not.toHaveBeenCalled();
  });

  it('returns null instead of throwing when the lookup fails', async () => {
    const deps: CredentialsDeps<StoredUser> = {
      findUserByEmail: jest.fn().mockRejectedValue(new Error('P1001 db down')),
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
    const { deps, findUserByEmail } = makeDeps([ann]);

    await expect(authorizeCredentials(credentials as never, deps)).resolves.toBeNull();
    expect(findUserByEmail).not.toHaveBeenCalled();
  });
});
