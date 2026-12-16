// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Gizlilik kalkanı": ayar anahtarları ve saf yardımcılar (main + renderer
// ortak, ts/test-node/mods/security/shield_test.std.ts ile test edilir).

/** Hepsi varsayılan kapalı (false veya boş liste). */
export const SHIELD_KEY = {
  blurBackground: 'security.shield.blur-background', // 16
  hidePreview: 'security.shield.hide-preview', // 17
  captureWarning: 'security.shield.capture-warning', // 18
  plainTitle: 'security.shield.plain-title', // 29
  badgeDot: 'security.shield.badge-dot', // 30
  blurScreenShare: 'security.shield.blur-screenshare', // 176
  genericChats: 'security.shield.notify-generic', // 31
  unlockedOnlyChats: 'security.shield.notify-unlocked-only', // 36
  silentChats: 'security.shield.notify-off', // 37
  hideWhenLocked: 'security.shield.notify-hide-locked', // 178
  clearCacheOnExit: 'security.shield.clear-cache-on-exit', // 41
  noReadReceiptChats: 'security.shield.no-read-receipts', // 58
  noTypingChats: 'security.shield.no-typing', // 59
  nameChangeWarning: 'security.shield.name-change-warning', // 69
  unverifiedBadge: 'security.shield.unverified-badge', // 71
  incognitoShortcut: 'security.shield.incognito-shortcut', // 190
  incognito: 'security.shield.incognito', // 190: gizli moddan önceki değerler
  mediaIndicator: 'security.shield.media-indicator', // 191
  proxyIndicator: 'security.shield.proxy-indicator', // 81
  killSwitch: 'security.shield.kill-switch', // 82
  vpnOnly: 'security.shield.vpn-only', // 83
  vpnWarning: 'security.shield.vpn-warning', // 84
} as const;

export const GENERIC_MESSAGE = 'Yeni mesaj';
export const GENERIC_NOTIFICATION = 'Yeni bildirim';
/** 69: ad değişikliği bu süre içindeyse sohbette uyarı gösterilir. */
export const NAME_CHANGE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * 82/83: hiçbir yere ulaşmayan proxy (RFC 863 discard portu). libsignal
 * geçerli bir proxy'ye ulaşamazsa doğrudan bağlanmaz; bağlantı kurulmaz,
 * giden mesajlar Signal'in kalıcı iş kuyruğunda bekler.
 */
export const BLACKHOLE_PROXY = 'socks5://127.0.0.1:9';

const MAX_CHATS = 500;
const MAX_ID_LENGTH = 128;

export function parseChatList(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (id): id is string =>
        typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH
    )
    .slice(0, MAX_CHATS);
}

export function toggleChat(
  list: ReadonlyArray<string>,
  id: string,
  on: boolean
): ReadonlyArray<string> {
  const rest = list.filter(x => x !== id);
  return on ? [...rest, id].slice(-MAX_CHATS) : rest;
}

export type NotificationShieldLevel = 'full' | 'generic-body' | 'hidden';

/**
 * 31: sohbet listede ise gövde sabit metin; 36: listede ve kilitliyse her şey
 * gizli; 178: kilitliyken tüm bildirimler gizli. En sıkı kural kazanır.
 */
export function notificationShieldLevel(
  conversationId: string,
  locked: boolean,
  options: Readonly<{
    genericChats: ReadonlyArray<string>;
    unlockedOnlyChats: ReadonlyArray<string>;
    hideWhenLocked: boolean;
  }>
): NotificationShieldLevel {
  if (
    locked &&
    (options.hideWhenLocked ||
      options.unlockedOnlyChats.includes(conversationId))
  ) {
    return 'hidden';
  }
  return options.genericChats.includes(conversationId)
    ? 'generic-body'
    : 'full';
}

const TITLE_COUNT = /^(.*) \((\d+)\)$/;

/**
 * Signal başlığı `Signal` veya `Signal (3)` (ConversationController
 * .updateUnreadCount). 29: sayı dahil her şeyi at; 30: sayı yerine nokta.
 */
export function shieldTitle(
  title: string,
  options: Readonly<{ plain: boolean; dot: boolean }>
): string {
  const match = TITLE_COUNT.exec(title);
  if (!match) {
    return title;
  }
  const base = match[1] ?? title;
  if (options.plain) {
    return base;
  }
  return options.dot ? `${base} (•)` : title;
}

// 84: Windows'ta arayüz adları "kolay ad"dır (ör. "NordLynx", "ProtonVPN",
// "WireGuard Tunnel", "OpenVPN TAP-Windows6"); Linux/macOS'ta tun0, wg0, utun3.
const VPN_NAME =
  /(^|[^a-z])(tun|tap|wg|utun|ppp|ipsec)\d*([^a-z]|$)|vpn|wireguard|nordlynx|mullvad|tailscale|zerotier|openconnect|anyconnect|fortinet|globalprotect|pangp|wintun/i;

export type InterfaceAddress = Readonly<{ internal: boolean }>;

/** Açık (en az bir dış adresi olan) ve adı VPN'e benzeyen arayüzler. */
export function detectVpnInterfaces(
  interfaces: Readonly<
    Record<string, ReadonlyArray<InterfaceAddress> | undefined>
  >
): ReadonlyArray<string> {
  return Object.entries(interfaces)
    .filter(
      ([name, addresses]) =>
        VPN_NAME.test(name) &&
        (addresses ?? []).some(address => !address.internal)
    )
    .map(([name]) => name)
    .sort();
}

