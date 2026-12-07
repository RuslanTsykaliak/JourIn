import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE } from '@/modules/shared/domain/uploadLimit';

/** Uploads are checked for type and size only. Their text is never filtered (it is always rendered escaped). */
export function validateFileUpload(file: File): { valid: boolean; error?: string } {
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: UPLOAD_TOO_LARGE_MESSAGE };
  }

  // Check file extension
  const allowedExtensions = ['.md', '.markdown'];
  const fileName = file.name.toLowerCase();
  const hasValidExtension = allowedExtensions.some(ext => fileName.endsWith(ext));
  
  if (!hasValidExtension) {
    return { valid: false, error: 'Invalid file type. Only .md and .markdown files are allowed.' };
  }

  // Check MIME type
  const allowedMimeTypes = ['text/markdown', 'text/plain', 'application/octet-stream'];
  if (!allowedMimeTypes.includes(file.type) && file.type !== '') {
    return { valid: false, error: 'Invalid file type.' };
  }

  return { valid: true };
}

export function generateSecureFilename(originalName: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 15);
  const extension = originalName.toLowerCase().endsWith('.markdown') ? '.markdown' : '.md';
  return `journal_${timestamp}_${random}${extension}`;
}

export function validateJSONInput(data: unknown): { valid: boolean; error?: string } {
  if (typeof data !== 'object' || data === null) {
    return { valid: false, error: 'Invalid data format' };
  }

  // Check for potentially dangerous nested objects
  const dataString = JSON.stringify(data);
  if (dataString.length > 100000) { // 100KB limit
    return { valid: false, error: 'Data too large' };
  }

  // No keyword blocklist here: it rejected ordinary writing ("reason = time", "javascript: closures").
  // User text is never rendered as HTML (React escapes it), so structure and size are what we check.

  return { valid: true };
}
