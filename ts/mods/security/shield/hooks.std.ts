// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal kancalarının çağırdığı "Gizlilik kalkanı" fonksiyonları. Kancalar:
// - ts/mods/notifications/hooks.dom.ts      -> applyNotificationShield,
//                                             isNotificationBlockedByShield
// - ts/jobs/helpers/sendReceipts.preload.ts -> isReceiptBlockedByShield (58)
// - ts/models/conversations.preload.ts      -> isTypingBlockedByShield (59)
// Renderer modu başlayana kadar (veya çökerse, Signal testlerinde) her şey
// Signal davranışı: hiçbir şey engellenmez, bildirim değişmez.
import { createLogger } from '../../../logging/log.std.ts';
import type { ProcessedNotificationData } from '../../../services/notifications.dom.ts';
import { NotificationType } from '../../../types/notifications.std.ts';
import { ReceiptType } from '../../../types/Receipt.std.ts';
import {
  GENERIC_MESSAGE,
  GENERIC_NOTIFICATION,
  SHIELD_KEY,
  notificationShieldLevel,
  parseChatList,
} from './shield.std.ts';

const log = createLogger('mods:security:shield');

export type ShieldHookDeps = Readonly<{
  getSetting: <T>(key: string, fallback: T) => T;
  isLocked: () => boolean;
  /** Kilit (2a): gizli sohbetler hiç bildirim vermez, kilitli sohbetler içeriksiz. */
  getSecureChats?: () => Readonly<{
    hide: ReadonlyArray<string>;
    cover: ReadonlyArray<string>;
  }>;
}>;

let deps: ShieldHookDeps | undefined;

export function connectShieldHooks(next: ShieldHookDeps): void {
  deps = next;
}

function chatList(key: string): ReadonlyArray<string> {
  return deps ? parseChatList(deps.getSetting<unknown>(key, [])) : [];
}

function isMessageType(type: NotificationType): boolean {
  return (
    type === NotificationType.Message ||
    type === NotificationType.Reaction ||
    type === NotificationType.UnreadReminder
  );
}

/** 31, 36, 178: bildirimin içeriğini sohbet ve kilit durumuna göre gizle. */
export function applyNotificationShield(
  data: ProcessedNotificationData
): ProcessedNotificationData {
  if (!deps) {
    return data;
  }
  const level = notificationShieldLevel(data.conversationId, deps.isLocked(), {
    genericChats: chatList(SHIELD_KEY.genericChats),
    unlockedOnlyChats: chatList(SHIELD_KEY.unlockedOnlyChats),
    hideWhenLocked: deps.getSetting(SHIELD_KEY.hideWhenLocked, false),
  });
  const covered =
    data.conversationId != null &&
    (deps.getSecureChats?.().cover.includes(data.conversationId) ?? false);
  if (level === 'full' && !covered) {
    return data;
  }
  const body = isMessageType(data.type)
    ? GENERIC_MESSAGE
    : GENERIC_NOTIFICATION;
  if (level === 'generic-body' && !covered) {
    return isMessageType(data.type) ? { ...data, body } : data;
  }
  return {
    ...data,
    title: 'Signal',
    body,
    iconUrl: null,
    iconAbsolutePath: null,
  };
}

/** 37: bu sohbet için hiç bildirim yok (bahsetme ve VIP dahil). */
export function isNotificationBlockedByShield(conversationId: string): boolean {
  const blocked =
    chatList(SHIELD_KEY.silentChats).includes(conversationId) ||
    (deps?.getSecureChats?.().hide.includes(conversationId) ?? false);
  if (blocked) {
    log.info('bildirim kalkanı: sohbet bildirimleri kapalı');
  }
  return blocked;
}

/** 58: bu sohbete okundu/görüldü bilgisi gönderme (teslim bilgisi gider). */
export function isReceiptBlockedByShield(
  type: ReceiptType,
  conversationId: string
): boolean {
  return (
    type !== ReceiptType.Delivery &&
    chatList(SHIELD_KEY.noReadReceiptChats).includes(conversationId)
  );
}

/** 59: bu sohbete "yazıyor" bilgisi gönderme. */
export function isTypingBlockedByShield(conversationId: string): boolean {
  return chatList(SHIELD_KEY.noTypingChats).includes(conversationId);
}
