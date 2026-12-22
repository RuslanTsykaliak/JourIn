// The Focus that was open last on this device, one per person. Only its id is kept, so a renamed Focus is
// still found and a deleted one is not (the page then opens in All).
const OPEN_FOCUS_PREFIX = 'jourin_open_focus:';

/** `owner`: "guest", or "user:<id>", so two accounts in one browser never overwrite each other. */
export function loadOpenFocus(owner: string): string | null {
  try {
    return localStorage.getItem(`${OPEN_FOCUS_PREFIX}${owner}`);
  } catch {
    return null; // storage is blocked: open in All
  }
}

/** Remembers the open Focus, or All (null). Never throws: when storage is full only the memory is lost. */
export function saveOpenFocus(owner: string, focusId: string | null): void {
  try {
    if (focusId === null) localStorage.removeItem(`${OPEN_FOCUS_PREFIX}${owner}`);
    else localStorage.setItem(`${OPEN_FOCUS_PREFIX}${owner}`, focusId);
  } catch (error) {
    console.error('Failed to remember the open focus', error);
  }
}
