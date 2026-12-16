// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal'in bildirim akışına bağlanan fonksiyonlar. Kancalar:
// - ts/messages/maybeNotify.preload.ts  -> isAllowedByNotificationMods,
//                                         isVipForNotificationMods
// - ts/services/notifications.dom.ts    -> applyNotificationMods
// Ayar/IPC erişimi renderer modu başlayınca bağlanır (index.sandbox.ts); o
// zamana kadar (veya mod çökerse, ya da Signal testlerinde) Signal davranışı.
import { isTestOrMockEnvironment } from '../../environment.std.ts';
import { createLogger } from '../../logging/log.std.ts';
import type { ProcessedNotificationData } from '../../services/notifications.dom.ts';
import { NotificationType } from '../../types/notifications.std.ts';
import {
  DEFAULT_SOUND,
  SETTING_HIDE_AVATAR,
  SETTING_MENTION_ONLY,
  SETTING_PREVIEW_LENGTH,
  SETTING_SOUND,
  SETTING_VIP,
  isAllowedByMentionMode,
  isVipNotification,
  parseVipList,
  truncatePreview,
} from './logic.std.ts';
// Güvenlik grubunun "Gizlilik kalkanı" (bkz. ts/mods/security/shield/).
import {
  applyNotificationShield,
  isNotificationBlockedByShield,
} from '../security/shield/hooks.std.ts';

const log = createLogger('mods:notifications');

export type NotificationHookDeps = Readonly<{
  getSetting: <T>(key: string, fallback: T) => T;
  getSoundBytes: () => Promise<Uint8Array<ArrayBuffer> | null>;
}>;

let deps: NotificationHookDeps | undefined;

export function connectNotificationHooks(next: NotificationHookDeps): void {
  deps = next;
}

function getModSetting<T>(key: string, fallback: T): T {
  return deps ? deps.getSetting(key, fallback) : fallback;
}

export function isAllowedByNotificationMods(
  isDirect: boolean,
  isMentionOrReply: boolean,
  conversationId?: string
): boolean {
  if (conversationId != null && isNotificationBlockedByShield(conversationId)) {
    return false;
  }
  const allowed = isAllowedByMentionMode(
    getModSetting(SETTING_MENTION_ONLY, false),
    isDirect,
    isMentionOrReply
  );
  if (!allowed) {
    log.info('sadece mention modu bildirimi bastırdı');
  }
  return allowed;
}

/** VIP kişi (99): susturma, bildirim profili ve mention modu aşılır. */
export function isVipForNotificationMods(
  conversationId: string,
  senderId: string | undefined
): boolean {
  if (isNotificationBlockedByShield(conversationId)) {
    return false;
  }
  const vip = isVipNotification(
    parseVipList(getModSetting<unknown>(SETTING_VIP, [])),
    conversationId,
    senderId
  );
  if (vip) {
    log.info('VIP kişi: susturma/profil kuralları aşıldı');
  }
  return vip;
}

/** Önizleme stili + özel ses. Arama bildirimini yalnızca sunum profili maskeler. */
export function applyNotificationMods(
  original: ProcessedNotificationData
): ProcessedNotificationData {
  const data = applyNotificationShield(original);
  const presenting =
    getModSetting('studio.present', false) ||
    document.documentElement.hasAttribute('data-studio-present');
  if (
    presenting &&
    (data.type === NotificationType.IncomingCall ||
      data.type === NotificationType.IncomingGroupCall)
  ) {
    // Sunum profilinde arayan kişinin adı ve avatarı ekrana düşmesin.
    return {
      ...data,
      title: 'SigNull',
      body: 'Gelen arama',
      iconUrl: null,
      iconAbsolutePath: null,
    };
  }
  if (
    data.type !== NotificationType.Message &&
    data.type !== NotificationType.Reaction &&
    data.type !== NotificationType.UnreadReminder
  ) {
    return data;
  }

  let next = data;
  if (data.type !== NotificationType.UnreadReminder) {
    const body = truncatePreview(
      data.body,
      getModSetting(SETTING_PREVIEW_LENGTH, 0)
    );
    next = { ...next, body };
  }
  if (getModSetting(SETTING_HIDE_AVATAR, false)) {
    next = { ...next, iconUrl: null, iconAbsolutePath: null };
  }
  if (getModSetting(SETTING_SOUND, DEFAULT_SOUND) !== DEFAULT_SOUND) {
    if (!data.silent) {
      void playModNotificationSound();
    }
    // Signal'in pop sesi çalmasın; Windows toast sesi main'de kapatılır.
    next = { ...next, silent: true };
  }
  // Signal hızlı bildirimleri bir saniyelik tek kuyrukta birleştirir.
  if (presenting || getModSetting('studio.batch', false)) {
    return {
      ...next,
      title: 'SigNull',
      body: 'Yeni iletiler var',
      iconUrl: null,
      iconAbsolutePath: null,
    };
  }
  return next;
}

let audioContext: AudioContext | undefined;

/** Seçili mod sesini çalar (ayar panelindeki "Dinle" de bunu kullanır). */
export async function playModNotificationSound(): Promise<void> {
  try {
    const bytes = await deps?.getSoundBytes();
    if (!bytes) {
      return;
    }
    audioContext ??= new AudioContext();
    const buffer = await audioContext.decodeAudioData(bytes.slice().buffer);
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    const gain = audioContext.createGain();
    // Signal'in Sound sınıfı gibi testlerde sessiz.
    gain.gain.value = isTestOrMockEnvironment() ? 0 : 1;
    source.connect(gain);
    gain.connect(audioContext.destination);
    source.start();
  } catch (error) {
    log.error('bildirim sesi çalınamadı', error);
  }
}
