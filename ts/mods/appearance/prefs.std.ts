// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Görünüm ayarları: okuma + doğrulama + CSS üretimi (saf, test edilebilir).
// Değerler mods.json'dan gelir (kullanıcı elle düzenleyebilir): güvenilmez girdi.
// CSS'e giren her metin burada izinli listeye veya sıkı bir desene karşı süzülür.
import { isSafeCssColor } from '../theme.std.ts';

export const FONT_FAMILIES = [
  { id: 'system-ui', label: 'Sistem arayüzü', css: 'system-ui' },
  { id: 'segoe', label: 'Segoe UI', css: "'Segoe UI'" },
  { id: 'arial', label: 'Arial', css: 'Arial' },
  { id: 'verdana', label: 'Verdana', css: 'Verdana' },
  { id: 'georgia', label: 'Georgia (serif)', css: 'Georgia, serif' },
  {
    id: 'mono',
    label: 'Eş aralıklı',
    css: 'ui-monospace, Consolas, monospace',
  },
  { id: 'custom', label: 'Sistem fontu (adı yaz)', css: '' },
] as const;

export type FontFamilyId = (typeof FONT_FAMILIES)[number]['id'];
export type HourCycle = 'system' | '12' | '24';
export type TickShape = 'signal' | 'dots';
export type TypingVariant = 'signal' | 'wave' | 'pulse' | 'static';
export type AvatarShape = 'circle' | 'rounded' | 'square';
export type ScrollbarStyle = 'signal' | 'thin' | 'hidden' | 'classic';
export type BadgeShape = 'signal' | 'square' | 'dot';
export type LinkPreviewStyle = 'signal' | 'compact' | 'large' | 'title';

export type AppearancePrefs = Readonly<{
  font: boolean;
  fontFamily: FontFamilyId;
  fontCustom: string;
  fontSize: number;
  lineHeight: number;
  hourCycle: HourCycle;
  relativeTime: boolean;
  background: boolean;
  backgroundFile: string | null;
  backgroundBlur: number;
  backgroundDim: number;
  ticks: boolean;
  tickColor: string;
  tickShape: TickShape;
  typing: TypingVariant;
  noAnim: boolean;
  noHover: boolean;
  shoulder: boolean;
  shoulderIds: ReadonlyArray<string>;
  avatarShape: AvatarShape;
  avatarSizeList: number;
  avatarSizeTimeline: number;
  listNoAvatar: boolean;
  nameColors: boolean;
  scrollbar: ScrollbarStyle;
  badge: boolean;
  badgeColor: string;
  badgeShape: BadgeShape;
  linkPreview: LinkPreviewStyle;
  appIcon: boolean;
  appIconFile: string | null;
  trayIcon: boolean;
  trayIconFile: string | null;
}>;

export const DEFAULTS: AppearancePrefs = {
  font: false,
  fontFamily: 'system-ui',
  fontCustom: '',
  fontSize: 14,
  lineHeight: 1.4,
  hourCycle: 'system',
  relativeTime: false,
  background: false,
  backgroundFile: null,
  backgroundBlur: 0,
  backgroundDim: 0,
  ticks: false,
  tickColor: '#2c6bed',
  tickShape: 'signal',
  typing: 'signal',
  noAnim: false,
  noHover: false,
  shoulder: false,
  shoulderIds: [],
  avatarShape: 'circle',
  avatarSizeList: 100,
  avatarSizeTimeline: 100,
  listNoAvatar: false,
  nameColors: false,
  scrollbar: 'signal',
  badge: false,
  badgeColor: '#2c6bed',
  badgeShape: 'signal',
  linkPreview: 'signal',
  appIcon: false,
  appIconFile: null,
  trayIcon: false,
  trayIconFile: null,
};

