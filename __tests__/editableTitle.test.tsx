import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditableTitle from '../app/components/editableTitle';
import JournalingForm from '../app/components/journalingForm';

const HINT_CLICK = '(Double-click to edit)';
const HINT_TAP = '(Double-tap to edit)';

/** The hint element the title points at with aria-describedby. */
function hintFor(titleText: string): HTMLElement {
  const title = screen.getByText(titleText);
  const id = title.getAttribute('aria-describedby');
  expect(id).toBeTruthy();
  const hint = document.getElementById(id!);
  expect(hint).not.toBeNull();
  return hint!;
}

function expectHintShown(hint: HTMLElement) {
  expect(hint).toHaveClass('visible');
  expect(hint).not.toHaveClass('invisible');
}

function expectHintHidden(hint: HTMLElement) {
  expect(hint).toHaveClass('invisible');
  expect(hint).not.toHaveClass('visible');
}

function expectHintInFlow(hint: HTMLElement) {
  // jsdom has no layout: the hint must not be positioned out of the card or forced onto one long line.
  for (const cls of ['absolute', 'fixed', 'left-full', 'whitespace-nowrap']) {
    expect(hint).not.toHaveClass(cls);
  }
  expect(hint).toHaveClass('whitespace-normal');
}

const CARD_TITLES = {
  whatWentWell: 'What went well today?',
  whatILearned: 'What did I learn today?',
  whatWouldDoDifferently: 'What would I do differently?',
  nextStep: 'What’s my next step?',
};

function CardForm() {
  const [journalEntries, setJournalEntries] = useState({ whatWentWell: '', whatILearned: '', whatWouldDoDifferently: '', nextStep: '' });
  const [additionalFields, setAdditionalFields] = useState<string[]>([]);
  const [customTitles, setCustomTitles] = useState(CARD_TITLES);
  return (
    <JournalingForm
      journalEntries={journalEntries}
      onJournalEntriesChange={setJournalEntries}
      customTitles={customTitles}
      onCustomTitleChange={(key, value) => setCustomTitles(prev => ({ ...prev, [key]: value }))}
      additionalFields={additionalFields}
      setAdditionalFields={setAdditionalFields}
    />
  );
}

