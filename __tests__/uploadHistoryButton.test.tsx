import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils';
import UploadHistoryButton from '../app/components/UploadHistoryButton';
import '@testing-library/jest-dom';

// Mock next-auth/react - same pattern as working tests
jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({
    data: {
      user: { email: 'test@example.com', id: 'test-user-id', name: 'Test User' }
    },
    status: 'authenticated'
  }))
}));

// Mock fetch
global.fetch = jest.fn();

// Mock FormData
global.FormData = jest.fn(() => ({
  append: jest.fn(),
  get: jest.fn(),
})) as any;

describe('UploadHistoryButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders upload button when user is authenticated', () => {
    render(<UploadHistoryButton />);
    
    const uploadButton = screen.getByRole('button', { name: /upload history/i });
    expect(uploadButton).toBeInTheDocument();
    expect(uploadButton).toHaveTextContent('Upload History');
  });

  test('does not render when user is not authenticated', () => {
    // Mock unauthenticated session
    const { useSession } = require('next-auth/react');
    useSession.mockReturnValue({ data: null, status: 'unauthenticated' });
    
    const { container } = render(<UploadHistoryButton />);
    
    expect(container.firstChild).toBeNull();
    
    // Restore authenticated session for other tests
    useSession.mockReturnValue({
      data: {
        user: { email: 'test@example.com', id: 'test-user-id', name: 'Test User' }
      },
      status: 'authenticated'
    });
  });

  test('shows uploading state during upload', async () => {
    // Mock a slow upload response
    (fetch as jest.Mock).mockImplementation(() => 
      new Promise(resolve => setTimeout(() => resolve({
        ok: true,
        json: () => Promise.resolve({
          message: 'Successfully uploaded 2 journal entries',
          entriesCount: 2
        })
      }), 100))
    );

    render(<UploadHistoryButton />);
    
    const uploadButton = screen.getByRole('button', { name: /upload history/i });
    const hiddenInput = screen.getByLabelText(/upload history file/i) as HTMLInputElement;
    
    // Create a mock file
    const file = new File(['# Test Content'], 'test.md', { type: 'text/markdown' });
    
    // Simulate file selection
    fireEvent.change(hiddenInput, { target: { files: [file] } });
    
    // Should show uploading state
    await waitFor(() => {
      expect(uploadButton).toHaveTextContent('Uploading...');
      expect(uploadButton).toBeDisabled();
    });
  });

  test('handles successful upload', async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ added: 2, skipped: 1, failed: 0 }),
    });
    const onImported = jest.fn();
    const reloadSpy = jest.fn();
    Object.defineProperty(window, 'location', { value: { reload: reloadSpy }, writable: true });

    render(<UploadHistoryButton onImported={onImported} />);
    const hiddenInput = screen.getByLabelText(/upload history file/i) as HTMLInputElement;
    const file = new File(['# Test Content'], 'test.md', { type: 'text/markdown' });
    // jsdom always reads a file input's value as '', so watch the writes instead.
    const valueSetter = jest.fn();
    Object.defineProperty(hiddenInput, 'value', { configurable: true, get: () => '', set: valueSetter });

    fireEvent.change(hiddenInput, { target: { files: [file] } });

    expect(await screen.findByRole('status')).toHaveTextContent('2 entries added, 1 already there, 0 could not be read.');
    expect(fetch).toHaveBeenCalledWith('/api/upload', {
      method: 'POST',
      body: expect.objectContaining({ append: expect.any(Function) }), // FormData is mocked at the top of this file
    });
    const form = (FormData as unknown as jest.Mock).mock.results.at(-1)!.value;
    expect(form.append).toHaveBeenCalledWith('file', file);
    expect(form.append).toHaveBeenCalledWith('tz', Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled(); // the history refreshes in place
    expect(valueSetter).toHaveBeenCalledWith(''); // the same file can be chosen again
  });

  test('does not refresh the history when nothing was added', async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ added: 0, skipped: 3, failed: 0 }),
    });
    const onImported = jest.fn();

    render(<UploadHistoryButton onImported={onImported} />);
    fireEvent.change(screen.getByLabelText(/upload history file/i), {
      target: { files: [new File(['x'], 'test.md', { type: 'text/markdown' })] },
    });

    expect(await screen.findByRole('status')).toHaveTextContent('0 entries added, 3 already there, 0 could not be read.');
    expect(onImported).not.toHaveBeenCalled();
  });

  test('shows the server error', async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ error: 'No valid journal entries found in file' }),
    });

    render(<UploadHistoryButton />);
    fireEvent.change(screen.getByLabelText(/upload history file/i), {
      target: { files: [new File(['x'], 'test.md', { type: 'text/markdown' })] },
    });

    expect(await screen.findByRole('status')).toHaveTextContent('No valid journal entries found in file');
  });

  test('refuses a file over 4 MB before uploading it', async () => {
    render(<UploadHistoryButton />);
    const big = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.md', { type: 'text/markdown' });

    fireEvent.change(screen.getByLabelText(/upload history file/i), { target: { files: [big] } });

    expect(await screen.findByRole('status')).toHaveTextContent('File too large. Maximum size is 4 MB.');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('handles upload error gracefully', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    
    (fetch as jest.Mock).mockRejectedValueOnce(new Error('Upload failed'));

    render(<UploadHistoryButton />);
    
    const hiddenInput = screen.getByLabelText(/upload history file/i) as HTMLInputElement;
    
    // Create a mock file
    const file = new File(['# Test Content'], 'test.md', { type: 'text/markdown' });
    
    // Simulate file selection
    fireEvent.change(hiddenInput, { target: { files: [file] } });
    
    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith('Upload error:', expect.any(Error));
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Upload failed. Please try again.');

    consoleSpy.mockRestore();
  });

  test('applies custom className correctly', () => {
    const { container } = render(<UploadHistoryButton className="custom-test-class" />);
    
    expect(container.firstChild).toHaveClass('custom-test-class');
  });

  test('button has correct accessibility attributes', () => {
    render(<UploadHistoryButton />);
    
    const uploadButton = screen.getByRole('button', { name: /upload history/i });
    
    expect(uploadButton).not.toBeDisabled();
  });

  test('file input accepts only markdown files', () => {
    render(<UploadHistoryButton />);
    
    const hiddenInput = screen.getByLabelText(/upload history file/i) as HTMLInputElement;
    
    expect(hiddenInput).toHaveAttribute('accept', '.md,.markdown');
  });

  test('button is disabled during upload', async () => {
    // Mock a slow upload response
    (fetch as jest.Mock).mockImplementation(() => 
      new Promise(resolve => setTimeout(() => resolve({
        ok: true,
        json: () => Promise.resolve({
          message: 'Successfully uploaded 2 journal entries',
          entriesCount: 2
        })
      }), 100))
    );

    render(<UploadHistoryButton />);
    
    const uploadButton = screen.getByRole('button', { name: /upload history/i });
    const hiddenInput = screen.getByLabelText(/upload history file/i);
    
    // Create a mock file
    const file = new File(['# Test Content'], 'test.md', { type: 'text/markdown' });
    
    // Simulate file selection
    fireEvent.change(hiddenInput, { target: { files: [file] } });
    
    // Check disabled state immediately after file selection
    expect(uploadButton).toBeDisabled();
    expect(uploadButton).toHaveAttribute('disabled');
  });
});
