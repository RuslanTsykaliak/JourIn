import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import JournalingForm from '../app/components/journalingForm';
import '@testing-library/jest-dom';

const mockCustomTitles = {
  whatWentWell: 'What went well today?',
  whatILearned: 'What did I learn today?',
  whatWouldDoDifferently: 'What would I do differently?',
  nextStep: 'What’s my next step?',
};

const TestJournalingForm = ({ initialJournalEntries = {} }) => {
  const [journalEntries, setJournalEntries] = useState({
    whatWentWell: '',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: '',
    ...initialJournalEntries,
  });
  const [additionalFields, setAdditionalFields] = useState<string[]>([]);
  const [customTitles, setCustomTitles] = useState(mockCustomTitles);

  const handleCustomTitleChange = (key: string, value: string) => {
    setCustomTitles(prev => ({ ...prev, [key]: value }));
  };

  return (
    <JournalingForm
      journalEntries={journalEntries}
      onJournalEntriesChange={setJournalEntries}
      customTitles={customTitles}
      onCustomTitleChange={handleCustomTitleChange}
      additionalFields={additionalFields}
      setAdditionalFields={setAdditionalFields}
    />
  );
};

describe('DEV_JournalingForm', () => {
  it('shows the remove button for a question with text, and hides it while typing', () => {
    render(<TestJournalingForm />);
    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');

    // Add a custom field
    fireEvent.mouseEnter(whatWentWellTextarea.closest('[data-testid^="sortable-item-"]')!);
    fireEvent.click(screen.getByText('+'));

    const newFieldTextarea = screen.getByPlaceholderText('Description');
    const sortableItem = newFieldTextarea.closest('[data-testid^="sortable-item-"]')!;
    fireEvent.change(newFieldTextarea, { target: { value: 'Some text' } });

    // US029: a question with text can be removed too.
    fireEvent.mouseEnter(sortableItem);
    expect(screen.getByRole('button', { name: 'Remove question "New Field"' })).toBeInTheDocument();

    // But not while the user is typing in it.
    fireEvent.focus(newFieldTextarea);
    expect(screen.queryByRole('button', { name: /remove question/i })).not.toBeInTheDocument();
  });

  it('names the remove button "Remove question" when the title was cleared', () => {
    render(<TestJournalingForm />);
    const whatWentWellTextarea = screen.getByPlaceholderText('Reflect on your achievements and positive experiences...');
    fireEvent.mouseEnter(whatWentWellTextarea.closest('[data-testid^="sortable-item-"]')!);
    fireEvent.click(screen.getByText('+'));

    fireEvent.doubleClick(screen.getByText('New Field'));
    const titleInput = screen.getByDisplayValue('New Field');
    fireEvent.change(titleInput, { target: { value: '  ' } });
    fireEvent.blur(titleInput);

    const sortableItem = screen.getByPlaceholderText('Description').closest('[data-testid^="sortable-item-"]')!;
    fireEvent.mouseEnter(sortableItem);
    expect(screen.getByRole('button', { name: 'Remove question' })).toBeInTheDocument();
  });

  it('allows editing of an editable title', () => {
    render(<TestJournalingForm />);
    const titleElement = screen.getByText('What went well today?');

    // Double-click to enter edit mode
    fireEvent.doubleClick(titleElement);

    const inputElement = screen.getByDisplayValue('What went well today?');
    expect(inputElement).toBeInTheDocument();

    // Change the title
    fireEvent.change(inputElement, { target: { value: 'A new title' } });
    expect(inputElement).toHaveValue('A new title');

    // Press Enter to save
    fireEvent.keyDown(inputElement, { key: 'Enter', code: 'Enter' });

    // The new title should be displayed
    expect(screen.getByText('A new title')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('A new title')).not.toBeInTheDocument(); // Input field should be gone
  });
});
