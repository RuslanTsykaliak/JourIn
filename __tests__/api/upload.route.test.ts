/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/upload/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { create: jest.fn() } }));

const mockCreate = prisma.journalEntry.create as jest.Mock;
let ip = 0;

function upload(file?: File) {
  ip += 1;
  const form = new FormData();
  if (file) form.append('file', file);
  return new NextRequest('http://localhost/api/upload', {
    method: 'POST',
    headers: { 'x-forwarded-for': `10.3.0.${ip}` },
    body: form,
  });
}

const md = (text: string, name = 'history.md') => new File([text], name, { type: 'text/markdown' });

const twoEntries = [
  '# Journal Entry - 4/3/2026',
  '### What went well today?',
  'Shipped the fix',
  '### Exercise?',
  'Ran 5k',
  '',
  '--- Journal Entry Friday, 4/10/2026, 9:15:00 PM ---',
  '### What did I learn today?',
  'Closures',
  'and more',
].join('\n');

describe('POST /api/upload', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    mockCreate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: 'e1', ...data }));
  });

  afterEach(() => jest.restoreAllMocks());

  it('A valid file adds its entries and reloads the page', async () => {
    const res = await POST(upload(md(twoEntries)));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expect.objectContaining({ entriesCount: 2 }));
    expect(mockCreate).toHaveBeenCalledTimes(2);
    const [first, second] = mockCreate.mock.calls.map(([arg]) => arg.data);
    expect(first.userId).toBe('user-1');
    expect(first.createdAt).toEqual(new Date(2026, 3, 3, 12, 0, 0));
    expect(first.dynamicFields).toEqual({ 'What went well today?': 'Shipped the fix', 'Exercise?': 'Ran 5k\n' });
    expect(second.userId).toBe('user-1');
    expect(second.createdAt).toEqual(new Date(2026, 3, 10, 12, 0, 0));
    expect(second.dynamicFields).toEqual({ 'What did I learn today?': 'Closures\nand more' });
  });

  it.each([
    ['not a markdown file', md('# Journal Entry - 4/3/2026\n### Q\nA', 'history.txt'), 'Invalid file type. Only .md and .markdown files are allowed.'],
    ['over 10 MB', new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.md', { type: 'text/markdown' }), 'File too large. Maximum size is 10MB.'],
    ['with a <script> block', md('# Journal Entry - 4/3/2026\n### Q\n<script>alert(1)</script>'), 'Potentially dangerous content detected'],
    ['with a <button> block', md('# Journal Entry - 4/3/2026\n### Q\n<button>Go</button>'), 'Potentially dangerous content detected'],
  ])('Invalid files are refused (%s)', async (_case, file, reason) => {
    const res = await POST(upload(file));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: reason });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('A file without entries is refused', async () => {
    const res = await POST(upload(md('Just some notes\n### Orphan title\nno heading above')));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'No valid journal entries found in file' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.todo('A file from Download can be uploaded again');

  it('Signed-out calls to user data are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await POST(upload(md(twoEntries)));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
