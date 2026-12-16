// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 38. Mesaj menüsüne "Yıldızla". MessageContextMenu'deki MOD HOOK çağırır.
// Sadece id'ler saklanır (mesaj metni mods.json'a yazılmaz).
import type { JSX } from 'react';

import { AxoMenuBuilder } from '../../axo/menus/AxoMenuBuilder.dom.tsx';
import { useModSetting } from '../registry.dom.ts';
import { SETTINGS, sanitizeStarred, toggleStarred } from './logic.std.ts';

export function StarMessageMenuItem({
  messageId,
}: {
  messageId: string;
}): JSX.Element | null {
  const [enabled] = useModSetting(SETTINGS.starsEnabled, false);
  const [raw, setRaw] = useModSetting<unknown>(SETTINGS.starred, []);
  if (!enabled) {
    return null;
  }
  const list = sanitizeStarred(raw);
  const isStarred = list.some(item => item.id === messageId);
  return (
    <AxoMenuBuilder.Item
      symbol={isStarred ? 'star-slash' : 'star'}
      onSelect={() => {
        const message =
          window.reduxStore.getState().conversations.messagesLookup[messageId];
        if (!message) {
          return;
        }
        void setRaw(
          toggleStarred(list, {
            id: messageId,
            conversationId: message.conversationId,
            sentAt: message.sent_at ?? message.timestamp,
          })
        );
      }}
    >
      {isStarred ? 'Yıldızı kaldır' : 'Yıldızla'}
    </AxoMenuBuilder.Item>
  );
}