/** Ayar anahtarları (mods.json): `appearance.<ad>`. */
export const KEY = {
  font: 'appearance.font',
  fontFamily: 'appearance.font-family',
  fontCustom: 'appearance.font-custom',
  fontSize: 'appearance.font-size',
  lineHeight: 'appearance.line-height',
  hourCycle: 'appearance.hour-cycle',
  relativeTime: 'appearance.relative-time',
  background: 'appearance.background',
  backgroundFile: 'appearance.background-file',
  backgroundBlur: 'appearance.background-blur',
  backgroundDim: 'appearance.background-dim',
  ticks: 'appearance.ticks',
  tickColor: 'appearance.tick-color',
  tickShape: 'appearance.tick-shape',
  typing: 'appearance.typing',
  noAnim: 'appearance.no-anim',
  noHover: 'appearance.no-hover',
  shoulder: 'appearance.shoulder',
  shoulderIds: 'appearance.shoulder-ids',
  avatarShape: 'appearance.avatar-shape',
  avatarSizeList: 'appearance.avatar-size-list',
  avatarSizeTimeline: 'appearance.avatar-size-timeline',
  listNoAvatar: 'appearance.list-no-avatar',
  nameColors: 'appearance.name-colors',
  scrollbar: 'appearance.scrollbar',
  badge: 'appearance.badge',
  badgeColor: 'appearance.badge-color',
  badgeShape: 'appearance.badge-shape',
  linkPreview: 'appearance.link-preview',
  appIcon: 'appearance.app-icon',
  appIconFile: 'appearance.app-icon-file',
  trayIcon: 'appearance.tray-icon',
  trayIconFile: 'appearance.tray-icon-file',
} as const satisfies Record<keyof AppearancePrefs, string>;

// Sistemde kurulu bir font adı: harf, rakam, boşluk, - ve _ (tırnak, ; vb. yok).
const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,63}$/u;
// Signal sohbet id'leri UUID; grup/eski id'ler için biraz geniş ama CSS'e güvenli.
const CONVERSATION_ID = /^[A-Za-z0-9+/=_-]{1,64}$/;
export const BACKGROUND_FILE = /^background-\d{1,16}\.(png|jpg|webp|gif)$/;
export const MAX_SHOULDER_IDS = 200;
export const ICON_FILE = /^(app|tray)-icon-\d{1,16}\.(png|ico)$/;
export const AVATAR_SIZE_LIST = { min: 50, max: 125 } as const;
export const AVATAR_SIZE_TIMELINE = { min: 50, max: 200 } as const;
// Sadece bu boyutlar; Signal'in kendi ayarı (Ayarlar > Görünüm) da aynı değeri saklar.
export const ZOOM_PRESETS = [0.9, 1, 1.1, 1.25] as const;

export function isSafeFontName(value: string): boolean {
  return FONT_NAME.test(value);
}

export function isSafeConversationId(value: string): boolean {
  return CONVERSATION_ID.test(value);
}