describe('US035: the edit hint stays inside the question card', () => {
  it('Hint appears inside the card on hover', async () => {
    const user = userEvent.setup();
    render(<CardForm />);
    const card = screen.getByTestId('sortable-item-whatILearned');
    const hint = hintFor('What did I learn today?');
    expectHintHidden(hint);

    await user.hover(screen.getByText('What did I learn today?'));

    expectHintShown(hint);
    expect(hint).toHaveTextContent('Double-click to edit');
    expect(card).toContainElement(hint);
    expectHintInFlow(hint);
    // The hint is its own line, not part of the title text.
    expect(screen.getByText('What did I learn today?')).not.toContainElement(hint);

    await user.unhover(screen.getByText('What did I learn today?'));
    expectHintHidden(hint);
  });

  it('Hint appears on keyboard focus', async () => {
    const user = userEvent.setup();
    render(<EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" />);
    const title = screen.getByText('My Awesome Title');
    const hint = hintFor('My Awesome Title');
    expectHintHidden(hint);

    await user.tab();

    expect(title).toHaveFocus();
    expectHintShown(hint);
    expect(title).toHaveAccessibleDescription(/Double-click to edit/);

    await user.tab();
    expect(title).not.toHaveFocus();
    expectHintHidden(hint);
  });

  it('Hint does not cover the remove button', async () => {
    const user = userEvent.setup();
    render(<CardForm />);
    await user.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));
    const remove = screen.getByRole('button', { name: 'Remove question "New Field"' });
    const hint = hintFor('New Field');

    await user.hover(screen.getByText('New Field'));

    expectHintShown(hint);
    expectHintInFlow(hint);
    expect(remove).toBeVisible();
    expect(hint).not.toContainElement(remove);
    expect(remove).not.toContainElement(hint);

    await user.click(remove);
    expect(screen.queryByText('New Field')).not.toBeInTheDocument();
  });

  it('shows "Double-click" for mouse and "Double-tap" for touch, chosen by pointer variant', () => {
    render(<EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" />);
    const hint = hintFor('My Awesome Title');

    const click = within(hint).getByText(HINT_CLICK);
    const tap = within(hint).getByText(HINT_TAP);
    expect(click).toHaveClass('pointer-coarse:hidden');
    expect(click).not.toHaveClass('hidden');
    expect(tap).toHaveClass('hidden', 'pointer-coarse:inline');
    // On touch the hint is always shown (no hover there).
    expect(hint).toHaveClass('pointer-coarse:visible');
  });

  it('keeps the hint while the title is focused after the mouse leaves, and hides it when both end', () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    render(<EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" onFocus={onFocus} onBlur={onBlur} />);
    const title = screen.getByText('My Awesome Title');
    const hint = hintFor('My Awesome Title');

    fireEvent.mouseEnter(title);
    fireEvent.focus(title);
    fireEvent.mouseLeave(title);
    expectHintShown(hint); // still focused
    fireEvent.blur(title);
    expectHintHidden(hint);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('Enter on the focused title opens the editor without bubbling to drag handlers', async () => {
    const parentKeyDown = jest.fn();
    const user = userEvent.setup();
    render(
      <div onKeyDown={parentKeyDown}>
        <EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" />
      </div>
    );

    await user.tab();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(screen.getByRole('textbox')).toHaveValue('My Awesome Title');
    expect(parentKeyDown).not.toHaveBeenCalled();
  });

  it.each([['Enter'], ['Escape']])('%s in the title input returns focus to the title and reports blur', async (key) => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    const user = userEvent.setup();
    render(<EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" onFocus={onFocus} onBlur={onBlur} />);

    fireEvent.doubleClick(screen.getByText('My Awesome Title'));
    expect(screen.getByRole('textbox')).toHaveFocus();
    onBlur.mockClear();

    await user.keyboard(`{${key}}`);

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('My Awesome Title')).toHaveFocus();
    expect(onBlur).toHaveBeenCalled();
  });

  it('Enter in the title input saves once', async () => {
    const onSave = jest.fn();
    const user = userEvent.setup();
    render(<EditableTitle initialValue="My Awesome Title" onSave={onSave} fieldKey="t" />);

    fireEvent.doubleClick(screen.getByText('My Awesome Title'));
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'New{Enter}');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('New');
  });

  it('does not render the hint while editing, and it is not stuck after editing ends', () => {
    render(<EditableTitle initialValue="My Awesome Title" onSave={jest.fn()} fieldKey="t" />);
    const title = screen.getByText('My Awesome Title');
    fireEvent.focus(title);
    fireEvent.doubleClick(title);

    expect(screen.queryByText(HINT_CLICK)).not.toBeInTheDocument();

    fireEvent.blur(screen.getByRole('textbox'));
    expectHintHidden(hintFor('My Awesome Title'));
  });
});