export type NetworkGate = Readonly<{
  blocked: boolean;
  reason?: string;
}>;

/**
 * 82: proxy gerekli ama yok/geçersiz; 83: VPN gerekli ama arayüz yok. İkisinde
 * de Signal'e ulaşılamayan proxy verilir (bağlanmaz, doğrudan da gitmez).
 */
export function decideNetworkGate(
  input: Readonly<{
    killSwitch: boolean;
    vpnOnly: boolean;
    proxyUrl: string | undefined;
    vpnInterfaces: ReadonlyArray<string>;
  }>
): NetworkGate {
  if (input.vpnOnly && input.vpnInterfaces.length === 0) {
    return { blocked: true, reason: 'VPN arayüzü bulunamadı' };
  }
  if (input.killSwitch && !input.proxyUrl) {
    return { blocked: true, reason: 'Proxy ayarlı değil' };
  }
  return { blocked: false };
}

export type DataReport = Readonly<{
  dbBytes: number | null;
  walBytes: number | null;
  keyStorage: 'safeStorage' | 'plaintext' | 'both' | 'missing' | 'unreadable';
  encryptionAvailable: boolean;
  backend: string | null;
  platform: string;
}>;

export type CertificateInfo = Readonly<{
  subject: string;
  validTo: string;
  fingerprint256: string;
}>;

export type NetworkReport = Readonly<{
  gate: NetworkGate;
  proxy: string | undefined;
  vpnInterfaces: ReadonlyArray<string>;
}>;

/** Proxy adresinden kullanıcı adı/parola olmadan şema + sunucu. */
export function proxyHost(url: string | undefined): string | undefined {
  if (!url) {
    return undefined;
  }
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'geçersiz adres';
  }
}

export type IncognitoSnapshot = Readonly<{
  readReceipts: boolean;
  typingIndicators: boolean;
}>;

export function parseIncognitoSnapshot(
  value: unknown
): IncognitoSnapshot | undefined {
  if (value == null || typeof value !== 'object') {
    return undefined;
  }
  const { readReceipts, typingIndicators } = value as Record<string, unknown>;
  if (
    typeof readReceipts !== 'boolean' ||
    typeof typingIndicators !== 'boolean'
  ) {
    return undefined;
  }
  return { readReceipts, typingIndicators };
}

function formatDuration(seconds: number): string {
  if (seconds >= 86_400) {
    return `${Math.round(seconds / 86_400)} gün`;
  }
  if (seconds >= 3600) {
    return `${Math.round(seconds / 3600)} saat`;
  }
  return `${Math.max(1, Math.round(seconds / 60))} dakika`;
}

export type ScoreItem = Readonly<{
  label: string;
  /** null: bu cihaz bilmiyor (puana katılmaz). */
  ok: boolean | null;
  detail: string;
}>;

export type ScoreInput = Readonly<{
  appLock: boolean;
  autoLock: boolean;
  pin: boolean | null;
  registrationLock: boolean | null;
  verifiedContacts: number;
  totalContacts: number;
  disappearingSeconds: number;
  screenSecurity: boolean | null;
}>;

/** 80: sadece okunan değerlerden basit puan (bilinmeyenler hariç). */
export function computeSecurityScore(input: ScoreInput): Readonly<{
  score: number;
  max: number;
  items: ReadonlyArray<ScoreItem>;
}> {
  const known = (value: boolean | null, yes: string, no: string) => {
    if (value == null) {
      return 'Bu cihaz bilmiyor (telefondan bak)';
    }
    return value ? yes : no;
  };
  const verifiedRatio =
    input.totalContacts === 0
      ? null
      : input.verifiedContacts / input.totalContacts >= 0.5;
  const items: ReadonlyArray<ScoreItem> = [
    {
      label: 'Uygulama kilidi',
      ok: input.appLock,
      detail: input.appLock ? 'Açık' : 'Kapalı',
    },
    {
      label: 'Hareketsizlikte kilit',
      ok: input.autoLock,
      detail: input.autoLock ? 'Açık' : 'Kapalı',
    },
    {
      label: 'Signal PIN',
      ok: input.pin,
      detail: known(input.pin, 'Ayarlı', 'Ayarlı değil'),
    },
    {
      label: 'Kayıt kilidi',
      ok: input.registrationLock,
      detail: known(input.registrationLock, 'Açık', 'Kapalı'),
    },
    {
      label: 'Güvenlik numarası doğrulama',
      ok: verifiedRatio,
      detail:
        input.totalContacts === 0
          ? 'Birebir sohbet yok'
          : `${input.verifiedContacts}/${input.totalContacts} kişi doğrulandı`,
    },
    {
      label: 'Varsayılan kaybolan mesaj',
      ok: input.disappearingSeconds > 0,
      detail:
        input.disappearingSeconds > 0
          ? formatDuration(input.disappearingSeconds)
          : 'Kapalı',
    },
    {
      label: 'Ekran güvenliği (pencere)',
      ok: input.screenSecurity,
      detail: known(input.screenSecurity, 'Açık', 'Kapalı'),
    },
  ];
  const counted = items.filter(item => item.ok != null);
  return {
    score: counted.filter(item => item.ok === true).length,
    max: counted.length,
    items,
  };
}
