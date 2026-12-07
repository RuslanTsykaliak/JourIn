import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeedbackForm } from '@/app/components/FeedbackForm';

describe('FeedbackForm', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('The feedback form confirms or apologises (success)', async () => {
    fetchMock.mockResolvedValue({ ok: true });
    render(<FeedbackForm />);

    await userEvent.type(screen.getByPlaceholderText('Your feedback...'), 'Love it');
    await userEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));

    expect(await screen.findByText('Thank you for your feedback!')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Your feedback...')).toHaveValue('');
    expect(fetchMock).toHaveBeenCalledWith('/api/feedback', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ content: 'Love it' }),
    }));
  });

  it.each([
    ['the server refuses', () => fetchMock.mockResolvedValue({ ok: false })],
    ['the network fails', () => fetchMock.mockRejectedValue(new Error('offline'))],
  ])('The feedback form confirms or apologises (failure: %s)', async (_case, arrange) => {
    arrange();
    render(<FeedbackForm />);

    await userEvent.type(screen.getByPlaceholderText('Your feedback...'), 'Love it');
    await userEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));

    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Submit Feedback' })).toBeEnabled());
    expect(screen.getByPlaceholderText('Your feedback...')).toHaveValue('Love it');
  });
});
