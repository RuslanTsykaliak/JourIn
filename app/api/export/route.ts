import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '../../lib/prisma';
import { rateLimitMiddleware, securityHeadersMiddleware, logSecurityEvent, validateSession } from '../../lib/security';
import { encodeHistory } from '@/modules/reflection/domain/markdownCodec';
import { storedRowToEntry } from '@/modules/reflection/application/importHistory';
import { isValidTimeZone, nextDay, zonedFilenameStamp, zonedStartOfDay } from '@/modules/shared/domain/zonedTime';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const exportQuery = z.object({
  tz: z.string().refine(isValidTimeZone),
  fromDate: z.string().regex(DAY).optional(),
  toDate: z.string().regex(DAY).optional(),
});

export async function GET(request: NextRequest) {
  try {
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

    const { searchParams } = new URL(request.url);
    const parsed = exportQuery.safeParse({
      tz: searchParams.get('tz') ?? undefined,
      fromDate: searchParams.get('fromDate') || undefined,
      toDate: searchParams.get('toDate') || undefined,
    });
    if (!parsed.success) {
      return securityHeadersMiddleware(NextResponse.json({ error: 'Invalid export request' }, { status: 400 }));
    }
    const { tz, fromDate, toDate } = parsed.data;

    // Log export access
    logSecurityEvent('DATA_EXPORT', { format: 'markdown' }, request);

    // Whole days in the user's time zone.
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (fromDate) createdAt.gte = new Date(zonedStartOfDay(fromDate, tz));
    if (toDate) createdAt.lt = new Date(zonedStartOfDay(nextDay(toDate), tz));

    const rows = await prisma.journalEntry.findMany({
      where: {
        userId: session.user.id,
        ...(Object.keys(createdAt).length > 0 && { createdAt }),
      },
      orderBy: { createdAt: 'desc' },
    });

    const markdownContent = encodeHistory(rows.map(storedRowToEntry), tz);
    const filename = `journal-history-${zonedFilenameStamp(Date.now(), tz)}.md`;

    const response = new NextResponse(markdownContent, {
      headers: {
        'Content-Type': 'text/markdown',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
    return securityHeadersMiddleware(response);
  } catch (error) {
    console.error('Export error:', error);
    logSecurityEvent('EXPORT_ERROR', { error: error instanceof Error ? error.message : 'Unknown error' }, request);

    const errorResponse = NextResponse.json({ error: 'Failed to export journal entries' }, { status: 500 });
    return securityHeadersMiddleware(errorResponse);
  }
}
