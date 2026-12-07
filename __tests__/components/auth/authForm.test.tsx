import { render, screen, waitFor } from '../../test-utils'; // Use custom render
import userEvent from '@testing-library/user-event';
import AuthForm from '@/app/auth/components/AuthForm';
import { signIn } from 'next-auth/react';

// Mock parts of next-auth/react
jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'), // Import and retain default behavior
  signIn: jest.fn(), // Mock signIn specifically
}));
import { useRouter, useSearchParams } from 'next/navigation';

// Mock next-auth/react


// Mock next/navigation
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

const mockSignIn = signIn as jest.Mock;
const mockUseRouter = useRouter as jest.Mock;
const mockUseSearchParams = useSearchParams as jest.Mock;

describe('AuthForm Component - Login Functionality', () => {
  let mockPush: jest.Mock;

  beforeEach(() => {
    mockSignIn.mockReset();
    mockPush = jest.fn();
    mockUseRouter.mockReturnValue({ push: mockPush });
    mockUseSearchParams.mockReturnValue({
      get: jest.fn().mockReturnValue(null), // No token by default
    });
  });

  afterEach(() => {
    // No timer cleanup needed if not using fake timers
  });

  it('renders the login form', () => {
    render(<AuthForm />);
    expect(screen.getByRole('heading', { name: /login/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /login/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/name/i)).not.toBeInTheDocument(); // Ensure name field is not present in login mode
  });

  it('calls signIn with credentials on form submission', async () => {
    mockSignIn.mockImplementation(() =>
      Promise.resolve({ ok: true, error: null })
    );

    render(<AuthForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), 'test@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /login/i }));

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        redirect: false,
        email: 'test@example.com',
        password: 'password123',
      });
      expect(mockPush).toHaveBeenCalledWith('/');
    });
  });

  it.each([['CredentialsSignin'], ['User not found.'], ['Invalid password']])(
    'shows the same generic message whatever the sign-in error is (%s)',
    async (serverError) => {
      mockSignIn.mockResolvedValue({ ok: false, error: serverError });

      render(<AuthForm />);
      const user = userEvent.setup();

      await user.type(screen.getByLabelText(/email/i), 'wrong@example.com');
      await user.type(screen.getByLabelText(/password/i), 'wrongpass');
      await user.click(screen.getByRole('button', { name: /login/i }));

      expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
      expect(screen.queryByText(serverError)).not.toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    }
  );

  it('displays an error message on failed login', async () => {
    mockSignIn.mockImplementation(() =>
      Promise.resolve({ ok: false, error: 'Invalid credentials' })
    );

    render(<AuthForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), 'wrong@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /login/i }));

    await waitFor(async () => {
      expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('clears error message on new input', async () => {
    mockSignIn
      .mockImplementationOnce(() => Promise.resolve({ ok: false, error: 'Invalid credentials' }));

    render(<AuthForm />);
    const user = userEvent.setup();

    // First attempt with wrong credentials
    await user.type(screen.getByLabelText(/email/i), 'wrong@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: /login/i }));

    await waitFor(async () => {
      expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
    });

    // New input should clear the error
    await user.clear(screen.getByLabelText(/email/i));
    await user.type(screen.getByLabelText(/email/i), 'test@example.com');

    // The error should be gone now
    expect(screen.queryByText('Invalid email or password.')).not.toBeInTheDocument();
  });
});