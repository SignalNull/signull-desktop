// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'notifications' grubunun saf mantığı (main + renderer ortak, test edilir).

export const SETTING_MENTION_ONLY = 'notifications.mention-only';
export const SETTING_SOUND = 'notifications.sound';
export const SETTING_PREVIEW_LENGTH = 'notifications.preview-length';
export const SETTING_HIDE_AVATAR = 'notifications.hide-avatar';
/** VIP kişilerin sohbet id'leri (99). Boş liste = kapalı. */
export const SETTING_VIP = 'notifications.vip';
export const MAX_VIP = 200;

/** Signal'in sounds/ klasöründeki dosyalar; main sadece bunları okur. */
export const BUILTIN_SOUNDS = [
  { id: 'pop', label: 'Pop (Signal)', file: 'pop.ogg' },
  { id: 'notification', label: 'Zil', file: 'notification.ogg' },
  { id: 'simple', label: 'Basit', file: 'notification_simple-01.ogg' },
  { id: 'whoosh', label: 'Whoosh', file: 'whoosh.ogg' },
  { id: 'confirm', label: 'Onay', file: 'state-change_confirm-up.ogg' },
] as const;

export const CUSTOM_SOUND = 'custom';
export const DEFAULT_SOUND = 'default';
export const MAX_CUSTOM_SOUND_BYTES = 1024 * 1024;

export type PickSoundResult = Readonly<{ ok: boolean; error?: string }>;

export const PREVIEW_LENGTHS = [0, 80, 40] as const;

export function getBuiltinSoundFile(id: unknown): string | undefined {
  return BUILTIN_SOUNDS.find(sound => sound.id === id)?.file;
}

/** Gruplarda sadece bahsetme veya bana yanıt bildirilir; birebir sohbetler etkilenmez. */
export function isAllowedByMentionMode(
  mentionOnly: boolean,
  isDirect: boolean,
  isMentionOrReply: boolean
): boolean {
  return !mentionOnly || isDirect || isMentionOrReply;
}

export function truncatePreview(body: string, maxLength: number): string {
  if (!(maxLength > 0)) {
    return body;
  }
  const chars = Array.from(body); // emoji/surrogate çiftlerini bölme
  if (chars.length <= maxLength) {
    return body;
  }
  return `${chars.slice(0, maxLength).join('').trimEnd()}…`;
}

/** Dosya uzantısına değil içeriğe bak: OGG, MP3 (ID3 veya çerçeve başı), WAV. */
export function sniffAudioType(
  bytes: Uint8Array<ArrayBuffer>
): 'ogg' | 'mp3' | 'wav' | undefined {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 4 && ascii(0, 4) === 'OggS') {
    return 'ogg';
  }
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') {
    return 'wav';
  }
  if (bytes.length >= 3 && ascii(0, 3) === 'ID3') {
    return 'mp3';
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0) {
    return 'mp3';
  }
  return undefined;
}

/** Windows toast'ındaki sistem sesini kapatır (mod sesi onun yerine çalar). */
export function silenceToastAudio(xml: string): string {
  return xml.replace(
    /<audio\b[^>]*?(\/>|>\s*<\/audio>)/,
    '<audio silent="true"></audio>'
  );
}

export function parseVipList(raw: unknown): ReadonlyArray<string> {
  return Array.isArray(raw)
    ? raw
        .filter(
          (id): id is string => typeof id === 'string' && id.length <= 100
        )
        .slice(0, MAX_VIP)
    : [];
}

export function toggleVip(
  list: ReadonlyArray<string>,
  id: string,
  on: boolean
): ReadonlyArray<string> {
  const rest = list.filter(item => item !== id);
  return on ? [...rest, id].slice(-MAX_VIP) : rest;
}

/**
 * VIP: birebir sohbette sohbetin kendisi (kişi id'si), grupta gönderen VIP
 * ise susturma, bildirim profili ve "sadece mention" modu aşılır.
 */
export function isVipNotification(
  vip: ReadonlyArray<string>,
  conversationId: string,
  senderId: string | undefined
): boolean {
  return (
    vip.length > 0 &&
    (vip.includes(conversationId) ||
      (senderId != null && vip.includes(senderId)))
  );
}
