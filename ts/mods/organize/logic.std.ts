// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'organize' grubunun saf mantığı. Ayarlar mods.json'dan gelir (kullanıcı elle
// düzenleyebilir), bu yüzden her okuma burada doğrulanır.

export const SETTINGS = {
  chatThemeEnabled: 'organize.chat-theme-enabled',
  chatThemes: 'organize.chat-themes',
  bulkEnabled: 'organize.bulk-enabled',
  starsEnabled: 'organize.stars-enabled',
  starred: 'organize.starred',
  snippetsEnabled: 'organize.snippets-enabled',
  snippets: 'organize.snippets',
} as const;

// --- 12. Sohbet başına tema -------------------------------------------------

export type ChatColors = Readonly<{
  background?: string;
  incoming?: string;
  outgoing?: string;
}>;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = ['background', 'incoming', 'outgoing'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeChatColors(value: unknown): ChatColors {
  if (!isRecord(value)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const key of COLOR_KEYS) {
    const color = value[key];
    if (typeof color === 'string' && HEX_COLOR.test(color)) {
      out[key] = color.toLowerCase();
    }
  }
  return out;
}

/** Balon rengine göre okunur yazı rengi (WCAG göreli parlaklık). */
export function contrastText(hex: string): '#000000' | '#ffffff' {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.179 ? '#000000' : '#ffffff';
}

/**
 * Seçili sohbetin renklerini sadece sohbet paneline uygular. Çekirdek tema
 * motorunun CSS'ine dokunmaz; `html body` öneki onu özgüllükle geçer.
 */
export function compileChatThemeCss(value: unknown): string {
  const colors = sanitizeChatColors(value);
  const scope = 'html body .ConversationPanel';
  const rules: Array<string> = [];
  if (colors.background) {
    rules.push(
      `${scope} .ConversationView__timeline--container { background: ${colors.background} !important; }`
    );
  }
  for (const [key, cls] of [
    ['incoming', 'module-message__container--incoming'],
    ['outgoing', 'module-message__container--outgoing'],
  ] as const) {
    const color = colors[key];
    if (color) {
      const text = contrastText(color);
      rules.push(
        `${scope} .${cls} { background: ${color} !important; color: ${text} !important; ` +
          `--axo-color-label-primary: ${text}; --axo-color-label-primary-oncolor: ${text}; }`
      );
    }
  }
  return rules.join('\n');
}

// --- 38. Yıldızlı mesajlar --------------------------------------------------

export type StarredMessage = Readonly<{
  id: string;
  conversationId: string;
  sentAt: number;
}>;

export const MAX_STARRED = 500;
const ID_PATTERN = /^[a-zA-Z0-9_+/=-]{1,100}$/;

export function sanitizeStarred(value: unknown): ReadonlyArray<StarredMessage> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (item): item is StarredMessage =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        ID_PATTERN.test(item.id) &&
        typeof item.conversationId === 'string' &&
        ID_PATTERN.test(item.conversationId) &&
        typeof item.sentAt === 'number' &&
        Number.isFinite(item.sentAt)
    )
    .slice(0, MAX_STARRED);
}

/** Varsa kaldırır, yoksa en üste ekler (en fazla MAX_STARRED). */
export function toggleStarred(
  list: ReadonlyArray<StarredMessage>,
  entry: StarredMessage
): ReadonlyArray<StarredMessage> {
  if (list.some(item => item.id === entry.id)) {
    return list.filter(item => item.id !== entry.id);
  }
  return [entry, ...list].slice(0, MAX_STARRED);
}

// --- 39. Metin kısayolları --------------------------------------------------

export type Snippets = Readonly<Record<string, string>>;

export const SNIPPET_TRIGGER = /^[\p{L}\p{N}_-]{1,32}$/u;
export const MAX_SNIPPET_TEXT = 500;
export const MAX_SNIPPETS = 50;

export function sanitizeSnippets(value: unknown): Snippets {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        (pair): pair is [string, string] =>
          SNIPPET_TRIGGER.test(pair[0]) &&
          typeof pair[1] === 'string' &&
          pair[1].length > 0 &&
          pair[1].length <= MAX_SNIPPET_TEXT
      )
      .slice(0, MAX_SNIPPETS)
  );
}

export type SnippetMatch = Readonly<{
  /** "/" karakterinin konumu */
  start: number;
  length: number;
  text: string;
}>;

/**
 * İmlecin hemen solundaki "/tetik" kelimesini bulur. "/" satır başında ya da
 * boşluktan sonra olmalı (ör. URL içindeki "a/b" genişlemesin).
 */
export function findSnippet(
  textBeforeCursor: string,
  snippets: Snippets
): SnippetMatch | undefined {
  const match = /(?:^|\s)\/([\p{L}\p{N}_-]{1,32})$/u.exec(textBeforeCursor);
  const trigger = match?.[1];
  if (!trigger || !Object.hasOwn(snippets, trigger)) {
    return undefined;
  }
  const text = snippets[trigger];
  if (text == null) {
    return undefined;
  }
  const length = trigger.length + 1;
  return { start: textBeforeCursor.length - length, length, text };
}
