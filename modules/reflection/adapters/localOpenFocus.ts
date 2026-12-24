// The view that was open last on this device, one per person. Of a Focus only its id is kept, so a renamed
// Focus is still found and a deleted one is not (the page then opens in All).
import { ALL_VIEW, NO_FOCUS_VIEW, type FocusView } from '../domain/focus';

const OPEN_FOCUS_PREFIX = 'jourin_open_focus:';
/** Stored for No focus. A focus id never has a `#`. */
const NO_FOCUS_MARK = '#no-focus';

/** `owner`: "guest", or "user:<id>", so two accounts in one browser never overwrite each other. */
export function loadOpenFocus(owner: string): FocusView {
  try {
    const stored = localStorage.getItem(`${OPEN_FOCUS_PREFIX}${owner}`);
    if (stored === NO_FOCUS_MARK) return NO_FOCUS_VIEW;
    return stored ? { kind: 'focus', focusId: stored } : ALL_VIEW;
  } catch {
    return ALL_VIEW; // storage is blocked: open in All
  }
}

/** Remembers the open view. All is remembered as no key. Never throws: when storage is full only the memory is lost. */
export function saveOpenFocus(owner: string, view: FocusView): void {
  try {
    if (view.kind === 'all') localStorage.removeItem(`${OPEN_FOCUS_PREFIX}${owner}`);
    else localStorage.setItem(`${OPEN_FOCUS_PREFIX}${owner}`, view.kind === 'focus' ? view.focusId : NO_FOCUS_MARK);
  } catch (error) {
    console.error('Failed to remember the open focus', error);
  }
}
