import { importHistory, storedRowToEntry, toStoredEntry } from '@/modules/reflection/application/importHistory';
import type { ImportStore, NewStoredEntry, StoredEntryRow } from '@/modules/reflection/ports/ImportStore';
import { encodeHistory } from '@/modules/reflection/domain/markdownCodec';
import type { JournalEntryWithTimestamp } from '@/app/types';

const TZ = 'Europe/Berlin';
const AT = Date.UTC(2026, 11, 7, 9, 30, 15, 500);

/** In-memory store with the same row shape Prisma returns. */
function memoryStore(rows: StoredEntryRow[] = []) {
  const created: NewStoredEntry[] = [];
  const store: ImportStore & { rows: StoredEntryRow[] } = {
    rows,
    listBetween: jest.fn(async (_userId: string, from: Date, to: Date) =>
      store.rows.filter(row => row.createdAt >= from && row.createdAt <= to)
    ),
    create: jest.fn(async (_userId: string, data: NewStoredEntry) => {
      created.push(data);
      store.rows.push({ ...data });
    }),
  };
  return { store, created };
}

const guestShaped = (extra: Partial<JournalEntryWithTimestamp>, timestamp = AT): JournalEntryWithTimestamp => ({
  timestamp,
  whatWentWell: '',
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
  ...extra,
});

describe('importHistory', () => {
  it('stores default answers in their columns and extras in dynamicFields, with titles', async () => {
    const { store, created } = memoryStore();
    const text = encodeHistory(
      [guestShaped({ whatWentWell: 'Shipped', customTitles: { whatWentWell: 'Wins' }, customField_1: 'Ran 5k', customField_1_title: 'Exercise?' })],
      TZ
    );

    await expect(importHistory(store, { text, tz: TZ, userId: 'u1' })).resolves.toEqual({ added: 1, skipped: 0, failed: 0 });

    expect(created).toEqual([
      {
        createdAt: new Date(AT),
        whatWentWell: 'Shipped',
        whatILearned: '',
        whatWouldDoDifferently: '',
        nextStep: '',
        timeJournaling: '',
        customTitles: { whatWentWell: 'Wins', customField_1_title: 'Exercise?' },
        dynamicFields: { customField_1: 'Ran 5k' },
      },
    ]);
    expect(store.listBetween).toHaveBeenCalledWith('u1', new Date(AT - 1000), new Date(AT + 1000));
  });

  it('skips entries that are already there (same second, same answers) and never updates them', async () => {
    const { store } = memoryStore();
    const text = encodeHistory([guestShaped({ whatWentWell: 'a' }), guestShaped({ whatILearned: 'b' }, AT - 60_000)], TZ);

    await importHistory(store, { text, tz: TZ, userId: 'u1' });
    const again = await importHistory(store, { text, tz: TZ, userId: 'u1' });

    expect(again).toEqual({ added: 0, skipped: 2, failed: 0 });
    expect(store.rows).toHaveLength(2);
  });

  it('adds an entry whose answers differ even at the same second', async () => {
    const { store } = memoryStore([toStoredEntry({ at: AT, answers: [{ key: 'whatWentWell', title: 'T', answer: 'old' }] })]);
    const text = encodeHistory([guestShaped({ whatWentWell: 'new' })], TZ);

    await expect(importHistory(store, { text, tz: TZ, userId: 'u1' })).resolves.toEqual({ added: 1, skipped: 0, failed: 0 });
  });

  it('skips a duplicate inside the same file', async () => {
    const { store } = memoryStore();
    const one = encodeHistory([guestShaped({ whatWentWell: 'a' })], TZ);

    await expect(importHistory(store, { text: `${one}\n\n${one}`, tz: TZ, userId: 'u1' })).resolves.toEqual({ added: 1, skipped: 1, failed: 0 });
  });

  it('counts entries that cannot be read or saved as failed and keeps going', async () => {
    const { store } = memoryStore();
    (store.create as jest.Mock).mockRejectedValueOnce(new Error('write failed'));
    const good = encodeHistory([guestShaped({ whatWentWell: 'a' }), guestShaped({ whatWentWell: 'b' }, AT - 5000)], TZ);
    const damaged = encodeHistory([guestShaped({ whatWentWell: 'c' }, AT - 9000)], TZ).replace('"v":1', '"v":9');

    await expect(importHistory(store, { text: `${good}\n\n${damaged}`, tz: TZ, userId: 'u1' })).resolves.toEqual({
      added: 1,
      skipped: 0,
      failed: 2,
    });
  });

  it('reports a file without any journal entry', async () => {
    const { store } = memoryStore();
    await expect(importHistory(store, { text: 'notes', tz: TZ, userId: 'u1' })).resolves.toEqual({ error: 'no-entries' });
    expect(store.listBetween).not.toHaveBeenCalled();
  });

  it('round-trips a stored row through export and import to the same fingerprint', async () => {
    const row = toStoredEntry({
      at: AT,
      answers: [
        { key: 'nextStep', title: 'Next?', answer: 'x' },
        { key: 'customField_3', title: 'Mood', answer: 'ok' },
      ],
    });
    const { store } = memoryStore([row]);
    const text = encodeHistory([storedRowToEntry(row)], TZ);

    await expect(importHistory(store, { text, tz: TZ, userId: 'u1' })).resolves.toEqual({ added: 0, skipped: 1, failed: 0 });
  });
});
