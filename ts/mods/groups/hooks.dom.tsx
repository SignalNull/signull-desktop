// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal dosyalarındaki MOD HOOK satırlarının çağırdığı fonksiyonlar:
// - components/conversation/Message.dom.tsx -> ModGroupAuthorName (159)
// - state/smart/Timeline.preload.tsx         -> useModHiddenSystemTypes,
//                                              modFilterTimelineItems (169)
// IPC yok: ayarlar mod başlayınca connectGroupsHooks ile bağlanır. O zamana
// kadar (mod kapalı/çöktü, Signal testleri) Signal davranışı aynen kalır.
import { useSyncExternalStore } from 'react';
import type { JSX } from 'react';

import {
  DEFAULT_ALIAS_MODE,
  SETTING_ALIAS_MODE,
  SETTING_ALIASES,
  SETTING_HIDDEN_SYSTEM,
  filterTimelineItems,
  formatAuthorTitle,
} from './logic.std.ts';
import type { TimelineItemsArgs } from './logic.std.ts';

export type GroupsHookDeps = Readonly<{
  getSetting: <T>(key: string, fallback: T) => T;
  subscribe: (fn: () => void) => () => void;
}>;

let deps: GroupsHookDeps | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());

export function connectGroupsHooks(next: GroupsHookDeps): void {
  deps = next;
  next.subscribe(emit);
  emit();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Sabit yedekler: useSyncExternalStore her çağrıda aynı referansı ister.
const NO_HIDDEN: ReadonlyArray<string> = [];
const NO_ALIASES = {};

function useSetting<T>(key: string, fallback: T): T {
  return useSyncExternalStore(subscribe, () =>
    deps ? deps.getSetting(key, fallback) : fallback
  );
}

/** Timeline.preload.tsx: sadece grup sohbetlerinde gizlenecek kategoriler. */
export function useModHiddenSystemTypes(
  conversationType: string | undefined
): ReadonlyArray<string> {
  const hidden = useSetting<unknown>(SETTING_HIDDEN_SYSTEM, NO_HIDDEN);
  if (conversationType !== 'group' || !Array.isArray(hidden)) {
    return NO_HIDDEN;
  }
  return hidden as ReadonlyArray<string>;
}

/** Timeline.preload.tsx: mapItemsIntoCollapseSets argümanlarını süzer. */
export function modFilterTimelineItems(
  args: TimelineItemsArgs,
  hidden: ReadonlyArray<string>
): ReturnType<typeof filterTimelineItems> {
  return filterTimelineItems(args, hidden);
}

/** Message.dom.tsx: grupta gönderen adının yanında/yerine yerel takma ad. */
export function ModGroupAuthorName({
  conversationId,
  authorId,
  title,
  children,
}: Readonly<{
  conversationId: string;
  authorId: string;
  title: string;
  children: (title: string) => JSX.Element;
}>): JSX.Element {
  const aliases = useSetting<unknown>(SETTING_ALIASES, NO_ALIASES);
  const mode = useSetting<unknown>(SETTING_ALIAS_MODE, DEFAULT_ALIAS_MODE);
  const alias =
    aliases && typeof aliases === 'object'
      ? (aliases as Record<string, Record<string, unknown> | undefined>)[
          conversationId
        ]?.[authorId]
      : undefined;
  return children(
    formatAuthorTitle(
      title,
      typeof alias === 'string' ? alias : undefined,
      mode
    )
  );
}
