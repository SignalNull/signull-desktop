// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 2. Sağ tık menüleri: Signal menüleri öğelerini kimlikli yuvalar olarak verir
// (MessageContextMenu, LeftPaneConversationListItemContextMenu MOD HOOK);
// burada kullanıcının sırasıyla ve gizlediklerini çıkararak dizilir. Öğeler
// gerçek React sırasıyla render edildiği için klavye gezinmesi de aynı sırada.
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { orderedVisible } from './model.std.ts';
import type { ChatMenuId, MessageMenuId } from './model.std.ts';
import { currentLayout } from './state.dom.ts';

function arrange<T extends string>(
  order: ReadonlyArray<T>,
  hidden: ReadonlyArray<T>,
  slots: Partial<Record<T, ReactNode>>
): ReactNode {
  return orderedVisible(order, hidden).map(id => (
    <Fragment key={id}>{slots[id]}</Fragment>
  ));
}

export function messageActions(
  slots: Partial<Record<MessageMenuId, ReactNode>>
): ReactNode {
  const { menu, menuHidden } = currentLayout();
  return arrange(menu, menuHidden, slots);
}

export function chatListActions(
  slots: Partial<Record<ChatMenuId, ReactNode>>
): ReactNode {
  const { chatMenu, chatMenuHidden } = currentLayout();
  return arrange(chatMenu, chatMenuHidden, slots);
}
