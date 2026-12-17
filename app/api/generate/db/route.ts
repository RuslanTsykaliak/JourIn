// app/api/generate/db/route.ts
import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';
import { z } from 'zod';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/auth/lib/auth';
import { generatePromptText } from '@/app/utils/generatePromptText';
import { rateLimitMiddleware } from '@/app/lib/security';
import { MAX_POST_PROMPT_CHARS, PromptTooLongError } from '@/modules/posts/domain/postPrompt';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const fieldKey = z.string().regex(/^\w{1,64}$/, 'Invalid field name');

/** Seconds the host may run this route: the AI call below, plus a little for the rest. */
export const maxDuration = 30;
const AI_TIMEOUT_MS = 25_000;

// No field can be longer than the whole Post Prompt. The prompt itself is measured while it is built.
const fieldText = z.string().max(MAX_POST_PROMPT_CHARS);

const tooLongReply = () => NextResponse.json({ error: 'Entry is too long to turn into a post' }, { status: 413 });

// The post is built only from the entry the user just wrote, never from their history.
const generatePostBody = z.object({
  entry: z.record(fieldKey, fieldText).refine(fields => Object.keys(fields).length <= 100, 'Too many fields'),
  customTitles: z.record(fieldKey, fieldText).optional(),
  promptTemplate: fieldText.optional(),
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

  let prompt: string;
  try {
    prompt = generatePromptText(
      { whatWentWell: '', whatILearned: '', whatWouldDoDifferently: '', nextStep: '', ...entry },
      customTitles,
      promptTemplate || undefined,
      MAX_POST_PROMPT_CHARS
    );
  } catch (error) {
    if (error instanceof PromptTooLongError) {
      return tooLongReply();
    }
    return NextResponse.json({ error: 'Please fill out at least one journal entry' }, { status: 400 });
  }

  try {
    const chatCompletion = await groq.chat.completions.create(
      {
        messages: [{ role: 'user', content: prompt }],
        model: 'openai/gpt-oss-20b',
        include_reasoning: false,
      },
      // The user can try again, so the SDK must not: its own retries would outlast the browser's 30 seconds.
      { maxRetries: 0, signal: AbortSignal.timeout(AI_TIMEOUT_MS) }
    );
    const choice = chatCompletion.choices[0];
    if (choice?.finish_reason === 'length') {
      throw new Error('The model cut the post off');
    }
    const generatedPost = choice?.message?.content;
    if (!generatedPost?.trim()) {
      throw new Error('The model returned an empty post');
    }
    return NextResponse.json({ post: generatedPost });
  } catch (error) {
    console.error('Error generating post:', error);
    // Groq's own limit can be lower than ours.
    if ((error as { status?: unknown } | null)?.status === 413) {
      return tooLongReply();
    }
    return NextResponse.json({ error: 'Failed to generate post' }, { status: 500 });
  }
}
