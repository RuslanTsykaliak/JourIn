'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ALL_VIEW, type Focus, type FocusView } from '../domain/focus';
import { startFocus } from '../domain/templates';
import { loadOpenFocus, saveOpenFocus } from '../adapters/localOpenFocus';

interface NoFocusState {
  /** The questions and focuses are loaded. After a failed load "no focuses" means nothing. */
  ready: boolean;
  /** There is a focus, and a question without one. */
  noFocusAvailable: boolean;
}

/**
 * Which view is open. Until the user chooses one it is Career Capital, and nothing is remembered.
 * A remembered Focus that no longer exists gives All, without changing what is remembered.
 * No focus closes itself when it is no longer available: then All is chosen, as if the user did it, so it does
 * not come back when a question loses its focus later.
 * @param owner "guest" or "user:<id>"; null while the session is loading.
 */
export function useOpenFocus(owner: string | null, focuses: Focus[], { ready, noFocusAvailable }: NoFocusState) {
  // What the user chose, or what was remembered. Undefined: never chose.
  const [chosen, setChosen] = useState<FocusView | undefined>(undefined);
  const view = useMemo<FocusView>(() => {
    if (!chosen) {
      const start = startFocus(focuses);
      return start ? { kind: 'focus', focusId: start.id } : ALL_VIEW;
    }
    if (chosen.kind === 'no-focus') return ready && noFocusAvailable ? chosen : ALL_VIEW;
    return chosen.kind === 'focus' && !focuses.some(focus => focus.id === chosen.focusId) ? ALL_VIEW : chosen;
  }, [chosen, focuses, ready, noFocusAvailable]);

  /** Reads the remembered view. Call only after hydration. */
  const restore = useCallback(() => {
    setChosen(owner === null ? undefined : loadOpenFocus(owner));
  }, [owner]);

  const open = useCallback(
    (next: FocusView) => {
      setChosen(next);
      if (owner !== null) saveOpenFocus(owner, next);
    },
    [owner]
  );

  // An effect, not a call in each handler: the last question can leave in many ways. `view` is All already.
  const closesItself = chosen?.kind === 'no-focus' && ready && !noFocusAvailable;
  useEffect(() => {
    if (closesItself) open(ALL_VIEW);
  }, [closesItself, open]);

  return { view, open, restore };
}
