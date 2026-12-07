/** @jest-environment node */
import { POST } from '@/app/api/register/route';
import prisma from '@/app/lib/prisma';
import bcrypt from 'bcrypt';

// Registration doesn't use the session, so stub the NextAuth config (its adapter ships ESM-only).
jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));

jest.mock('@/app/lib/prisma', () => ({
  user: {
    findRaw: jest.fn(),
    create: jest.fn(),
  },
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
}));

const mockFindRaw = prisma.user.findRaw as jest.Mock;

/** The findRaw query the duplicate check sends for an (already normalized, escaped) email regex. */
const rawEmailQuery = (escaped: string) => ({
  filter: { email: { $regex: `^${escaped}$`, $options: 'i' } },
  options: { sort: { joinedAt: 1 }, limit: 5 },
});
const mockCreate = prisma.user.create as jest.Mock;
const mockHash = bcrypt.hash as jest.Mock;

const STRONG_PASSWORD = 'Password123!';

function uniqueViolation(target: string) {
  return Object.assign(new Error(`Unique constraint failed on the constraint: \`${target}\``), {
    code: 'P2002',
    meta: { target },
  });
}

// Each request gets its own IP so the in-memory register rate limit (5 per IP) never interferes.
let ipCounter = 0;
function registerRequest(body: Record<string, unknown>) {
  ipCounter += 1;
  return new Request('http://localhost/api/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${ipCounter}` },
    body: JSON.stringify(body),
  });
}

