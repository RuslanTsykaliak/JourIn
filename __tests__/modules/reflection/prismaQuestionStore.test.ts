/** @jest-environment node */
import { prismaQuestionStore } from '@/modules/reflection/adapters/prismaQuestionStore';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';

function fakePrisma() {
  return {
    user: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };
}
type FakePrisma = ReturnType<typeof fakePrisma>;
const storeOf = (prisma: FakePrisma) => prismaQuestionStore(prisma as unknown as Parameters<typeof prismaQuestionStore>[0]);

describe('prismaQuestionStore (used by the move script)', () => {
  it('reads every user page by page, by id', async () => {
    const prisma = fakePrisma();
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: `u${String(i).padStart(3, '0')}`, questions: [] }));
    prisma.user.findMany.mockResolvedValueOnce(page1).mockResolvedValueOnce([{ id: 'u100', questions: [] }]);

    const ids: string[] = [];
    for await (const user of storeOf(prisma).users()) ids.push(user.id);

    expect(ids).toHaveLength(101);
    const select = { id: true, questions: true, customTitles: true, additionalFields: true };
    expect(prisma.user.findMany).toHaveBeenNthCalledWith(1, { select, orderBy: { id: 'asc' }, take: 100 });
    expect(prisma.user.findMany).toHaveBeenNthCalledWith(2, { select, orderBy: { id: 'asc' }, take: 100, cursor: { id: 'u099' }, skip: 1 });
  });

  it('writes a user only while they have no questions, in one guarded update', async () => {
    const prisma = fakePrisma();
    const questions = questionsFromLegacy(null, ['customField_1']);
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const store = storeOf(prisma);

    expect(await store.moveUser('u1', questions)).toBe(true);
    expect(await store.moveUser('u1', questions)).toBe(false);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', OR: [{ questions: { isSet: false } }, { questions: { isEmpty: true } }] },
      data: { questions: { set: questions } },
    });
  });

  it('undo empties every list, so the old fields are read again', async () => {
    const prisma = fakePrisma();
    prisma.user.updateMany.mockResolvedValue({ count: 4 });

    expect(await storeOf(prisma).undoAll()).toBe(4);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ data: { questions: { set: [] } } });
  });
});
