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

  return (
    <JournalingForm
      journalEntries={journalEntries}
      onJournalEntriesChange={setJournalEntries}
      customTitles={mockCustomTitles}
      onCustomTitleChange={() => {}}
      additionalFields={additionalFields}
      setAdditionalFields={setAdditionalFields}
    />
  );
};

describe('JournalingForm', () => {
  it('adds a title and description field when Add question is clicked', () => {
    render(<TestJournalingForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));
    const newFieldTitle = screen.getByText('New Field');
    const descriptionTextarea = screen.getByPlaceholderText('Description');
    expect(newFieldTitle).toBeInTheDocument();
    expect(descriptionTextarea).toBeInTheDocument();
  });

  it('removes the title and description field when the minus button is clicked', () => {
    render(<TestJournalingForm />);

    // Add a field
    fireEvent.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));

    // Check that the field is there
    const newFieldTitle = screen.getByText('New Field');
    const descriptionTextarea = screen.getByPlaceholderText('Description');
    expect(newFieldTitle).toBeInTheDocument();
    expect(descriptionTextarea).toBeInTheDocument();

    // The remove button is always shown on an extra question
    fireEvent.click(screen.getByRole('button', { name: 'Remove question "New Field"' }));

    // Check that the field is gone
    expect(newFieldTitle).not.toBeInTheDocument();
    expect(descriptionTextarea).not.toBeInTheDocument();
  });

  
});