import { getServerSession } from 'next-auth/next';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authOptions } from '@/app/auth/lib/auth';
import prisma from '@/app/lib/prisma';
import {
  DEFAULT_QUESTION_KEYS,
  MAX_QUESTIONS,
  MAX_QUESTION_TITLE_LENGTH,
  QUESTION_ID_PATTERN,
} from '@/modules/reflection/domain/question';
import { prismaQuestionStore } from '@/modules/reflection/adapters/prismaQuestionStore';

const store = prismaQuestionStore(prisma);
const isDefaultKey = (id: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(id);

const questionSchema = z.object({
  id: z.string().regex(QUESTION_ID_PATTERN),
  title: z.string().max(MAX_QUESTION_TITLE_LENGTH),
  isDefault: z.boolean(),
  order: z.number().int().min(0),
  focuses: z.array(z.string().regex(QUESTION_ID_PATTERN)).max(MAX_QUESTIONS),
});

/** Every Default Question exactly once, flagged as default, and no id twice. */
const bodySchema = z.object({
  questions: z
    .array(questionSchema)
    .max(MAX_QUESTIONS)
    .refine(questions => new Set(questions.map(q => q.id)).size === questions.length)
    .refine(questions => questions.every(q => q.isDefault === isDefaultKey(q.id)))
    .refine(questions => DEFAULT_QUESTION_KEYS.every(id => questions.some(q => q.id === id))),
});

async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}

/** The signed-in user's Reflection Questions in order. Derived from the old fields until moved; never writes. */
export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const questions = await store.load(userId);
    if (!questions) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json({ questions });
  } catch (error) {
    console.error('Error loading questions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Replaces the signed-in user's Reflection Questions, and mirrors them to the old fields in the same update. */
export async function PUT(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid questions' }, { status: 400 });

  try {
    const questions = await store.save(userId, parsed.data.questions);
    return NextResponse.json({ questions });
  } catch (error) {
    console.error('Error saving questions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