function oneOf<T extends string>(
  value: unknown,
  allowed: ReadonlyArray<T>,
  fallback: T
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function readPrefs(get: (key: string) => unknown): AppearancePrefs {
  const bool = (key: string) => get(key) === true;
  const fontCustom = get(KEY.fontCustom);
  const tickColor = get(KEY.tickColor);
  const backgroundFile = get(KEY.backgroundFile);
  const ids = get(KEY.shoulderIds);
  const badgeColor = get(KEY.badgeColor);
  const iconFile = (key: string) => {
    const value = get(key);
    return typeof value === 'string' && ICON_FILE.test(value) ? value : null;
  };
  return {
    font: bool(KEY.font),
    fontFamily: oneOf(
      get(KEY.fontFamily),
      FONT_FAMILIES.map(f => f.id),
      DEFAULTS.fontFamily
    ),
    fontCustom:
      typeof fontCustom === 'string' && isSafeFontName(fontCustom)
        ? fontCustom
        : '',
    fontSize: clamp(get(KEY.fontSize), 11, 24, DEFAULTS.fontSize),
    lineHeight: clamp(get(KEY.lineHeight), 1, 2.2, DEFAULTS.lineHeight),
    hourCycle: oneOf(get(KEY.hourCycle), ['system', '12', '24'], 'system'),
    relativeTime: bool(KEY.relativeTime),
    background: bool(KEY.background),
    backgroundFile:
      typeof backgroundFile === 'string' && BACKGROUND_FILE.test(backgroundFile)
        ? backgroundFile
        : null,
    backgroundBlur: clamp(get(KEY.backgroundBlur), 0, 40, 0),
    backgroundDim: clamp(get(KEY.backgroundDim), 0, 90, 0),
    ticks: bool(KEY.ticks),
    tickColor:
      typeof tickColor === 'string' && isSafeCssColor(tickColor)
        ? tickColor
        : DEFAULTS.tickColor,
    tickShape: oneOf(get(KEY.tickShape), ['signal', 'dots'], 'signal'),
    typing: oneOf(
      get(KEY.typing),
      ['signal', 'wave', 'pulse', 'static'],
      'signal'
    ),
    noAnim: bool(KEY.noAnim),
    noHover: bool(KEY.noHover),
    shoulder: bool(KEY.shoulder),
    shoulderIds: Array.isArray(ids)
      ? ids
          .filter((id): id is string => typeof id === 'string')
          .filter(isSafeConversationId)
          .slice(0, MAX_SHOULDER_IDS)
      : [],
    avatarShape: oneOf(
      get(KEY.avatarShape),
      ['circle', 'rounded', 'square'],
      'circle'
    ),
    avatarSizeList: clamp(
      get(KEY.avatarSizeList),
      AVATAR_SIZE_LIST.min,
      AVATAR_SIZE_LIST.max,
      100
    ),
    avatarSizeTimeline: clamp(
      get(KEY.avatarSizeTimeline),
      AVATAR_SIZE_TIMELINE.min,
      AVATAR_SIZE_TIMELINE.max,
      100
    ),
    listNoAvatar: bool(KEY.listNoAvatar),
    nameColors: bool(KEY.nameColors),
    scrollbar: oneOf(
      get(KEY.scrollbar),
      ['signal', 'thin', 'hidden', 'classic'],
      'signal'
    ),
    badge: bool(KEY.badge),
    badgeColor:
      typeof badgeColor === 'string' && isSafeCssColor(badgeColor)
        ? badgeColor
        : DEFAULTS.badgeColor,
    badgeShape: oneOf(
      get(KEY.badgeShape),
      ['signal', 'square', 'dot'],
      'signal'
    ),
    linkPreview: oneOf(
      get(KEY.linkPreview),
      ['signal', 'compact', 'large', 'title'],
      'signal'
    ),
    appIcon: bool(KEY.appIcon),
    appIconFile: iconFile(KEY.appIconFile),
    trayIcon: bool(KEY.trayIcon),
    trayIconFile: iconFile(KEY.trayIconFile),
  };
}

/** Rozet metni için okunur renk: açık zeminde koyu, koyu zeminde beyaz. */
export function badgeTextColor(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) {
    return '#ffffff';
  }
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  // WCAG göreli parlaklığına yakın, hızlı yaklaşım (YIQ).
  return ((r ?? 0) * 299 + (g ?? 0) * 587 + (b ?? 0) * 114) / 1000 > 150
    ? '#000000'
    : '#ffffff';
}

function fontStack(prefs: AppearancePrefs): string | null {
  if (prefs.fontFamily === 'custom') {
    return prefs.fontCustom ? `"${prefs.fontCustom}"` : null;
  }
  return FONT_FAMILIES.find(f => f.id === prefs.fontFamily)?.css ?? null;
}

/**
 * `<html>` üzerindeki data-mods-* öznitelikleri. Sabit kurallar
 * _appearance.scss'te bunlara bağlı; null olan öznitelik kaldırılır.
 */
