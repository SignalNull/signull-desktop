// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Seçili sohbetin composer'ına dosya ekler; Signal'in normal "dosya ekle"
// akışı (processAttachments) çalışır: boyut sınırı, ölçekleme, taslak.
import { getSelectedConversationId as selectConversationId } from '../../state/selectors/nav.std.ts';

export function getSelectedConversationId(): string | undefined {
  return selectConversationId(window.reduxStore.getState());
}

export function attachToComposer(file: File): void {
  const conversationId = getSelectedConversationId();
  if (!conversationId) {
    throw new Error('Önce bir sohbet aç');
  }
  window.reduxActions.composer.processAttachments({
    conversationId,
    files: [file],
    flags: null,
  });
}
