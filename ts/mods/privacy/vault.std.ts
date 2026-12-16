// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'privacy' grubu ortak veri modeli: son etkinlik geçmişi (74) ve herkesten
// silinen mesajların yerel kopyası (83). Saf fonksiyonlar; main (şifreli
// dosya) ve renderer (önbellek) aynı kuralları kullanır.
import { z } from 'zod';

export const LAST_ACTIVITY_KEY = 'privacy.last-activity';
export const DELETED_COPIES_KEY = 'privacy.deleted-copies';

export const MAX_EVENTS_PER_CONTACT = 20;
export const MAX_CONTACTS = 500;
export const MAX_DELETED = 500;
export const MAX_BODY_CHARS = 16 * 1024;
const MAX_ATTACHMENTS = 32;
// Aynı türden olaylar bu süre içinde gelirse tek olay sayılır (yazıyor
// göstergesi birkaç saniyede bir yeniden gelir).
const COLLAPSE_MS = 60 * 1000;

const idSchema = z.string().min(1).max(128);
const timeSchema = z.number().int().nonnegative().max(8.64e15);

export const activityKindSchema = z.enum([
  'message',
  'typing',
  'Delivery',
  'Read',
  'View',
]);
export type ActivityKind = z.infer<typeof activityKindSchema>;

const activityEventSchema = z.object({
  kind: activityKindSchema,
  at: timeSchema,
});
export type ActivityEvent = Readonly<z.infer<typeof activityEventSchema>>;

const attachmentMetaSchema = z.object({
  contentType: z.string().max(256),
  fileName: z.string().max(512).optional(),
  size: z.number().int().nonnegative().optional(),
});
export type AttachmentMeta = Readonly<z.infer<typeof attachmentMetaSchema>>;

export const deletedCopySchema = z.object({
  conversationId: idSchema,
  body: z.string().max(MAX_BODY_CHARS),
  attachments: z.array(attachmentMetaSchema).max(MAX_ATTACHMENTS),
  sentAt: timeSchema,
  deletedAt: timeSchema,
  expiresAt: timeSchema.optional(),
});
export type DeletedCopy = Readonly<z.infer<typeof deletedCopySchema>>;

export const vaultSchema = z.object({
  activity: z.record(idSchema, z.array(activityEventSchema)),
  deleted: z.record(idSchema, deletedCopySchema),
});
export type Vault = Readonly<{
  activity: Readonly<Record<string, ReadonlyArray<ActivityEvent>>>;
  deleted: Readonly<Record<string, DeletedCopy>>;
}>;

export const EMPTY_VAULT: Vault = { activity: {}, deleted: {} };

export const messageIdSchema = idSchema;
export const conversationIdSchema = idSchema;
export const activityInputSchema = z.tuple([
  idSchema,
  activityKindSchema,
  timeSchema,
]);
export const deletedInputSchema = z.tuple([idSchema, deletedCopySchema]);
export const clearInputSchema = z.enum(['activity', 'deleted']);

export function addActivity(
  vault: Vault,
  conversationId: string,
  event: ActivityEvent
): Vault {
  const previous = vault.activity[conversationId] ?? [];
  const [newest] = previous;
  let events: Array<ActivityEvent>;
  if (
    newest &&
    newest.kind === event.kind &&
    Math.abs(newest.at - event.at) < COLLAPSE_MS
  ) {
    events = [
      { kind: event.kind, at: Math.max(newest.at, event.at) },
      ...previous.slice(1),
    ];
  } else if (previous.some(e => e.kind === event.kind && e.at === event.at)) {
    return vault;
  } else {
    events = [...previous, event].sort((a, b) => b.at - a.at);
  }

  const activity: Record<string, ReadonlyArray<ActivityEvent>> = {
    ...vault.activity,
    [conversationId]: events.slice(0, MAX_EVENTS_PER_CONTACT),
  };
  const ids = Object.keys(activity);
  if (ids.length > MAX_CONTACTS) {
    // En uzun süredir sessiz kişiyi at.
    const stalest = ids.reduce((a, b) =>
      (activity[a]?.[0]?.at ?? 0) <= (activity[b]?.[0]?.at ?? 0) ? a : b
    );
    delete activity[stalest];
  }
  return { ...vault, activity };
}

export function addDeleted(
  vault: Vault,
  messageId: string,
  copy: DeletedCopy
): Vault {
  const deleted: Record<string, DeletedCopy> = {
    ...vault.deleted,
    [messageId]: copy,
  };
  const ids = Object.keys(deleted);
  if (ids.length > MAX_DELETED) {
    const oldest = ids.reduce((a, b) =>
      (deleted[a]?.deletedAt ?? 0) <= (deleted[b]?.deletedAt ?? 0) ? a : b
    );
    delete deleted[oldest];
  }
  return { ...vault, deleted };
}

/** Kaybolan mesaj süresi dolmuş kopyaları siler (Signal'in davranışına uyar). */
export function purgeExpired(vault: Vault, now: number): Vault {
  const entries = Object.entries(vault.deleted);
  const kept = entries.filter(
    ([, copy]) => copy.expiresAt == null || copy.expiresAt > now
  );
  return kept.length === entries.length
    ? vault
    : { ...vault, deleted: Object.fromEntries(kept) };
}

export function formatAgo(now: number, at: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) {
    return 'az önce';
  }
  if (minutes < 60) {
    return `${minutes} dk önce`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} sa önce`;
  }
  return `${Math.floor(hours / 24)} gün önce`;
}

const KIND_LABELS: Record<ActivityKind, string> = {
  message: 'mesaj gönderdi',
  typing: 'yazıyordu',
  Delivery: 'mesajını aldı',
  Read: 'mesajını okudu',
  View: 'medyanı görüntüledi',
};

export function describeActivity(event: ActivityEvent, now: number): string {
  return `${formatAgo(now, event.at)}, ${KIND_LABELS[event.kind]}`;
}
