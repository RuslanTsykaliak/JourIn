import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimitMiddleware, securityHeadersMiddleware, logSecurityEvent, validateSession } from '../../lib/security';
import { validateFileUpload } from '../../lib/input-validation';
import { importHistory } from '@/modules/reflection/application/importHistory';
import { prismaImportStore } from '@/modules/reflection/adapters/prismaImportStore';
import { isValidTimeZone } from '@/modules/shared/domain/zonedTime';

const uploadForm = z.object({ tz: z.string().refine(isValidTimeZone) });

export async function POST(request: NextRequest) {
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

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return securityHeadersMiddleware(NextResponse.json({ error: 'No file provided' }, { status: 400 }));
    }

    // Type and size only: the text itself is never filtered.
    const fileValidation = validateFileUpload(file);
    if (!fileValidation.valid) {
      logSecurityEvent('INVALID_FILE_UPLOAD', { fileName: file.name, fileSize: file.size, error: fileValidation.error }, request);
      return securityHeadersMiddleware(NextResponse.json({ error: fileValidation.error }, { status: 400 }));
    }

    const form = uploadForm.safeParse({ tz: formData.get('tz') ?? undefined });
    if (!form.success) {
      return securityHeadersMiddleware(NextResponse.json({ error: 'Invalid upload request' }, { status: 400 }));
    }

    const result = await importHistory(prismaImportStore, {
      text: await file.text(),
      tz: form.data.tz,
      userId: session.user.id,
    });

    if ('error' in result) {
      return securityHeadersMiddleware(
        NextResponse.json({ error: 'No valid journal entries found in file' }, { status: 400 })
      );
    }

    return securityHeadersMiddleware(NextResponse.json(result));
  } catch (error) {
    console.error('Upload error:', error);
    logSecurityEvent('UPLOAD_ERROR', { error: error instanceof Error ? error.message : 'Unknown error' }, request);

    const errorResponse = NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    return securityHeadersMiddleware(errorResponse);
  }
}
