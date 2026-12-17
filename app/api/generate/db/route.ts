// app/api/generate/db/route.ts
import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';
import { z } from 'zod';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/auth/lib/auth';
import { generatePromptText } from '@/app/utils/generatePromptText';
import { rateLimitMiddleware } from '@/app/lib/security';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const fieldKey = z.string().regex(/^\w{1,64}$/, 'Invalid field name');

// One day's entry is far below this; the cap keeps a single call from spending a large AI budget.
const MAX_PROMPT_INPUT_CHARS = 30_000;
const totalChars = (...records: (Record<string, string> | string | undefined)[]) =>
  records.reduce<number>((sum, value) => {
    if (!value) return sum;
    if (typeof value === 'string') return sum + value.length;
    return sum + Object.values(value).reduce((inner, text) => inner + text.length, 0);
  }, 0);

// The post is built only from the entry the user just wrote, never from their history.
const generatePostBody = z.object({
  entry: z.record(fieldKey, z.string().max(20_000)).refine(fields => Object.keys(fields).length <= 100, 'Too many fields'),
  customTitles: z.record(fieldKey, z.string().max(20_000)).optional(),
  promptTemplate: z.string().max(20_000).optional(),
});

export async function POST(req: NextRequest) {
  const rateLimited = rateLimitMiddleware(req);
  if (rateLimited) {
    return rateLimited;
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = generatePostBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { entry, customTitles, promptTemplate } = parsed.data;
  if (totalChars(entry, customTitles, promptTemplate) > MAX_PROMPT_INPUT_CHARS) {
    return NextResponse.json({ error: 'Entry is too long to turn into a post' }, { status: 413 });
  }

  let prompt: string;
  try {
    prompt = generatePromptText(
      { whatWentWell: '', whatILearned: '', whatWouldDoDifferently: '', nextStep: '', ...entry },
      customTitles,
      promptTemplate || undefined
    );
  } catch {
    return NextResponse.json({ error: 'Please fill out at least one journal entry' }, { status: 400 });
  }

  try {
    const chatCompletion = await groq.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'openai/gpt-oss-20b',
      include_reasoning: false,
    });
    const generatedPost = chatCompletion.choices[0]?.message?.content;
    if (!generatedPost?.trim()) {
      throw new Error('The model returned an empty post');
    }
    return NextResponse.json({ post: generatedPost });
  } catch (error) {
    console.error('Error generating post:', error);
    return NextResponse.json({ error: 'Failed to generate post' }, { status: 500 });
  }
}
