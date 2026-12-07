import type { CustomTitles } from '@/app/types';

/** A signed-in entry as stored (the JournalEntry row). */
export type StoredEntryRow = {
  createdAt: Date;
  whatWentWell: string | null;
  whatILearned: string | null;
  whatWouldDoDifferently: string | null;
  nextStep: string | null;
  timeJournaling: string | null;
  customTitles: unknown;
  dynamicFields: unknown;
};

export type NewStoredEntry = {
  createdAt: Date;
  whatWentWell: string;
  whatILearned: string;
  whatWouldDoDifferently: string;
  nextStep: string;
  timeJournaling: string;
  customTitles: CustomTitles;
  dynamicFields: Record<string, string>;
};

/** Where uploaded entries go. Only reads and adds: an import never updates or deletes. */
export interface ImportStore {
  /** The user's entries with createdAt in [from, to]. */
  listBetween(userId: string, from: Date, to: Date): Promise<StoredEntryRow[]>;
  create(userId: string, data: NewStoredEntry): Promise<void>;
}
