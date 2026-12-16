// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 174/175/187: main'in hesapladığı "gizle / ört" listesinin renderer önbelleği
// ve sol panele bağlanan kanca (ts/state/smart/LeftPane.preload.tsx, MOD HOOK).
// Kanca chatlist grubunun sonucunu alır, sadece filtreler/maskeler.
import { useMemo, useSyncExternalStore } from 'react';

import { invokeMod, onMod } from '../../settings.sandbox.ts';
import { EMPTY_SECURE_STATE, secureModeProps } from './model.std.ts';
import type { SecureChatsState } from './model.std.ts';

let state: SecureChatsState = EMPTY_SECURE_STATE;
let sets = { hide: new Set<string>(), cover: new Set<string>() };
const listeners = new Set<() => void>();
let started = false;

function set(next: SecureChatsState): void {
  state = next;
  sets = { hide: new Set(next.hide), cover: new Set(next.cover) };
  listeners.forEach(fn => fn());
}

/** Renderer modu başlarken bir kez çağırır; sonra main'in yayınlarını dinler. */
export async function startSecureChats(): Promise<void> {
  if (started) {
    return;
  }
  started = true;
  onMod('mods:security:lock2:changed', next => set(next as SecureChatsState));
  set(await invokeMod<SecureChatsState>('mods:security:lock2:secure-state'));
}

export function getSecureChats(): SecureChatsState {
  return state;
}

export function subscribeSecureChats(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** MOD HOOK (LeftPane): gizli sohbetleri listeden çıkarır, kilitlilerin önizlemesini örter. */
export function useSecuredModeProps<P extends object>(props: P): P {
  const current = useSyncExternalStore(subscribeSecureChats, () => sets);
  return useMemo(
    () => secureModeProps(props, current.hide, current.cover),
    [props, current]
  );
}
