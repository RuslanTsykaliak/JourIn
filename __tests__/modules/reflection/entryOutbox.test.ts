// US048: the browser's backups of entries the server has not confirmed yet.
import { localEntryOutbox, OUTBOX_PREFIX } from '@/modules/reflection/adapters/localEntryOutbox';
import type { IdentifiedEntry } from '@/modules/reflection/domain/waitingEntries';

const ID = '6750a1b2c3d4e5f601234567';
const ID2 = '6750a1b2c3d4e5f601234568';
const entry = (id: string, text = 'Shipped it'): IdentifiedEntry => ({
  id, timestamp: 1000, whatWentWell: text, whatILearned: '', whatWouldDoDifferently: '', nextStep: '',
});
const key = (userId: string, id: string) => `${OUTBOX_PREFIX}${userId}:${id}`;

describe('localEntryOutbox', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('keeps each entry under its own key and returns it', () => {
    localEntryOutbox.put('a', entry(ID));
    localEntryOutbox.put('a', entry(ID2, 'Second'));

    expect(localStorage.getItem(key('a', ID))).not.toBeNull();
    expect(localEntryOutbox.list('a').map(item => item.entry.whatWentWell).sort()).toEqual(['Second', 'Shipped it']);
  });

  it("never lists another account's backups", () => {
    localEntryOutbox.put('a', entry(ID));
    expect(localEntryOutbox.list('b')).toEqual([]);
    expect(localEntryOutbox.remove('b', ID)).toBe(false);
    expect(localEntryOutbox.list('a')).toHaveLength(1);
  });

  it('hasAny() answers for every account together, and only for readable backups', () => {
    expect(localEntryOutbox.hasAny()).toBe(false);
    localStorage.setItem(key('a', ID), 'not json');
    localStorage.setItem(`${OUTBOX_PREFIX}a`, 'x');
    expect(localEntryOutbox.hasAny()).toBe(false);
    localEntryOutbox.put('b', entry(ID2));
    expect(localEntryOutbox.hasAny()).toBe(true);
  });

  it('throws when the backup could not be written', () => {
    jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => localEntryOutbox.put('a', entry(ID))).toThrow();
  });

  it('throws when the browser silently drops the backup', () => {
    jest.spyOn(localStorage, 'setItem').mockImplementation(() => {});
    expect(() => localEntryOutbox.put('a', entry(ID))).toThrow();
  });

  it.each([
    ['bad JSON', 'not json'],
    ['an empty text', ''],
    ['a later format', JSON.stringify({ v: 2, status: 'waiting', entry: entry(ID) })],
    ['no entry', JSON.stringify({ v: 1, status: 'waiting' })],
    ['another id inside', JSON.stringify({ v: 1, status: 'waiting', entry: entry(ID2) })],
  ])('an unreadable backup is skipped and kept (%s)', (_case, raw) => {
    localStorage.setItem(key('a', ID), raw);
    localEntryOutbox.put('a', entry(ID2));

    expect(localEntryOutbox.list('a').map(item => item.entry.id)).toEqual([ID2]);
    localEntryOutbox.markRejected('a', ID);
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))).toContain(key('a', ID));
    expect(localStorage.getItem(key('a', ID)) || '').toBe(raw);
  });

  it('a rejected entry stays, marked as rejected', () => {
    localEntryOutbox.put('a', entry(ID));
    localEntryOutbox.markRejected('a', ID);
    expect(localEntryOutbox.list('a')).toEqual([{ status: 'rejected', entry: entry(ID) }]);
  });

  it('marking an entry without a backup creates nothing', () => {
    localEntryOutbox.markRejected('a', ID);
    expect(localStorage).toHaveLength(0);
  });

  it('remove() is true only for whoever removed the backup', () => {
    localEntryOutbox.put('a', entry(ID));
    expect(localEntryOutbox.remove('a', ID)).toBe(true);
    expect(localEntryOutbox.remove('a', ID)).toBe(false);
  });

  it("reports backups another tab removed, and only this account's", () => {
    const removed = jest.fn();
    const stop = localEntryOutbox.onRemovedElsewhere('a', removed);
    const fire = (k: string | null, newValue: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key: k, newValue }));

    fire(key('b', ID), null);
    fire(key('a', ID), '{}'); // written, not removed
    fire(null, null); // the whole storage was cleared: nothing was saved
    fire('jourin_current_draft', null);
    expect(removed).not.toHaveBeenCalled();

    fire(key('a', ID), null);
    expect(removed).toHaveBeenCalledWith(ID);
    stop();
    fire(key('a', ID), null);
    expect(removed).toHaveBeenCalledTimes(1);
  });
});
