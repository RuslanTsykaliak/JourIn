// Never use type any or unknown in this file

import prisma from "@/app/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { JsonObject } from "@prisma/client/runtime/library";
import { rateLimitMiddleware, securityHeadersMiddleware, logSecurityEvent, validateSession } from "@/app/lib/security";
import { validateJSONInput } from "@/app/lib/input-validation";
import { z } from "zod";

const answerText = z.string().max(20_000);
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
  })
  .catchall(z.union([answerText, z.number()])); // timestamp, userGoal, customField_* answers and titles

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

  let newEntry;
  try {
    newEntry = await prisma.journalEntry.create({
    data: {
      whatWentWell,
      whatILearned,
      whatWouldDoDifferently,
      nextStep,
      timeJournaling,
      customTitles: processedCustomTitles as JsonObject,
      dynamicFields: dynamicFields as JsonObject,
      userId: session.user.id,
    },
    });
  } catch (error) {
    console.error('Failed to save journal entry:', error);
    return securityHeadersMiddleware(NextResponse.json({ error: 'Could not save the entry' }, { status: 500 }));
  }

  const response = NextResponse.json(newEntry, { status: 201 });
  return securityHeadersMiddleware(response);
}
