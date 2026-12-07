/** @jest-environment node */
import prisma from '@/app/lib/prisma';
import {
  escapeRegExp,
  MAX_EMAIL_CANDIDATES,
  prismaUserLookup,
} from '@/modules/identity/adapters/prismaUserLookup';

jest.mock('@/app/lib/prisma', () => ({
  __esModule: true,
  default: { user: { findRaw: jest.fn() } },
}));

const mockFindRaw = prisma.user.findRaw as jest.Mock;

describe('escapeRegExp', () => {
  it('escapes every regex metacharacter so the email matches literally', () => {
    const special = 'a.b+tag*?^$()[]{}|\\/@x.com';
    const pattern = new RegExp(`^${escapeRegExp(special)}$`);
    expect(pattern.test(special)).toBe(true);
    expect(pattern.test('aXb+tag*?^$()[]{}|\\/@x.com')).toBe(false);
  });

  it('escapes dots and plus signs', () => {
    expect(escapeRegExp('a.b+tag@x.com')).toBe('a\\.b\\+tag@x\\.com');
  });
});

describe('prismaUserLookup.findUsersByEmailIgnoringCase', () => {
  beforeEach(() => mockFindRaw.mockReset());

  it('queries an anchored, escaped, case-insensitive regex, oldest first, with a limit', async () => {
    mockFindRaw.mockResolvedValue([]);

    await prismaUserLookup.findUsersByEmailIgnoringCase('a.b+tag@x.com');

    expect(mockFindRaw).toHaveBeenCalledWith({
      filter: { email: { $regex: '^a\\.b\\+tag@x\\.com$', $options: 'i' } },
      options: { sort: { joinedAt: 1 }, limit: MAX_EMAIL_CANDIDATES },
    });
    expect(MAX_EMAIL_CANDIDATES).toBe(5);
  });

  it('maps raw Mongo documents to users with a string id', async () => {
    mockFindRaw.mockResolvedValue([
      {
        _id: { $oid: '65a1b2c3d4e5f60718293a4b' },
        name: 'Foo',
        email: 'Foo@x.com',
        password: 'hash',
        username: 'foo',
        image: null,
        joinedAt: { $date: '2024-01-01T00:00:00.000Z' },
      },
      { _id: { $oid: '65a1b2c3d4e5f60718293a4c' }, email: 'foo@x.com' },
    ]);

    const users = await prismaUserLookup.findUsersByEmailIgnoringCase('foo@x.com');

    expect(users).toEqual([
      { id: '65a1b2c3d4e5f60718293a4b', name: 'Foo', email: 'Foo@x.com', password: 'hash', username: 'foo', image: null },
      { id: '65a1b2c3d4e5f60718293a4c', name: null, email: 'foo@x.com', password: null, username: null, image: null },
    ]);
  });
});
