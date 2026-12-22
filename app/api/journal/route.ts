// Never use type any or unknown in this file

import prisma from "@/app/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { JsonObject } from "@prisma/client/runtime/library";
import { rateLimitMiddleware, securityHeadersMiddleware, logSecurityEvent, validateSession } from "@/app/lib/security";
import { validateJSONInput } from "@/app/lib/input-validation";
import { MAX_ANSWER_LENGTH } from "@/modules/reflection/domain/entry";
import { isFocusName } from "@/modules/reflection/domain/focus";
import { isEntryId } from "@/modules/reflection/domain/entryId";
import { resolveWrittenTime } from "@/modules/reflection/domain/writtenTime";
import { z } from "zod";

const answerText = z.string().max(MAX_ANSWER_LENGTH);
const fieldKey = z.string().regex(/^\w{1,64}$/);

// Structure check only. Answers are plain text and are always rendered escaped, so ordinary
// writing such as "reason = time" or "<script> tags" must be accepted.
const journalEntryBody = z
  .object({
    whatWentWell: answerText.optional(),
    whatILearned: answerText.optional(),
    whatWouldDoDifferently: answerText.optional(),
    nextStep: answerText.optional(),
    timeJournaling: answerText.optional(),
    customTitles: z.record(fieldKey, answerText).optional(),
    id: z.string().refine(isEntryId).optional(),
    expectedUserId: z.string().min(1).max(64).optional(),
    // The Focus name when the entry was written (US055). A bad one is dropped, never refused: a 400 would mean
    // the entry is never saved. The Focus may be renamed or deleted by now, so it is not looked up.
    focus: z.string().trim().refine(isFocusName).optional().catch(undefined),
  })
  .catchall(z.union([answerText, z.number()])) // timestamp, userGoal, customField_* answers and titles
  // An id travels together with the written time and the account the entry belongs to (US047).
  .refine(body => body.id === undefined || (Number.isInteger(body.timestamp) && body.expectedUserId !== undefined));

const isDuplicateId = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';

export async function GET(request: NextRequest) {
  // Apply rate limiting
  const rateLimitResponse = rateLimitMiddleware(request);
  if (rateLimitResponse) {
    return securityHeadersMiddleware(rateLimitResponse);
  }

  // Validate session
  const session = await validateSession(request);
  if (session instanceof NextResponse) {
    return securityHeadersMiddleware(session);
  }

  const journalEntries = await prisma.journalEntry.findMany({
    where: {
      userId: session.user.id,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  const response = NextResponse.json(journalEntries);
  return securityHeadersMiddleware(response);
}

export async function POST(req: NextRequest) {
  // Apply rate limiting
  const rateLimitResponse = rateLimitMiddleware(req);
  if (rateLimitResponse) {
    return securityHeadersMiddleware(rateLimitResponse);
  }

  // Validate session
  const session = await validateSession(req);
  if (session instanceof NextResponse) {
    return securityHeadersMiddleware(session);
  }

  const requestData = await req.json().catch(() => null);

  // Validate input data
  const validation = validateJSONInput(requestData);
  const parsed = journalEntryBody.safeParse(requestData);
  if (!validation.valid || !parsed.success) {
    const error = validation.error || 'Invalid journal entry';
    logSecurityEvent('INVALID_JOURNAL_DATA', { error }, req);
    const errorResponse = NextResponse.json({ error }, { status: 400 });
    return securityHeadersMiddleware(errorResponse);
  }

  const { id, expectedUserId, focus } = parsed.data;
  // Compared only, never used to choose the owner: another tab may have switched accounts.
  if (id && expectedUserId !== session.user.id) {
    return securityHeadersMiddleware(
      NextResponse.json({ error: 'Another account is signed in', code: 'wrong-account' }, { status: 403 })
    );
  }

  const { whatWentWell, whatILearned, whatWouldDoDifferently, nextStep, customTitles, timeJournaling } = requestData;

  // Process the customTitles to include any custom field titles from the top level
  const processedCustomTitles: Record<string, unknown> = { ...(customTitles || {}) };
  const dynamicFields: Record<string, unknown> = {};

  // Look for custom field titles and values in the request data
  Object.keys(requestData).forEach(key => {
    if (key.startsWith('customField_') && typeof requestData[key] === 'string') {
      if (key.endsWith('_title')) {
        processedCustomTitles[key] = requestData[key];
      } else {
        dynamicFields[key] = requestData[key];
      }
    }
  });

  const saveFailed = (status: number) =>
    securityHeadersMiddleware(NextResponse.json({ error: 'Could not save the entry' }, { status }));

  let newEntry;
  try {
    newEntry = await prisma.journalEntry.create({
    data: {
      // Without an id, the database sets both, as before.
      ...(id && { id, createdAt: new Date(resolveWrittenTime(Number(parsed.data.timestamp), Date.now())) }),
      whatWentWell,
      whatILearned,
      whatWouldDoDifferently,
      nextStep,
      timeJournaling,
      customTitles: processedCustomTitles as JsonObject,
      dynamicFields: dynamicFields as JsonObject,
      ...(focus && { focus }),
      userId: session.user.id,
    },
    });
  } catch (error) {
    if (!id || !isDuplicateId(error)) {
      console.error('Failed to save journal entry:', error);
      return saveFailed(500);
    }
    // The unique _id already exists: a repeated save gets the stored entry, unchanged.
    try {
      const stored = await prisma.journalEntry.findFirst({ where: { id, userId: session.user.id } });
      return stored ? securityHeadersMiddleware(NextResponse.json(stored)) : saveFailed(409);
    } catch (lookupError) {
      console.error('Failed to look up a repeated journal entry:', lookupError);
      return saveFailed(500);
    }
  }

  const response = NextResponse.json(newEntry, { status: 201 });
  return securityHeadersMiddleware(response);
}
