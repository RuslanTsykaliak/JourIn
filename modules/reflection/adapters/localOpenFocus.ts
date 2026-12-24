// The view that was open last on this device, one per person. Of a Focus only its id is kept, so a renamed
// Focus is still found and a deleted one is not (the page then opens in All).
import { ALL_VIEW, NO_FOCUS_VIEW, type FocusView } from '../domain/focus';

const OPEN_FOCUS_PREFIX = 'jourin_open_focus:';
/** Stored for No focus and All. A focus id never has a `#`. */
const NO_FOCUS_MARK = '#no-focus';
const ALL_MARK = '#all';

/**
 * `owner`: "guest", or "user:<id>", so two accounts in one browser never overwrite each other.
 * Undefined: this person never chose a view here.
 */
export function loadOpenFocus(owner: string): FocusView | undefined {
  try {
    const stored = localStorage.getItem(`${OPEN_FOCUS_PREFIX}${owner}`);
    if (stored === NO_FOCUS_MARK) return NO_FOCUS_VIEW;
    if (stored === ALL_MARK) return ALL_VIEW;
    return stored ? { kind: 'focus', focusId: stored } : undefined;
  } catch {
    return undefined; // storage is blocked
  }
}

/** Remembers the view the user chose. Never throws: when storage is full only the memory is lost. */
export function saveOpenFocus(owner: string, view: FocusView): void {
  try {
    const mark = view.kind === 'all' ? ALL_MARK : NO_FOCUS_MARK;
    localStorage.setItem(`${OPEN_FOCUS_PREFIX}${owner}`, view.kind === 'focus' ? view.focusId : mark);
  } catch (error) {
    console.error('Failed to remember the open focus', error);
  }
}
