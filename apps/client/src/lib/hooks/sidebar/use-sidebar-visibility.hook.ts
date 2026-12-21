'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SIDEBAR_ALWAYS_VISIBLE,
  SIDEBAR_HIDDEN_BY_DEFAULT,
  SIDEBAR_VISIBILITY_EVENT,
  SIDEBAR_VISIBILITY_STORAGE_PREFIX,
} from '@/lib/data/constants/sidebar-visibility.constants';

type Overrides = Record<string, boolean>;

const storageKey = (userId?: string) => `${SIDEBAR_VISIBILITY_STORAGE_PREFIX}:${userId ?? 'anonymous'}`;

function readOverrides(userId?: string): Overrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    return raw ? (JSON.parse(raw) as Overrides) : {};
  } catch {
    return {};
  }
}

/** Per-user show/hide state for optional sidebar entries, persisted in this browser. */
export function useSidebarVisibility(userId?: string) {
  const [overrides, setOverrides] = useState<Overrides>({});

  useEffect(() => {
    const sync = () => setOverrides(readOverrides(userId));
    sync();
    window.addEventListener(SIDEBAR_VISIBILITY_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SIDEBAR_VISIBILITY_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const isVisible = useCallback(
    (key: string) => {
      if (SIDEBAR_ALWAYS_VISIBLE.includes(key)) return true;
      return overrides[key] ?? !SIDEBAR_HIDDEN_BY_DEFAULT.includes(key);
    },
    [overrides]
  );

  const setVisible = useCallback(
    (key: string, visible: boolean) => {
      const next = { ...readOverrides(userId), [key]: visible };
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      window.dispatchEvent(new Event(SIDEBAR_VISIBILITY_EVENT));
    },
    [userId]
  );

  return { isVisible, setVisible };
}