export function buildAttributes(
  prefs: AppearancePrefs
): Readonly<Record<string, string | null>> {
  const flag = (on: boolean) => (on ? '' : null);
  return {
    'data-mods-font': flag(prefs.font),
    'data-mods-background': flag(prefs.background && !!prefs.backgroundFile),
    'data-mods-ticks': prefs.ticks ? prefs.tickShape : null,
    'data-mods-typing': prefs.typing === 'signal' ? null : prefs.typing,
    'data-mods-no-anim': flag(prefs.noAnim),
    'data-mods-no-hover': flag(prefs.noHover),
    'data-mods-avatar-shape':
      prefs.avatarShape === 'circle' ? null : prefs.avatarShape,
    'data-mods-avatar-size-list': flag(prefs.avatarSizeList !== 100),
    'data-mods-avatar-size-timeline': flag(prefs.avatarSizeTimeline !== 100),
    'data-mods-list-no-avatar': flag(prefs.listNoAvatar),
    'data-mods-scrollbar':
      prefs.scrollbar === 'signal' ? null : prefs.scrollbar,
    'data-mods-badge': prefs.badge ? prefs.badgeShape : null,
    'data-mods-link-preview':
      prefs.linkPreview === 'signal' ? null : prefs.linkPreview,
  };
}

/**
 * Değişken kısım: CSS değişkenleri + sohbet id'sine bağlı seçiciler.
 * `backgroundUrl` sadece bu modun ürettiği blob: URL'idir.
 */
export function buildCss(
  prefs: AppearancePrefs,
  backgroundUrl: string | null
): string {
  const vars: Array<string> = [];
  const rules: Array<string> = [];

  const stack = fontStack(prefs);
  if (prefs.font) {
    if (stack) {
      vars.push(
        `--mods-font-family: ${stack}, 'Signal Emoji Large', 'Signal Emoji Small', sans-serif;`
      );
    }
    vars.push(`--mods-font-size: ${prefs.fontSize}px;`);
    vars.push(`--mods-line-height: ${prefs.lineHeight};`);
  }
  if (prefs.ticks) {
    vars.push(`--mods-tick-color: ${prefs.tickColor};`);
  }
  if (prefs.avatarSizeList !== 100) {
    vars.push(`--mods-avatar-zoom-list: ${prefs.avatarSizeList / 100};`);
  }
  if (prefs.avatarSizeTimeline !== 100) {
    vars.push(
      `--mods-avatar-zoom-timeline: ${prefs.avatarSizeTimeline / 100};`
    );
  }
  if (prefs.badge) {
    vars.push(`--mods-badge-color: ${prefs.badgeColor};`);
    vars.push(`--mods-badge-text: ${badgeTextColor(prefs.badgeColor)};`);
  }
  if (
    prefs.background &&
    backgroundUrl &&
    /^blob:[A-Za-z0-9:/._-]+$/.test(backgroundUrl)
  ) {
    vars.push(`--mods-bg-image: url("${backgroundUrl}");`);
    vars.push(`--mods-bg-blur: ${prefs.backgroundBlur}px;`);
    vars.push(`--mods-bg-dim: ${prefs.backgroundDim / 100};`);
  }
  if (vars.length) {
    rules.push(`:root { ${vars.join(' ')} }`);
  }

  if (prefs.shoulder && prefs.shoulderIds.length) {
    const ids = prefs.shoulderIds.map(id => `[data-id="${id}"]`).join(', ');
    rules.push(
      `.module-conversation-list__item--contact-or-conversation:is(${ids}) ` +
        `.module-conversation-list__item--contact-or-conversation__content__message ` +
        `{ filter: blur(6px); transition: filter 120ms; }`,
      `.module-conversation-list__item--contact-or-conversation:is(${ids}):is(:hover, :focus-visible) ` +
        `.module-conversation-list__item--contact-or-conversation__content__message ` +
        `{ filter: none; }`
    );
  }
  return rules.join('\n');
}

/** Açık sohbet omuz sörfü listesinde mi (zaman çizelgesi blur'u için). */
export function isShoulderActive(
  prefs: AppearancePrefs,
  selectedConversationId: string | undefined
): boolean {
  return (
    prefs.shoulder &&
    selectedConversationId != null &&
    prefs.shoulderIds.includes(selectedConversationId)
  );
}
