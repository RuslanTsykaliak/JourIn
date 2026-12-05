/** @jest-environment node */
import { POST } from '@/app/api/register/route';
import prisma from '@/app/lib/prisma';
import bcrypt from 'bcrypt';

// Registration doesn't use the session, so stub the NextAuth config (its adapter ships ESM-only).
jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));

jest.mock('@/app/lib/prisma', () => ({
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
}));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockCreate = prisma.user.create as jest.Mock;
const mockHash = bcrypt.hash as jest.Mock;

const STRONG_PASSWORD = 'Password123!';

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
    mockFindUnique.mockReset();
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
    mockFindUnique.mockResolvedValue(null);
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
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'test@example.com' } });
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

  it('should return 400 if user already exists', async () => {
    mockFindUnique.mockResolvedValue({ id: '123', email: 'existing@example.com' });

    const res = await POST(registerRequest({ name: 'Test User', email: 'existing@example.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(400);
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'existing@example.com' } });
    expect(await res.json()).toEqual({ message: 'Email already exists' });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockHash).not.toHaveBeenCalled();
  });

  it.each([
    ['email', { name: 'Test User', password: STRONG_PASSWORD }],
    ['password', { name: 'Test User', email: 'test@example.com' }],
    ['name', { email: 'test@example.com', password: STRONG_PASSWORD }],
  ])('should return 400 if %s is missing', async (_field, body) => {
    const res = await POST(registerRequest(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'Missing fields' });
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return 400 if the password is weak', async () => {
    const res = await POST(registerRequest({ name: 'Test User', email: 'test@example.com', password: 'password123' }));

    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/Password requirements not met/);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return 500 on internal server error', async () => {
    mockFindUnique.mockRejectedValue(new Error('Database connection error'));

    const res = await POST(registerRequest({ name: 'Test User', email: 'test@example.com', password: STRONG_PASSWORD }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ message: 'Something went wrong' });
  });
});
