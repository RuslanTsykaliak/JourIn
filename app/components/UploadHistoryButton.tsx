'use client';

import React, { useState } from 'react';
import { useSession } from 'next-auth/react';
import SharedButton from './SharedButton';
import { browserTimeZone } from '@/modules/shared/ui/browserTimeZone';
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE } from '@/modules/shared/domain/uploadLimit';

interface UploadHistoryButtonProps {
  className?: string;
  /** Called when the upload added entries, so the history can refresh in place. */
  onImported?: () => void;
}

export default function UploadHistoryButton({ className = '', onImported }: UploadHistoryButtonProps) {
  const { data: session } = useSession();
  const [isUploading, setIsUploading] = useState(false);
  const [status, setStatus] = useState('');

  if (!session) {
    return null;
  }

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setStatus('');

    if (file.size > MAX_UPLOAD_BYTES) {
      setStatus(UPLOAD_TOO_LARGE_MESSAGE);
      input.value = '';
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('tz', browserTimeZone());

      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        setStatus(typeof result?.error === 'string' ? result.error : 'Upload failed. Please try again.');
        return;
      }

      const { added = 0, skipped = 0, failed = 0 } = result as { added?: number; skipped?: number; failed?: number };
      setStatus(`${added} ${added === 1 ? 'entry' : 'entries'} added, ${skipped} already there, ${failed} could not be read.`);
      if (added > 0) onImported?.();
    } catch (error) {
      console.error('Upload error:', error);
      setStatus('Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      input.value = ''; // the same file can be chosen again
    }
  };

  return (
    <div className={`relative ${className}`}>
      <input
        type="file"
        accept=".md,.markdown"
        onChange={handleFileUpload}
        disabled={isUploading}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        id="upload-history-input"
        aria-label="Upload history file"
      />
      <SharedButton onClick={() => document.getElementById('upload-history-input')?.click()} disabled={isUploading}>
        {isUploading ? (
          <>
            <svg
              className="animate-spin -ml-1 mr-2 h-4 w-4 text-gray-700"
              fill="none"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            Uploading...
          </>
        ) : 'Upload History'}
      </SharedButton>
      {status && (
        <p role="status" className="mt-2 text-sm text-gray-300">
          {status}
        </p>
      )}
    </div>
  );
}
