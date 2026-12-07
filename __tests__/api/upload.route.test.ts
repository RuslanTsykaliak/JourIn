/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/upload/route';
import { GET as EXPORT } from '@/app/api/export/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { create: jest.fn(), findMany: jest.fn() } }));

const mockCreate = prisma.journalEntry.create as jest.Mock;
const mockFindMany = prisma.journalEntry.findMany as jest.Mock;
let ip = 0;

const TZ = 'America/New_York';

type Row = Record<string, unknown> & { createdAt: Date; userId: string };
/** In-memory journal table, so export → upload → upload can run end to end. */
let table: Row[] = [];

function upload(file?: File, tz: string | null = TZ) {
  ip += 1;
  const form = new FormData();
  if (file) form.append('file', file);
  if (tz !== null) form.append('tz', tz);
  return new NextRequest('http://localhost/api/upload', {
    method: 'POST',
    headers: { 'x-forwarded-for': `10.3.0.${ip}` },
    body: form,
  });
}

function exportRequest() {
  ip += 1;
  return new NextRequest(`http://localhost/api/export?tz=${encodeURIComponent(TZ)}`, {
    headers: { 'x-forwarded-for': `10.3.0.${ip}` },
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

const row = (createdAt: Date, fields: Record<string, unknown>): Row => ({
  id: `e-${createdAt.getTime()}`,
  userId: 'user-1',
  createdAt,
  updatedAt: createdAt,
  whatWentWell: '',
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
  timeJournaling: '',
  customTitles: {},
  dynamicFields: {},
  ...fields,
});

/** The answer-bearing part of a row, for comparing before and after a round trip. */
const content = ({ createdAt, whatWentWell, whatILearned, whatWouldDoDifferently, nextStep, timeJournaling, dynamicFields }: Row) => ({
  createdAt, whatWentWell, whatILearned, whatWouldDoDifferently, nextStep, timeJournaling, dynamicFields,
});

describe('POST /api/upload', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    table = [];
    mockCreate.mockReset().mockImplementation(({ data }) => {
      const created = { id: `new-${table.length}`, updatedAt: data.createdAt, ...data };
      table.push(created);
      return Promise.resolve(created);
    });
    mockFindMany.mockReset().mockImplementation(({ where }) => {
      const { gte, lte, lt } = where.createdAt ?? {};
      const rows = table.filter(
        r => r.userId === where.userId && (!gte || r.createdAt >= gte) && (!lte || r.createdAt <= lte) && (!lt || r.createdAt < lt)
      );
      return Promise.resolve([...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('A valid file adds its entries and reports the counts', async () => {
    const res = await POST(upload(md(twoEntries)));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ added: 2, skipped: 0, failed: 0 });
    expect(mockCreate).toHaveBeenCalledTimes(2);
    const [first, second] = mockCreate.mock.calls.map(([arg]) => arg.data);
    expect(first.userId).toBe('user-1');
    // Older formats are read in the uploader's time zone (New York): a date alone is 12:00 there.
    expect(first.createdAt).toEqual(new Date(Date.UTC(2026, 3, 3, 16)));
    expect(first.whatWentWell).toBe('Shipped the fix');
    expect(first.dynamicFields).toEqual({ customField_1: 'Ran 5k' });
    expect(first.customTitles).toEqual({ whatWentWell: 'What went well today?', customField_1_title: 'Exercise?' });
    expect(second.userId).toBe('user-1');
    expect(second.createdAt).toEqual(new Date(Date.UTC(2026, 3, 11, 1, 15)));
    expect(second.whatILearned).toBe('Closures\nand more');
    expect(second.dynamicFields).toEqual({});
  });

  it('An older backup file can still be uploaded', async () => {
    const older = [
      // Old server export (no marker): times are UTC.
      '## Journal Entry Monday, 12/7/2026, 10:00:00 AM',
      '',
      '### What went well today',
      'Shipped',
      '',
      '### Exercise?',
      'Ran 5k',
      '',
      '---',
      '',
      // Copy All History: the uploader's local time.
      '--- Journal Entry Sunday, 12/6/2026, 08:30:00 PM ---',
      '### What I learned today',
      'Closures',
      '',
      // Oldest format: a date only → 12:00 local.
      '# Journal Entry - 12/5/2026',
      "### What's my next step?",
      'Rest',
    ].join('\n');

    const res = await POST(upload(md(older)));

    expect(await res.json()).toEqual({ added: 3, skipped: 0, failed: 0 });
    const [a, b, c] = mockCreate.mock.calls.map(([arg]) => arg.data);
    expect(a).toMatchObject({ createdAt: new Date(Date.UTC(2026, 11, 7, 10)), whatWentWell: 'Shipped', dynamicFields: { customField_1: 'Ran 5k' } });
    expect(b).toMatchObject({ createdAt: new Date(Date.UTC(2026, 11, 7, 1, 30)), whatILearned: 'Closures', dynamicFields: {} });
    expect(c).toMatchObject({ createdAt: new Date(Date.UTC(2026, 11, 5, 17)), nextStep: 'Rest', dynamicFields: {} });

    // Uploading it again adds nothing.
    const again = await POST(upload(md(older)));
    expect(await again.json()).toEqual({ added: 0, skipped: 3, failed: 0 });
  });

  it('A file from Download can be uploaded again', async () => {
    const original = [
      row(new Date(Date.UTC(2026, 11, 7, 15, 0, 0, 250)), {
        whatWentWell: 'Shipped the fix',
        nextStep: 'Rest',
        customTitles: { whatWentWell: 'Wins today', customField_1_title: 'Exercise?' },
        dynamicFields: { customField_1: 'Ran 5k' },
      }),
      row(new Date(Date.UTC(2026, 11, 6, 2, 30, 15)), { whatILearned: 'Closures' }),
    ];
    table = [...original];
    const file = await (await EXPORT(exportRequest())).text();
    table = []; // e.g. a new account

    const res = await POST(upload(md(file)));

    expect(await res.json()).toEqual({ added: 2, skipped: 0, failed: 0 });
    const byTime = (rows: Row[]) => [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(content);
    expect(byTime(table)).toEqual(byTime(original));
    expect(table.find(r => r.whatWentWell === 'Shipped the fix')!.customTitles).toEqual({
      whatWentWell: 'Wins today',
      nextStep: 'What’s my next step?',
      customField_1_title: 'Exercise?',
    });
  });

  it('Answers survive the round trip character for character', async () => {
    const answer = [
      '  indented, trailing  ',
      '### not a question',
      '---',
      '## Journal Entry Friday, 1/1/2027',
      '<!-- jourin:entry {"v":1} -->',
      '\\backslash',
      '<script>alert(1)</script> <button>Go</button> &amp; <b>bold</b>',
      '',
      'last line with a blank one before',
      '',
    ].join('\n');
    table = [row(new Date(Date.UTC(2026, 11, 7, 15)), { whatWentWell: answer, dynamicFields: { customField_1: '---' }, customTitles: { customField_1_title: 'Dashes' } })];
    const file = await (await EXPORT(exportRequest())).text();
    table = [];

    await POST(upload(md(file)));

    expect(table).toHaveLength(1);
    expect(table[0].whatWentWell).toBe(answer);
    expect(table[0].dynamicFields).toEqual({ customField_1: '---' });
  });

  it('Uploading the same file twice adds no duplicates', async () => {
    table = [row(new Date(Date.UTC(2026, 11, 7, 15)), { whatWentWell: 'Once' })];
    const file = await (await EXPORT(exportRequest())).text();

    const first = await POST(upload(md(file)));
    const second = await POST(upload(md(file)));

    expect(await first.json()).toEqual({ added: 0, skipped: 1, failed: 0 });
    expect(await second.json()).toEqual({ added: 0, skipped: 1, failed: 0 });
    expect(table).toHaveLength(1);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['not a markdown file', md('# Journal Entry - 4/3/2026\n### Q\nA', 'history.txt'), 'Invalid file type. Only .md and .markdown files are allowed.'],
    ['over 4 MB', new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.md', { type: 'text/markdown' }), 'File too large. Maximum size is 4 MB.'],
  ])('Invalid files are refused (%s)', async (_case, file, reason) => {
    const res = await POST(upload(file));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: reason });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('accepts a file of exactly 4 MB', async () => {
    const head = '# Journal Entry - 4/3/2026\n### Q\n';
    const text = head + 'a'.repeat(4 * 1024 * 1024 - head.length);
    expect(new Blob([text]).size).toBe(4 * 1024 * 1024);
    const res = await POST(upload(md(text)));

    // The file is accepted; its one over-long answer (> 20,000 characters) is reported, not stored.
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ added: 0, skipped: 0, failed: 1 });
  });

  it.each([
    ['a <script> block', '<script>alert(1)</script>'],
    ['a <button> block', '<button>Go</button>'],
  ])('Text is never filtered: an answer with %s is stored unchanged', async (_case, text) => {
    const res = await POST(upload(md(`# Journal Entry - 4/3/2026\n### Q\n${text}`)));

    expect(res.status).toBe(200);
    expect(mockCreate.mock.calls[0][0].data.dynamicFields).toEqual({ customField_1: text });
  });

  it.each([
    ['no time zone', null],
    ['an unknown time zone', 'Mars/Olympus'],
  ])('refuses an upload with %s', async (_case, tz) => {
    const res = await POST(upload(md(twoEntries), tz));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid upload request' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('A file without entries is refused', async () => {
    const res = await POST(upload(md('Just some notes\n### Orphan title\nno heading above')));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'No valid journal entries found in file' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('reports entries that could not be saved, without internal details', async () => {
    mockCreate.mockRejectedValueOnce(new Error('P2002 unique constraint on _id'));

    const res = await POST(upload(md(twoEntries)));

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ added: 1, skipped: 0, failed: 1 });
    expect(text).not.toContain('P2002');
  });

  it('re-uploading your own Download skips rows the old uploader stored with \\r line endings', async () => {
    table = [row(new Date(Date.UTC(2026, 11, 7, 15)), { dynamicFields: { 'Old title': 'a\r\nb\r' } })];
    const file = await (await EXPORT(exportRequest())).text();

    const res = await POST(upload(md(file)));

    expect(await res.json()).toEqual({ added: 0, skipped: 1, failed: 0 });
    expect(table).toHaveLength(1);
  });

  it('restores an extra question whose key the file format cannot carry ("$100 saved")', async () => {
    table = [
      row(new Date(Date.UTC(2026, 11, 7, 15)), {
        dynamicFields: { '$100 saved': 'yes', customField_1: 'Ran 5k', 'x_title': 'odd key', userId: 'meta-named' },
        customTitles: { '$100 saved_title': 'Savings', customField_1_title: 'Exercise?' },
      }),
    ];
    const file = await (await EXPORT(exportRequest())).text();
    table = [];

    expect(await (await POST(upload(md(file)))).json()).toEqual({ added: 1, skipped: 0, failed: 0 });
    const restored = table[0];
    expect(restored.dynamicFields).toEqual({ customField_1: 'Ran 5k', customField_2: 'yes', customField_3: 'odd key', customField_4: 'meta-named' });
    expect(restored.customTitles).toMatchObject({
      customField_1_title: 'Exercise?',
      customField_2_title: 'Savings',
      customField_3_title: 'x_title',
      customField_4_title: 'userId',
    });
  });

  it('restores both new and older entries from one concatenated file', async () => {
    table = [row(new Date(Date.UTC(2026, 11, 7, 15)), { whatWentWell: 'From Download' })];
    const download = await (await EXPORT(exportRequest())).text();
    table = [];
    const older = '# Journal Entry - 12/5/2026\n### Exercise?\nRan 5k';

    const res = await POST(upload(md(`${download}\n\n${older}`)));

    expect(await res.json()).toEqual({ added: 2, skipped: 0, failed: 0 });
    expect(table.map(r => r.whatWentWell || (r.dynamicFields as Record<string, string>).customField_1)).toEqual(['From Download', 'Ran 5k']);
  });

  it('imports into the signed-in user only, and ignores identical entries of other users', async () => {
    table = [row(new Date(Date.UTC(2026, 11, 7, 15)), { whatWentWell: 'Same text' })]; // belongs to user-1
    const file = await (await EXPORT(exportRequest())).text();
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-2' } });

    const res = await POST(upload(md(file)));

    expect(await res.json()).toEqual({ added: 1, skipped: 0, failed: 0 });
    expect(mockFindMany.mock.calls.at(-1)![0].where.userId).toBe('user-2');
    expect(mockCreate.mock.calls[0][0].data.userId).toBe('user-2');
  });

  it('Signed-out calls to user data are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await POST(upload(md(twoEntries)));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
