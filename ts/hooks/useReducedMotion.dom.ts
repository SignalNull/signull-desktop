// Copyright 2021 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { useMemo, useSyncExternalStore } from 'react';
// MOD HOOK: otomatik oynatma yok (bkz. ts/mods/appearance/)
import * as modMotion from '../mods/appearance/hooks.std.ts';

function useMediaQuery(query: string): boolean {
  const api = useMemo(() => {
    const mediaQuery = window.matchMedia(query);

    function subscribe(onChange: () => void) {
      mediaQuery.addEventListener('change', onChange);
      return () => {
        mediaQuery.removeEventListener('change', onChange);
      };
    }

    function getSnapshot() {
      return mediaQuery.matches;
    }

    return { subscribe, getSnapshot };
  }, [query]);
  return useSyncExternalStore(api.subscribe, api.getSnapshot);
}

export function useReducedMotion(): boolean {
  const system = useMediaQuery('(prefers-reduced-motion)');
  // MOD HOOK: otomatik oynatma yok (bkz. ts/mods/appearance/)
  const mod = useSyncExternalStore(
    modMotion.subscribeModReducedMotion,
    modMotion.getModReducedMotion
  );
  return system || mod;
}
