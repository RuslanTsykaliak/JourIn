/** @jest-environment node */
import { authOptions } from '@/app/auth/lib/auth';
import prisma from '@/app/lib/prisma';
import bcrypt from 'bcrypt';

jest.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: jest.fn(() => ({})) }));
jest.mock('@/app/lib/prisma', () => ({
  __esModule: true,
  default: { user: { findUnique: jest.fn() } },
}));
jest.mock('bcrypt', () => ({ compare: jest.fn() }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockCompare = bcrypt.compare as jest.Mock;

const ann = { id: 'u1', email: 'a@x.com', password: 'hashed' };

type Authorize = (credentials: Record<string, string> | undefined, req: unknown) => Promise<unknown>;

// next-auth v4 keeps the user-supplied authorize in provider.options (provider.authorize is a stub).
function authorize(credentials: Record<string, string>) {
  const provider = authOptions.providers[0] as unknown as { options: { authorize: Authorize } };
  return provider.options.authorize(credentials, {});
}

describe('authOptions credentials authorize', () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockCompare.mockReset();
    mockFindUnique.mockImplementation(async ({ where }: { where: { email: string } }) =>
      where.email === ann.email ? ann : null
    );
    mockCompare.mockImplementation(async (plain: string) => plain === 'Secret1!');
  });

  it('signs in with a mixed-case email surrounded by spaces', async () => {
    await expect(authorize({ email: ' A@X.com ', password: 'Secret1!' })).resolves.toEqual(ann);
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { email: 'a@x.com' } });
    expect(mockCompare).toHaveBeenCalledWith('Secret1!', 'hashed');
  });

  it('returns null, without throwing, for an unknown email and for a wrong password', async () => {
    await expect(authorize({ email: 'nobody@x.com', password: 'Secret1!' })).resolves.toBeNull();
    await expect(authorize({ email: 'a@x.com', password: 'Wrong1!' })).resolves.toBeNull();
  });
});
