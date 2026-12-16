// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'messages' grubunun ayarları. Renderer modu (index.sandbox.ts) mods.json'dan
// okuyup buraya yazar; Signal'deki MOD HOOK'lar ve mod bileşenleri buradan okur
// (bileşenler Electron'a doğrudan bağlanmasın diye ayrı tutuldu).

export const MESSAGES_KEYS = {
  readMore: 'messages.read-more',
  readMoreLimit: 'messages.read-more-limit',
  contacts: 'messages.contacts',
  syntax: 'messages.syntax',
  reactionNames: 'messages.reaction-names',
  counter: 'messages.counter',
  capsWarning: 'messages.caps-warning',
  confetti: 'messages.confetti',
} as const;

export const READ_MORE_MIN = 100;
export const READ_MORE_MAX = 20_000;
export const READ_MORE_DEFAULT = 800;

export type MessagesPrefs = Readonly<{
  readMore: boolean;
  readMoreLimit: number;
  contacts: boolean;
  syntax: boolean;
  reactionNames: boolean;
  counter: boolean;
  capsWarning: boolean;
  confetti: boolean;
}>;

const DEFAULTS: MessagesPrefs = {
  readMore: false,
  readMoreLimit: READ_MORE_DEFAULT,
  contacts: false,
  syntax: false,
  reactionNames: false,
  counter: false,
  capsWarning: false,
  confetti: false,
};

/** mods.json'daki değer güvenilmez: sayı değilse varsayılan, aralık dışıysa sınır. */
export function clampReadMoreLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return READ_MORE_DEFAULT;
  }
  return Math.min(READ_MORE_MAX, Math.max(READ_MORE_MIN, Math.round(value)));
}

export function readMessagesPrefs(
  get: (key: string) => unknown
): MessagesPrefs {
  const bool = (key: string) => get(key) === true;
  return {
    readMore: bool(MESSAGES_KEYS.readMore),
    readMoreLimit: clampReadMoreLimit(get(MESSAGES_KEYS.readMoreLimit)),
    contacts: bool(MESSAGES_KEYS.contacts),
    syntax: bool(MESSAGES_KEYS.syntax),
    reactionNames: bool(MESSAGES_KEYS.reactionNames),
    counter: bool(MESSAGES_KEYS.counter),
    capsWarning: bool(MESSAGES_KEYS.capsWarning),
    confetti: bool(MESSAGES_KEYS.confetti),
  };
}

let prefs: MessagesPrefs = DEFAULTS;
const listeners = new Set<() => void>();

export function setMessagesPrefs(next: MessagesPrefs): void {
  prefs = next;
  listeners.forEach(fn => fn());
}

export function getMessagesPrefs(): MessagesPrefs {
  return prefs;
}

export function subscribeMessagesPrefs(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** MOD HOOK (MessageBodyReadMore): "Devamını oku" eşiği. Kapalıyken Signal'inki. */
export function modReadMoreLimit(signalDefault: number): number {
  return prefs.readMore ? prefs.readMoreLimit : signalDefault;
}
