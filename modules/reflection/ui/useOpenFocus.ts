'use client';

import { useCallback, useMemo, useState } from 'react';
import { ALL_VIEW, type Focus, type FocusView } from '../domain/focus';
import { loadOpenFocus, saveOpenFocus } from '../adapters/localOpenFocus';

/**
 * Which view is open. A remembered Focus that no longer exists gives All, without changing what is remembered.
 * @param owner "guest" or "user:<id>"; null while the session is loading.
 */
export function useOpenFocus(owner: string | null, focuses: Focus[]) {
  // What the user chose, or what was remembered.
  const [chosen, setChosen] = useState<FocusView>(ALL_VIEW);
  const view = useMemo(
    () => (chosen.kind === 'focus' && !focuses.some(focus => focus.id === chosen.focusId) ? ALL_VIEW : chosen),
    [chosen, focuses]
  );

  /** Reads the remembered view. Call only after hydration. */
  const restore = useCallback(() => {
    setChosen(owner === null ? ALL_VIEW : loadOpenFocus(owner));
  }, [owner]);

  const open = useCallback(
    (next: FocusView) => {
      setChosen(next);
      if (owner !== null) saveOpenFocus(owner, next);
    },
    [owner]
  );

  return { view, open, restore };
}