describe('POST /api/register', () => {
  beforeEach(() => {
    mockFindRaw.mockReset();
    mockCreate.mockReset();
    mockHash.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should register a new user successfully', async () => {
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate.mockResolvedValue({
      id: '123',
      name: 'Test User',
      email: 'test@example.com',
      username: 'test',
      password: 'hashed_password',
    });

    const res = await POST(registerRequest({ name: 'Test User', email: 'test@example.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(200);
    expect(mockFindRaw).toHaveBeenCalledWith(rawEmailQuery('test@example\\.com'));
    expect(mockHash).toHaveBeenCalledWith(STRONG_PASSWORD, 12);
    expect(mockCreate).toHaveBeenCalledWith({
      data: {
        name: 'Test User',
        email: 'test@example.com',
        password: 'hashed_password',
        username: 'test',
      },
    });
    const body = await res.json();
    expect(body).toEqual({ id: '123', name: 'Test User', email: 'test@example.com', username: 'test' });
    expect(body).not.toHaveProperty('password');
  });

  it('Registering with an existing email in different case returns 409', async () => {
    mockFindRaw.mockResolvedValue([{ _id: { $oid: '123' }, email: 'a@x.com' }]);

    const res = await POST(registerRequest({ name: 'Test User', email: ' A@X.com ', password: STRONG_PASSWORD }));

    expect(res.status).toBe(409);
    expect(mockFindRaw).toHaveBeenCalledWith(rawEmailQuery('a@x\\.com'));
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ message: 'An account with this email already exists' });
    expect(text).not.toMatch(/P2002|prisma|_key|constraint|stack/i);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockHash).not.toHaveBeenCalled();
  });

  it('refuses with 409 when a legacy mixed-case account has the same email', async () => {
    mockFindRaw.mockResolvedValue([{ _id: { $oid: 'legacy' }, email: 'Foo@x.com' }]);

    const res = await POST(registerRequest({ name: 'Ann', email: 'foo@x.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ message: 'An account with this email already exists' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('ignores a lookup result whose email is not the same address', async () => {
    mockFindRaw.mockResolvedValue([{ _id: { $oid: 'other' }, email: 'fooXbar@x.com' }]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate.mockImplementation(async ({ data }) => ({ id: 'new', ...data }));

    const res = await POST(registerRequest({ name: 'Ann', email: 'foo.bar@x.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(200);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('never creates an account when the duplicate lookup fails', async () => {
    mockFindRaw.mockRejectedValue(new Error('P1001 Mongo down at cluster0'));

    const res = await POST(registerRequest({ name: 'Ann', email: 'foo@x.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ message: 'Something went wrong' });
    expect(text).not.toMatch(/P1001|Mongo|cluster/);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('Registering with an email whose local part is already taken succeeds', async () => {
    // "a@gmail.com" already owns username "a"; the new user "a@yahoo.com" must get a different one.
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate
      .mockRejectedValueOnce(uniqueViolation('User_username_key'))
      .mockImplementation(async ({ data }) => ({ id: '456', ...data }));

    const res = await POST(registerRequest({ name: 'Ann', email: 'a@yahoo.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.username).not.toBe('a');
    expect(body.username).toMatch(/^a-[0-9a-f]{6}$/);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[0][0].data.username).toBe('a');
  });

  it('stores the normalized email for a mixed-case registration', async () => {
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate.mockImplementation(async ({ data }) => ({ id: '789', ...data }));

    const res = await POST(registerRequest({ name: 'Ann', email: '  Ann@Example.COM ', password: STRONG_PASSWORD }));

    expect(res.status).toBe(200);
    expect(mockFindRaw).toHaveBeenCalledWith(rawEmailQuery('ann@example\\.com'));
    expect(mockCreate.mock.calls[0][0].data).toMatchObject({ email: 'ann@example.com', username: 'ann' });
  });

  it('returns 409, not 500, when the unique email index fires in a race', async () => {
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate.mockRejectedValue(uniqueViolation('User_email_key'));

    const res = await POST(registerRequest({ name: 'Ann', email: 'a@x.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(409);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ message: 'An account with this email already exists' });
    expect(text).not.toMatch(/P2002|Unique constraint|_key/i);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('returns a generic 500 when every username attempt collides', async () => {
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed_password');
    mockCreate.mockRejectedValue(uniqueViolation('User_username_key'));

    const res = await POST(registerRequest({ name: 'Ann', email: 'a@x.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ message: 'Something went wrong' });
    expect(text).not.toMatch(/P2002|Unique constraint|_key/i);
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['email', { name: 'Test User', email: 42, password: STRONG_PASSWORD }],
    ['password', { name: 'Test User', email: 'test@example.com', password: ['Password123!'] }],
    ['name', { name: { first: 'Ann' }, email: 'test@example.com', password: STRONG_PASSWORD }],
  ])('should return 400 if %s is not a string', async (_field, body) => {
    const res = await POST(registerRequest(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'Missing fields' });
    expect(mockFindRaw).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['email', { name: 'Test User', password: STRONG_PASSWORD }],
    ['password', { name: 'Test User', email: 'test@example.com' }],
    ['name', { email: 'test@example.com', password: STRONG_PASSWORD }],
  ])('should return 400 if %s is missing', async (_field, body) => {
    const res = await POST(registerRequest(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'Missing fields' });
    expect(mockFindRaw).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return 400 if the password is weak', async () => {
    const res = await POST(registerRequest({ name: 'Test User', email: 'test@example.com', password: 'password123' }));

    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/Password requirements not met/);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['a 1-character name', { name: 'A', email: 'ann@example.com' }, 'Name must be between 2 and 50 characters'],
    ['a 51-character name', { name: 'A'.repeat(51), email: 'ann@example.com' }, 'Name must be between 2 and 50 characters'],
    ['the email "a@b"', { name: 'Ann', email: 'a@b' }, 'Invalid email format'],
  ])('Invalid name or email is refused (%s)', async (_case, fields, message) => {
    const res = await POST(registerRequest({ ...fields, password: STRONG_PASSWORD }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message });
    expect(mockFindRaw).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('Registration is rate-limited', async () => {
    mockFindRaw.mockResolvedValue([]);
    mockHash.mockResolvedValue('hashed');
    mockCreate.mockImplementation(({ data }) => Promise.resolve({ id: 'u1', ...data }));
    const fromOneIp = () =>
      new Request('http://localhost/api/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.99.0.1' },
        body: JSON.stringify({ name: 'Ann', email: 'ann@example.com', password: STRONG_PASSWORD }),
      });

    for (let i = 0; i < 5; i++) {
      expect((await POST(fromOneIp())).status).toBe(200);
    }
    const sixth = await POST(fromOneIp());

    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({ error: 'Too many requests. Please try again later.' });
    expect(mockCreate).toHaveBeenCalledTimes(5);
  });

  it('should return 500 on internal server error', async () => {
    mockFindRaw.mockRejectedValue(new Error('Database connection error'));

    const res = await POST(registerRequest({ name: 'Test User', email: 'test@example.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ message: 'Something went wrong' });
    expect(text).not.toContain('Database connection error');
  });
});