describe('EditableTitle', () => {
  const initialValue = 'My Awesome Title';
  const placeholderText = 'Enter title here';
  const mockOnSave = jest.fn();
  const mockOnFocus = jest.fn();
  const mockOnBlur = jest.fn();

  beforeEach(() => {
    mockOnSave.mockClear();
    mockOnFocus.mockClear();
    mockOnBlur.mockClear();
  });

  it('renders the initial value correctly', () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    expect(screen.getByText(initialValue)).toBeInTheDocument();
  });

  it('enters edit mode on double click', () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);
    expect(screen.getByDisplayValue(initialValue)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('saves new value on blur', async () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        onBlur={mockOnBlur}
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'New Title' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(mockOnSave).toHaveBeenCalledTimes(1);
      expect(mockOnSave).toHaveBeenCalledWith('New Title');
    });
    expect(mockOnBlur).toHaveBeenCalledTimes(1);
    expect(screen.getByText('New Title')).toBeInTheDocument();
  });

  it('saves new value on Enter key press', async () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Another Title' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(mockOnSave).toHaveBeenCalledTimes(1);
      expect(mockOnSave).toHaveBeenCalledWith('Another Title');
    });
    expect(screen.getByText('Another Title')).toBeInTheDocument();
  });

  it('reverts to initial value on Escape key press', () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Temporary Change' } });
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' });

    expect(mockOnSave).not.toHaveBeenCalled();
    expect(screen.getByText(initialValue)).toBeInTheDocument();
  });

  it('displays placeholder when initialValue is empty', () => {
    render(
      <EditableTitle
        initialValue=""
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    expect(screen.getByText(placeholderText)).toBeInTheDocument();
    expect(screen.getByText(placeholderText)).toHaveClass('italic');
  });

  it('displays placeholder when current value becomes empty after editing', async () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(mockOnSave).toHaveBeenCalledWith('');
    });
    expect(screen.getByText(placeholderText)).toBeInTheDocument();
    expect(screen.getByText(placeholderText)).toHaveClass('italic');
  });

  it('calls onFocus when input is focused', () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        onFocus={mockOnFocus}
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan); // This will focus the input
    expect(mockOnFocus).toHaveBeenCalledTimes(1);
  });

  it('does not save if value is unchanged on blur', async () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    // No change to input value
    fireEvent.blur(input);

    await waitFor(() => {
      expect(mockOnSave).not.toHaveBeenCalled();
    });
    expect(screen.getByText(initialValue)).toBeInTheDocument();
  });

  it('does not save if value is unchanged on Enter', async () => {
    render(
      <EditableTitle
        initialValue={initialValue}
        onSave={mockOnSave}
        fieldKey="testTitle"
        placeholder={placeholderText}
      />
    );
    const titleSpan = screen.getByText(initialValue);
    fireEvent.doubleClick(titleSpan);

    const input = screen.getByDisplayValue(initialValue) as HTMLInputElement;
    // No change to input value
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(mockOnSave).not.toHaveBeenCalled();
    });
    expect(screen.getByText(initialValue)).toBeInTheDocument();
  });
});

describe('US035: the title inside a draggable question card', () => {
  const cardLabel = (titleText: string) => screen.getByText(titleText).closest('label')!;

  it.each([['Enter'], ['Escape']])('after %s in the title input the card can be dragged again once focus leaves', async (key) => {
    const user = userEvent.setup();
    render(<CardForm />);
    expect(cardLabel('What did I learn today?')).toHaveClass('cursor-grab');

    fireEvent.doubleClick(screen.getByText('What did I learn today?'));
    act(() => screen.getByRole('textbox', { name: 'Edit What did I learn today?' }).focus());
    await user.keyboard(`{${key}}`);

    // Keyboard users keep their place on the title.
    const title = screen.getByText('What did I learn today?');
    expect(title).toHaveFocus();

    // Focus leaves the card (not into its own answer field, which rightly disables dragging).
    act(() => title.blur());
    expect(title).not.toHaveFocus();
    expect(cardLabel('What did I learn today?')).toHaveClass('cursor-grab');
  });

  it('Space and Enter on the focused title do not start a drag; Enter opens the editor', async () => {
    const user = userEvent.setup();
    render(<CardForm />);
    const card = screen.getByTestId('sortable-item-whatILearned');
    const title = screen.getByText('What did I learn today?');

    act(() => title.focus());
    expect(title).toHaveFocus();

    await user.keyboard(' ');
    expect(card).not.toHaveAttribute('aria-pressed', 'true');

    await user.keyboard('{Enter}');
    expect(card).not.toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: 'Edit What did I learn today?' })).toHaveValue('What did I learn today?');
  });
});
