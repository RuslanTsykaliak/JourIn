'use client';

import { useCallback, useMemo, useState } from 'react';
import type { Focus } from '../domain/focus';
import { loadOpenFocus, saveOpenFocus } from '../adapters/localOpenFocus';

/**
 * Which Focus is open; null is All. A remembered Focus that no longer exists also gives All, without
 * changing what is remembered.
 * @param owner "guest" or "user:<id>"; null while the session is loading.
 */
export function useOpenFocus(owner: string | null, focuses: Focus[]) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openFocus = useMemo(() => focuses.find(focus => focus.id === openId) ?? null, [focuses, openId]);

  /** Reads the remembered Focus. Call only after hydration. */
  const restore = useCallback(() => {
    setOpenId(owner === null ? null : loadOpenFocus(owner));
  }, [owner]);

  const open = useCallback(
    (focusId: string | null) => {
      setOpenId(focusId);
      if (owner !== null) saveOpenFocus(owner, focusId);
    },
    [owner]
  );

  return { openFocus, open, restore };
}
