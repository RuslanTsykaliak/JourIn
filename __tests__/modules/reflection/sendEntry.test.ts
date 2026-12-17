// US048: two attempts of 15 s, then keep the backup. Uses the real HTTP adapter and browser outbox.
import { sendEntry } from '@/modules/reflection/application/sendEntry';
import { httpJournalRepository } from '@/modules/reflection/adapters/httpJournalRepository';
import { localEntryOutbox } from '@/modules/reflection/adapters/localEntryOutbox';
import type { IdentifiedEntry } from '@/modules/reflection/domain/waitingEntries';

const ID = '6750a1b2c3d4e5f601234567';
const entry: IdentifiedEntry = {
  id: ID, timestamp: 1000, whatWentWell: 'Shipped it', whatILearned: '', whatWouldDoDifferently: '', nextStep: '',
};
const reply = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: () => Promise.resolve(body) });
const saved = () => reply(201, { ...entry, createdAt: new Date(1000).toISOString() });
const send = () => sendEntry(httpJournalRepository, localEntryOutbox, 'a', entry);
const backups = () => localEntryOutbox.list('a');

describe('sendEntry', () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = global.fetch = jest.fn();
    localEntryOutbox.put('a', entry);
  });
  afterEach(() => jest.useRealTimers());

  it('removes the backup only after the server confirmed', async () => {
    let finish!: (value: unknown) => void;
    fetchMock.mockReturnValue(new Promise(resolve => (finish = resolve)));
    const sending = send();
    await Promise.resolve();
    expect(backups()).toHaveLength(1);

    finish(saved());
    expect(await sending).toMatchObject({ ok: true, backupRemoved: true, entry: { id: ID, timestamp: 1000 } });
    expect(backups()).toHaveLength(0);
  });

  it('sends the id, the written time and the expected account', async () => {
    fetchMock.mockResolvedValue(saved());
    await send();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ id: ID, timestamp: 1000, expectedUserId: 'a' });
  });

  it('gives up after two attempts of 15 s without an answer', async () => {
    jest.useFakeTimers();
    fetchMock.mockReturnValue(new Promise(() => {}));
    const done = jest.fn();
    const sending = send().then(done);

    await jest.advanceTimersByTimeAsync(14_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    await jest.advanceTimersByTimeAsync(14_999);
    expect(done).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    await sending;

    expect(done).toHaveBeenCalledWith(expect.objectContaining({ ok: false, kind: 'retryable' }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(backups()).toEqual([{ status: 'waiting', entry }]);
  });

  it('the 15 s include reading the reply', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: () => new Promise(() => {}) });
    const sending = send();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await sending).toMatchObject({ ok: false, kind: 'retryable' });
    expect(backups()).toHaveLength(1);
  });

  it('a lost reply is sent again with the same id', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(saved());
    expect(await send()).toMatchObject({ ok: true });
    const ids = fetchMock.mock.calls.map(([, options]) => JSON.parse(options.body).id);
    expect(ids).toEqual([ID, ID]);
  });

  it.each([
    ['a server error', reply(500), 2, 'retryable', 'waiting'],
    ['a server-side timeout', reply(408), 2, 'retryable', 'waiting'],
    ['a 200 page that is not an entry', reply(200, {}), 2, 'retryable', 'waiting'],
    ['a 200 page that is not JSON', { ok: true, status: 200, json: () => Promise.reject(new SyntaxError()) }, 2, 'retryable', 'waiting'],
    ['too many requests', reply(429), 1, 'retryable', 'waiting'],
    ['a signed-out session', reply(401), 1, 'signed-out', 'waiting'],
    ['another account', reply(403, { code: 'wrong-account' }), 1, 'wrong-account', 'waiting'],
    ['an invalid entry', reply(400), 1, 'rejected', 'rejected'],
    ['an id of someone else', reply(409), 1, 'rejected', 'rejected'],
    ['an entry that is too large', reply(413), 1, 'rejected', 'rejected'],
  ])('keeps the backup after %s', async (_case, answer, attempts, kind, status) => {
    fetchMock.mockResolvedValue(answer);
    expect(await send()).toMatchObject({ ok: false, kind });
    expect(fetchMock).toHaveBeenCalledTimes(attempts);
    expect(backups()).toEqual([{ status, entry }]);
  });

  it('reports when another tab already finished the entry', async () => {
    fetchMock.mockImplementation(async () => {
      localEntryOutbox.remove('a', ID);
      return saved();
    });
    expect(await send()).toMatchObject({ ok: true, backupRemoved: false });
  });
});
