import { insertSaved, isSameLocalDay, mergeEntries } from '@/modules/reflection/domain/waitingEntries';

const entry = (timestamp: number, id?: string) => ({
  timestamp, ...(id && { id }), whatWentWell: `${timestamp}`, whatILearned: '', whatWouldDoDifferently: '', nextStep: '',
});

describe('mergeEntries', () => {
  it('puts waiting entries first, newest on top, and shows each entry once', () => {
    const merged = mergeEntries([entry(1, 'a'), entry(3, 'c'), entry(2, 'b')], [entry(9, 'z'), entry(2, 'b')]);
    expect(merged.map(e => e.id)).toEqual(['c', 'a', 'z', 'b']);
  });

  it('two entries with different ids are different, even with the same time', () => {
    expect(mergeEntries([entry(1, 'a')], [entry(1, 'b')])).toHaveLength(2);
  });

  it('compares by time when an id is missing', () => {
    expect(mergeEntries([entry(1, 'a')], [entry(1)])).toHaveLength(1);
  });
});

describe('insertSaved', () => {
  it('puts a late save at its own time', () => {
    expect(insertSaved([entry(5, 'e'), entry(1, 'a')], entry(3, 'c')).map(e => e.id)).toEqual(['e', 'c', 'a']);
    expect(insertSaved([entry(5, 'e')], entry(1, 'a')).map(e => e.id)).toEqual(['e', 'a']);
  });

  it('replaces an entry that is already there', () => {
    expect(insertSaved([entry(5, 'e'), entry(3, 'c')], entry(3, 'c'))).toHaveLength(2);
  });
});

describe('isSameLocalDay', () => {
  it("uses the browser's own day", () => {
    const lateEvening = new Date(2026, 11, 16, 23, 59).getTime();
    expect(isSameLocalDay(lateEvening, new Date(2026, 11, 16, 0, 1).getTime())).toBe(true);
    expect(isSameLocalDay(lateEvening, new Date(2026, 11, 17, 0, 1).getTime())).toBe(false);
  });
});
