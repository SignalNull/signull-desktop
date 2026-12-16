// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer önbelleği ve Signal kancalarının (MOD HOOK) çağırdığı giriş
// noktaları. IPC yok: privacy.sandbox.ts mod başlarken connectPrivacyStore ile
// bağlar. Bağlanmadan (mod kapalı/çöktü, testler) her şey sessizce no-op.
import { useSyncExternalStore } from 'react';

import type { MessageAttributesType } from '../../model-types.std.ts';
import { drop } from '../../util/drop.std.ts';
import {
  EMPTY_VAULT,
  MAX_BODY_CHARS,
  addActivity,
  addDeleted,
} from './vault.std.ts';
import type {
  ActivityEvent,
  ActivityKind,
  DeletedCopy,
  Vault,
} from './vault.std.ts';

export type PrivacyBackend = Readonly<{
  isActivityEnabled: () => boolean;
  isDeletedEnabled: () => boolean;
  getOurConversationId: () => string | undefined;
  persistActivity: (id: string, event: ActivityEvent) => Promise<void>;
  persistDeleted: (id: string, copy: DeletedCopy) => Promise<void>;
  onError: (error: unknown) => void;
}>;

let backend: PrivacyBackend | undefined;
let vault: Vault = EMPTY_VAULT;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  listeners.forEach(fn => fn());
}

export function connectPrivacyStore(
  next: PrivacyBackend,
  initial: Vault
): void {
  backend = next;
  vault = initial;
  emit();
}

/** Ayar değişince veya veri silinince arayüzü yeniden çiz. */
export function replacePrivacyVault(next: Vault): void {
  vault = next;
  emit();
}

export function notifyPrivacyChanged(): void {
  emit();
}

export function getPrivacyVault(): Vault {
  return vault;
}

async function persist(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    backend?.onError(error);
  }
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Bileşenler için: store veya ayar değişince yeniden çizilir. */
export function usePrivacyStore<T>(select: () => T): T {
  useSyncExternalStore(subscribe, () => version);
  return select();
}

export function isActivityEnabled(): boolean {
  return backend?.isActivityEnabled() ?? false;
}

export function isDeletedEnabled(): boolean {
  return backend?.isDeletedEnabled() ?? false;
}

/** MOD HOOK: kişiden gelen mesaj, yazıyor göstergesi veya okundu/teslim bilgisi. */
export function recordModActivity(
  conversationId: string,
  kind: ActivityKind,
  at: number = Date.now()
): void {
  const current = backend;
  if (
    !current?.isActivityEnabled() ||
    conversationId === current.getOurConversationId()
  ) {
    return;
  }
  const event = { kind, at };
  const next = addActivity(vault, conversationId, event);
  if (next === vault) {
    return;
  }
  vault = next;
  emit();
  drop(persist(() => current.persistActivity(conversationId, event)));
}

/**
 * MOD HOOK: gelen "herkesten sil" uygulanmadan hemen önce çağrılır. Sadece
 * gelen mesajlar; kendi mesajını silmek Signal'in normal akışında kalır.
 * Ek dosyaları kopyalanmaz, sadece meta verisi.
 */
export function saveModDeletedCopy(
  message: Readonly<MessageAttributesType>
): void {
  const current = backend;
  if (!current?.isDeletedEnabled() || message.type !== 'incoming') {
    return;
  }
  const attachments = (message.attachments ?? []).slice(0, 32).map(a => ({
    contentType: String(a.contentType ?? '').slice(0, 256),
    ...(a.fileName ? { fileName: a.fileName.slice(0, 512) } : {}),
    ...(typeof a.size === 'number' ? { size: a.size } : {}),
  }));
  const body = (message.body ?? '').slice(0, MAX_BODY_CHARS);
  if (!body && attachments.length === 0) {
    return;
  }
  const { expireTimer, expirationStartTimestamp } = message;
  const copy: DeletedCopy = {
    conversationId: message.conversationId,
    body,
    attachments,
    sentAt: message.sent_at,
    deletedAt: Date.now(),
    ...(expireTimer && expirationStartTimestamp
      ? { expiresAt: expirationStartTimestamp + expireTimer * 1000 }
      : {}),
  };
  vault = addDeleted(vault, message.id, copy);
  emit();
  drop(persist(() => current.persistDeleted(message.id, copy)));
}
