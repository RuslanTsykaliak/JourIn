import { getServerSession } from 'next-auth/next';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authOptions } from '@/app/auth/lib/auth';
import prisma from '@/app/lib/prisma';
import {
  DEFAULT_QUESTION_KEYS,
  isDefaultKey,
  MAX_QUESTIONS,
  MAX_QUESTION_TITLE_LENGTH,
  QUESTION_ID_PATTERN,
} from '@/modules/reflection/domain/question';
import { isFocusName, MAX_FOCUSES } from '@/modules/reflection/domain/focus';
import { prismaQuestionStore } from '@/modules/reflection/adapters/prismaQuestionStore';

const store = prismaQuestionStore(prisma);

const questionSchema = z.object({
  id: z.string().regex(QUESTION_ID_PATTERN),
  title: z.string().max(MAX_QUESTION_TITLE_LENGTH),
  isDefault: z.boolean(),
  order: z.number().int().min(0),
  focuses: z.array(z.string().regex(QUESTION_ID_PATTERN)).max(MAX_QUESTIONS),
});

/** Focuses and ticks change only through this part of a save. Without it, the stored ones stay (US055). */
const focusId = z.string().regex(QUESTION_ID_PATTERN);
const focusList = z.array(z.object({ id: focusId, name: z.string().trim().refine(isFocusName) })).max(MAX_FOCUSES);
const focusChangesSchema = z.object({
  put: focusList,
  ticks: z
    .record(focusId, z.array(focusId).max(MAX_FOCUSES))
    .refine(ticks => Object.keys(ticks).length <= MAX_QUESTIONS),
  /** Template Questions the user removed (US057). */
  removedQuestions: z.array(z.string().regex(QUESTION_ID_PATTERN)).max(MAX_QUESTIONS).optional(),
  renamedFocuses: focusList.optional(),
  removedFocuses: z.array(focusId).max(MAX_FOCUSES).optional(),
  unusedQuestions: z.array(questionSchema.pick({ id: true, title: true })).max(MAX_QUESTIONS).optional(),
});

/** Every Default Question exactly once, flagged as default, and no id twice. */
const bodySchema = z.object({
  questions: z
    .array(questionSchema)
    .max(MAX_QUESTIONS)
    .refine(questions => new Set(questions.map(q => q.id)).size === questions.length)
    .refine(questions => questions.every(q => q.isDefault === isDefaultKey(q.id)))
    .refine(questions => DEFAULT_QUESTION_KEYS.every(id => questions.some(q => q.id === id))),
  focusChanges: focusChangesSchema.optional(),
  /** Missing in a tab opened before US062. */
  expectedUserId: z.string().min(1).max(64).optional(),
});

async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}

/** The signed-in user's Focuses, and Reflection Questions in order. The first load adds the Templates (US057). */
export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const loaded = await store.load(userId);
    if (!loaded) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json(loaded);
  } catch (error) {
    console.error('Error loading questions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * Replaces the signed-in user's Reflection Questions, and mirrors them to the old fields in the same update.
 * The `focuses` inside `questions` are never stored: only `focusChanges` changes a focus.
 */
export async function PUT(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid questions' }, { status: 400 });

  const { questions, focusChanges, expectedUserId } = parsed.data;
  // Compared only, never used to choose the owner: another tab may have switched accounts.
  if (expectedUserId !== undefined && expectedUserId !== userId) {
    return NextResponse.json({ error: 'Another account is signed in', code: 'wrong-account' }, { status: 403 });
  }

  try {
    return NextResponse.json(await store.save(userId, questions, focusChanges));
  } catch (error) {
    console.error('Error saving questions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
