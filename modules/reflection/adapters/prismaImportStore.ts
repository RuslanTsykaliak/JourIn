import prisma from '@/app/lib/prisma';
import type { ImportStore } from '../ports/ImportStore';

/** Upload storage: reads a time window and adds rows. Never updates or deletes. */
export const prismaImportStore: ImportStore = {
  async listBetween(userId, from, to) {
    return prisma.journalEntry.findMany({
      where: { userId, createdAt: { gte: from, lte: to } },
    });
  },

  async create(userId, data) {
    await prisma.journalEntry.create({ data: { userId, ...data } });
  },
};
