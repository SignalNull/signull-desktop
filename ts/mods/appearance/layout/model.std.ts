// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable promise/prefer-await-to-then -- zod .catch() söz değil

// "Navigasyon ve düzen" ayarının (appearance.layout) şeması ve saf mantığı:
// sıralama, gizleme, duvar kâğıdı deseni, güç kararı, yükleme ekranı CSS'i.
// DOM/Electron'a bağlı değil; ts/test-node/mods/appearance/layout_test.std.ts.
import { z } from 'zod';
import { _getAxoSymbolIcon } from '../../../axo/_internal/AxoSymbolDefs.generated.std.ts';
import type { _AxoSymbolName } from '../../../axo/_internal/AxoSymbolDefs.generated.std.ts';

export const LAYOUT_KEY = 'appearance.layout';
/** Renderer'ın son gördüğü tema renkleri; main loading.html'i boyar. */
export const LOADING_COLORS_KEY = 'appearance.layout-loading-colors';

// --- 1. Ana navigasyon -------------------------------------------------------
export const NAV = ['Mods', 'Chats', 'Calls', 'Stories', 'Settings'] as const;
export type NavId = (typeof NAV)[number];
/** Gizlenemez: sohbet listesi ve Signal ayarları her zaman erişilebilir kalmalı. */
export const NAV_LOCKED: ReadonlyArray<NavId> = ['Chats', 'Settings'];

// --- 2. Sağ tık menüleri -----------------------------------------------------
export const MESSAGE_MENU = [
  'download',
  'reply',
  'sticker',
  'react',
  'replyPrivately',
  'endPoll',
  'forward',
  'edit',
  'select',
  'copy',
  'speak',
  'pin',
  'star',
  'info',
  'delete',
  'retry',
] as const;
export type MessageMenuId = (typeof MESSAGE_MENU)[number];

export const CHAT_MENU = [
  'read',
  'pin',
  'mute',
  'folder',
  'archive',
  'delete',
] as const;
export type ChatMenuId = (typeof CHAT_MENU)[number];

// --- 4. Gizlenebilir bileşenler (izin listesi; gönder/kilit/giriş yok) -------
export const HIDEABLE = [
  'avatars',
  'badges',
  'times',
  'toggle',
  'reactions',
  'typing',
  'chatFolders',
  'chatSearch',
  'compose',
  'headerCall',
  'headerVideo',
  'headerSearch',
  'fun',
  'attach',
  'mic',
] as const;
export type HideId = (typeof HIDEABLE)[number];

/**
 * Gizleme seçicileri. Signal düğmelerinde kararlı sınıf yoksa AxoSymbol
 * glifine bakılır (dil bağımsız). display:none erişilebilirlik ağacından da
 * çıkarır; klavye kısayolları (ör. Ctrl+Shift+C arama) çalışmaya devam eder.
 */
function glyph(scope: string, ...symbols: Array<_AxoSymbolName>): string {
  return symbols
    .map(
      s =>
        `${scope} button:has([data-axo-symbol-glyph="${_getAxoSymbolIcon(s, 'ltr')}"])`
    )
    .join(',');
}
export const HIDE_SELECTORS: Readonly<Record<HideId, () => string>> = {
  avatars: () =>
    '.module-conversation-list:not(.module-conversation-list--width-narrow) .module-conversation-list__item--contact-or-conversation__avatar-container',
  badges: () => '.NavTabs__ItemUnreadBadge',
  times: () => 'time.module-message__metadata__date',
  toggle: () => '.NavTabs__Toggle',
  reactions: () => '.module-message__reactions',
  typing: () =>
    '.module-message:has(.module-message__container-outer--typing-bubble)',
  chatFolders: () => '.module-left-pane__chatFolders',
  chatSearch: () => '.NavSidebarSearchHeader',
  compose: () => glyph('.NavSidebar__HeaderActions', 'compose'),
  headerCall: () => glyph('.module-ConversationHeader', 'phone'),
  headerVideo: () =>
    glyph('.module-ConversationHeader', 'videocamera', 'videocamera-fill'),
  headerSearch: () => glyph('.module-ConversationHeader', 'search'),
  fun: () => glyph('.CompositionArea', 'face-smiling'),
  attach: () => ".CompositionArea__button-cell:has([aria-haspopup='menu'])",
  mic: () => '.CompositionArea__button-cell:has(.AudioCapture)',
};

/** Bilgi gösteren, etkileşimsiz öğeler: tamamen kaldırılır. */
const REMOVE: ReadonlyArray<HideId> = ['avatars', 'badges', 'times', 'typing'];

/**
 * Düğmeler display:none ile değil, görsel olarak gizlenir: ekran okuyucu adı
 * korunur ve klavyeyle odaklanınca yeniden görünür (atlama bağlantısı deseni).
 * Böylece klavye kullanıcısı görünmeyen bir düğmeye odaklanmaz.
 */
export function hideCss(hidden: ReadonlyArray<HideId>): string {
  const join = (ids: ReadonlyArray<HideId>) =>
    ids.map(id => HIDE_SELECTORS[id]()).join(',');
  const removed = hidden.filter(id => REMOVE.includes(id));
  const visual = hidden.filter(id => !REMOVE.includes(id));
  return [
    removed.length ? `:is(${join(removed)}){display:none!important}` : '',
    visual.length
      ? `:is(${join(visual)}):not(:focus-within){position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;border:0!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important}`
      : '',
  ].join('');
}

export const ICONS = ['Signal', 'Minimal', 'Dolu', 'Çizgisel', 'Yuvarlak'];
const icons = z.enum(['Signal', 'Minimal', 'Dolu', 'Çizgisel', 'Yuvarlak']);
export type IconPack = z.infer<typeof icons>;
/** 8: yerleşik temaların önerdiği simge stili ("Temanın simgeleri" açıksa). */
export const THEME_ICON_DEFAULTS: Readonly<Record<string, IconPack>> = {
  'telegram-blue': 'Dolu',
  'amoled-black': 'Minimal',
  sepia: 'Çizgisel',
  sienna: 'Çizgisel',
  'insta-rose': 'Yuvarlak',
  'whatsapp-jade': 'Yuvarlak',
};

export const WALLS = [
  'Kapalı',
  'Noktalar',
  'Baklava',
  'Karalama',
  'Geometrik',
  'Dalga',
] as const;
export type Wall = (typeof WALLS)[number];

export const SIDES = ['Sol', 'Sağ', 'Alt'] as const;
export const POWER = ['Normal', 'Uyarlanabilir', 'Tasarruf'] as const;
export const LOADING = ['Signal', 'Halka', 'Nabız', 'Sade'] as const;
export const NARROW = ['Kapalı', 'Otomatik', 'Her zaman'] as const;

/** Kayıtlı sırayı korur, bilinmeyenleri atar, yeni öğeleri varsayılan yerine ekler. */
export function normalizeOrder<T extends string>(
  saved: ReadonlyArray<unknown>,
  all: ReadonlyArray<T>
): Array<T> {
  const known = new Set<string>(all);
  const result: Array<T> = [];
  for (const id of saved) {
    if (typeof id === 'string' && known.has(id) && !result.includes(id as T)) {
      result.push(id as T);
    }
  }
  all.forEach((id, index) => {
    if (result.includes(id)) return;
    const before = all.slice(0, index).findLast(prev => result.includes(prev));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, id);
  });
  return result;
}

function orderOf<T extends string>(all: ReadonlyArray<T>) {
  return z
    .array(z.unknown())
    .max(64)
    .catch([])
    .transform(saved => normalizeOrder(saved, all));
}
function subsetOf<T extends string>(all: ReadonlyArray<T>) {
  return z
    .array(z.unknown())
    .max(64)
    .catch([])
    .transform(saved => all.filter(id => saved.includes(id)));
}
const num = (min: number, max: number, fallback: number) =>
  z.number().min(min).max(max).catch(fallback).default(fallback);
const pick = <T extends readonly [string, ...Array<string>]>(
  values: T,
  fallback: T[number]
) => z.enum(values).catch(fallback).default(fallback);

const schema = z.object({
  nav: orderOf(NAV).default([...NAV]),
  navHidden: subsetOf(NAV).default([]),
  menu: orderOf(MESSAGE_MENU).default([...MESSAGE_MENU]),
  menuHidden: subsetOf(MESSAGE_MENU).default([]),
  chatMenu: orderOf(CHAT_MENU).default([...CHAT_MENU]),
  chatMenuHidden: subsetOf(CHAT_MENU).default([]),
  hide: subsetOf(HIDEABLE).default([]),
  side: pick(SIDES, 'Sol'),
  icons: icons.catch('Signal').default('Signal'),
  packs: z.record(z.string().max(200), icons).catch({}).default({}),
  themeIcons: z.boolean().catch(false).default(false),
  wall: pick(WALLS, 'Kapalı'),
  wallMotion: z.boolean().catch(false).default(false),
  wallScale: num(50, 200, 100),
  wallOpacity: num(2, 40, 12),
  power: pick(POWER, 'Normal'),
  batterySaver: z.boolean().catch(false).default(false),
  loading: pick(LOADING, 'Signal'),
  narrow: pick(NARROW, 'Kapalı'),
  width: num(0, 1600, 0),
  shadow: num(0, 24, 0),
  border: num(0, 4, 0),
  opacity: num(60, 100, 100),
  wide: z.boolean().catch(false).default(false),
  motion: z.boolean().catch(false).default(false),
  labels: z.boolean().catch(false).default(false),
  reaction: z.string().max(32).catch('').default(''),
});
export type Layout = z.infer<typeof schema>;

/**
 * İlk sürümün kayıtlarını yeni alanlara taşır: tek `hidden` listesi,
 * `mobile` bayrağı ve duvar kâğıdı olarak 'Hareketli'.
 */
function migrate(raw: unknown): unknown {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const old = raw as Record<string, unknown>;
  const next: Record<string, unknown> = { ...old };
  if (Array.isArray(old.hidden)) {
    const hidden = old.hidden.filter(x => typeof x === 'string');
    next.navHidden ??= hidden.filter(x => NAV.includes(x as NavId));
    next.menuHidden ??= hidden.filter(x =>
      MESSAGE_MENU.includes(x as MessageMenuId)
    );
    next.hide ??= hidden.filter(x => HIDEABLE.includes(x as HideId));
    delete next.hidden;
  }
  if (old.mobile === true && next.narrow === undefined)
    next.narrow = 'Otomatik';
  delete next.mobile;
  if (old.wall === 'Hareketli') {
    next.wall = 'Noktalar';
    next.wallMotion = true;
  }
  return next;
}

export const DEFAULT_LAYOUT: Layout = schema.parse({});

/** Bozuk alan tüm ayarı silmez: alan varsayılana düşer, kalanlar korunur. */
export function parseLayout(raw: unknown): Layout {
  const result = schema.safeParse(migrate(raw));
  if (!result.success) return DEFAULT_LAYOUT;
  const layout = result.data;
  // Kilitli sekmeler asla gizlenmez.
  layout.navHidden = layout.navHidden.filter(id => !NAV_LOCKED.includes(id));
  const at = layout.nav.indexOf('Mods');
  if (at > 0 && at < layout.nav.length - 1) {
    layout.nav.splice(at, 1);
    layout.nav.push('Mods');
  }
  return layout;
}

export function move<T>(
  items: ReadonlyArray<T>,
  from: number,
  to: number
): Array<T> {
  const next = items.slice();
  if (from < 0 || from >= items.length || to < 0 || to >= items.length)
    return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Mod paneli düğmesi sekme listesinin dışında: sadece başta veya sonda durur. */
export function moveNav(
  nav: ReadonlyArray<NavId>,
  from: number,
  to: number
): Array<NavId> {
  const next = move(nav, from, to);
  const at = next.indexOf('Mods');
  if (at > 0 && at < next.length - 1) {
    next.splice(at, 1);
    if (to > from && nav[from] === 'Mods') next.push('Mods');
    else if (nav[from] === 'Mods') next.unshift('Mods');
    else next.splice(nav.indexOf('Mods') === 0 ? 0 : next.length, 0, 'Mods');
  }
  return next;
}

/** Görünür sekmeler sırayla; aktif sekme gizli olsa da kaybolmaz. */
export function visibleNav(
  layout: Layout,
  active: string
): Array<Exclude<NavId, 'Mods'>> {
  return layout.nav.filter(
    (id): id is Exclude<NavId, 'Mods'> =>
      id !== 'Mods' && (id === active || !layout.navHidden.includes(id))
  );
}

/** Mod paneli düğmesi sekme listesinden önce mi sonra mı, gizli mi. */
export function modsButtonPlace(layout: Layout): 'before' | 'after' | 'hidden' {
  if (layout.navHidden.includes('Mods')) return 'hidden';
  const at = layout.nav.indexOf('Mods');
  return layout.nav.slice(0, at).some(id => id !== 'Mods') ? 'after' : 'before';
}

export function orderedVisible<T extends string>(
  order: ReadonlyArray<T>,
  hidden: ReadonlyArray<T>
): Array<T> {
  return order.filter(id => !hidden.includes(id));
}

export function iconPack(layout: Layout, theme: string): IconPack {
  return (
    layout.packs[theme] ??
    (layout.icons !== 'Signal' ? layout.icons : undefined) ??
    (layout.themeIcons ? THEME_ICON_DEFAULTS[theme] : undefined) ??
    'Signal'
  );
}

// --- 9. Desenli duvar kâğıdı: yerel üretilen SVG, maske olarak kullanılır ----
// Renk SVG'de değil CSS'te (tema vurgusu); SVG sadece şekli taşır.
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

const DOODLES = [
  // yıldız, kalp, daire, kâğıt uçak, nota, bulut, artı, şimşek
  'M0-9 2.6-3.2 9-2.8 3.9 1.6 5.6 8.2 0 4.6-5.6 8.2-3.9 1.6-9-2.8-2.6-3.2z',
  'M0 8C-9 1-8-6-4-7c2-.5 3.5.7 4 2 .5-1.3 2-2.5 4-2 4 1 5 8-4 15z',
  'M-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
  'M-9 0 9-7 3 8 0 2zM0 2l9-9',
  'M-3 6a3 3 0 1 1 0-.1V-8l8 2',
  'M-8 4h15a4 4 0 0 0 0-8 6 6 0 0 0-11-1 4 4 0 0 0-4 9z',
  'M0-7v14M-7 0h14',
  'M2-9-5 1h5l-2 8 7-10H0z',
];

export function wallpaperSvg(wall: Wall): string | undefined {
  const size = 240;
  let body = '';
  if (wall === 'Kapalı') return undefined;
  if (wall === 'Noktalar') {
    for (let y = 10; y < size; y += 20)
      for (let x = (y / 20) % 2 ? 0 : 10; x < size; x += 20)
        body += `<circle cx="${x}" cy="${y}" r="1.8"/>`;
    body = `<g>${body}</g>`;
  } else if (wall === 'Baklava') {
    body =
      '<path fill="none" stroke="#000" stroke-width="1.4" d="' +
      Array.from({ length: 13 }, (_, i) => {
        const o = i * 40 - size;
        return `M${o} 0l${size} ${size}M${o + size} 0l-${size} ${size}`;
      }).join('') +
      '"/>';
  } else if (wall === 'Geometrik') {
    for (let y = 0; y < size; y += 40)
      for (let x = 0; x < size; x += 40)
        body +=
          (x + y) % 80
            ? `<path d="M${x + 8} ${y + 30}l12-20 12 20z"/>`
            : `<rect x="${x + 10}" y="${y + 10}" width="18" height="18" rx="3"/>`;
    body = `<g fill="none" stroke="#000" stroke-width="1.6">${body}</g>`;
  } else if (wall === 'Dalga') {
    for (let y = 15; y < size; y += 30)
      body += `<path d="M0 ${y}${Array.from({ length: 6 }, () => 'q10-10 20 0t20 0').join('')}"/>`;
    body = `<g fill="none" stroke="#000" stroke-width="1.6">${body}</g>`;
  } else {
    // Telegram benzeri karalama: kararlı (seed) dağılım, döşemede tekrar eder.
    const next = random(7);
    for (let y = 20; y < size; y += 40)
      for (let x = 20; x < size; x += 40) {
        const path = DOODLES[Math.floor(next() * DOODLES.length)];
        const dx = x + Math.round((next() - 0.5) * 14);
        const dy = y + Math.round((next() - 0.5) * 14);
        const angle = Math.round(next() * 360);
        body += `<path transform="translate(${dx} ${dy}) rotate(${angle})" d="${path}"/>`;
      }
    body = `<g fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;
}

/** CSP: img-src data: izinli (background.html, loading.html); ağ isteği yok. */
export function wallpaperCssUrl(wall: Wall): string {
  const svg = wallpaperSvg(wall);
  return svg ? `url("data:image/svg+xml,${encodeURIComponent(svg)}")` : 'none';
}

// --- 11/12. Güç kararı (ölçüme dayalı, histerezisli) -------------------------
export type PowerSample = Readonly<{
  /** Olay döngüsü gecikmesi, son pencerenin 95. yüzdeliği (ms). */
  lagP95: number;
  /** Son penceredeki uzun görevlerin (>50 ms) toplam süresi (ms). */
  longTaskMs: number;
  /** Örneklenen karelerin kaçı 25 ms'den uzun (0-1); ölçülmediyse 0. */
  dropRatio: number;
  /** Kullanılan JS yığını / sınır (0-1); bilinmiyorsa 0. */
  heapRatio: number;
}>;

export const POWER_LIMITS = {
  lagP95: 60,
  longTaskMs: 400,
  dropRatio: 0.25,
  heapRatio: 0.85,
} as const;

/** Bir ölçüm penceresi "zorlanma" mı? Çıkış için eşiklerin yarısı (histerezis). */
export function isStrained(sample: PowerSample, wasLow: boolean): boolean {
  const factor = wasLow ? 0.5 : 1;
  return (
    sample.lagP95 > POWER_LIMITS.lagP95 * factor ||
    sample.longTaskMs > POWER_LIMITS.longTaskMs * factor ||
    sample.dropRatio > POWER_LIMITS.dropRatio * factor ||
    sample.heapRatio > POWER_LIMITS.heapRatio * (wasLow ? 0.9 : 1)
  );
}

export type PowerInput = Readonly<{
  mode: Layout['power'];
  batterySaver: boolean;
  onBattery: boolean;
  /** Uyarlanabilir modun son pencerelerdeki kararı (isStrained). */
  strained: boolean;
}>;

export function shouldSavePower(input: PowerInput): boolean {
  if (input.mode === 'Tasarruf') return true;
  if (input.batterySaver && input.onBattery) return true;
  return input.mode === 'Uyarlanabilir' && input.strained;
}

export function percentile(values: ReadonlyArray<number>, p: number): number {
  if (!values.length) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  );
}

// --- 5. Yükleme ekranı -------------------------------------------------------
export type LoadingColors = Readonly<{
  background: string;
  text: string;
  accent: string;
}>;

const VAR_COLORS: LoadingColors = {
  background: 'var(--axo-color-surface-primary)',
  text: 'var(--axo-color-label-primary)',
  accent: 'var(--axo-color-fill-accent)',
};

/**
 * Signal'in iki yükleme görünümü (.app-loading-screen: background.html,
 * App.dom.tsx Blank ve loading.html) için CSS. Renkler tema değişkenleri veya
 * main'in doğruladığı sabit değerler; anahtar kareler _layout.scss'te.
 */
export function loadingCss(
  style: Layout['loading'],
  colors: LoadingColors = VAR_COLORS
): string {
  if (style === 'Signal') return '';
  const root = '.app-loading-screen';
  const parts = [
    `${root}{background-color:${colors.background}!important;color:${colors.text}!important}`,
    `${root} .module-splash-screen__logo{background-color:${colors.accent}!important}`,
    `${root} .dot-container .dot{border-color:${colors.accent}!important}`,
  ];
  if (style === 'Halka') {
    parts.push(
      `${root} .dot-container{width:36px;height:36px;border:3px solid color-mix(in srgb,${colors.accent} 25%,transparent);border-top-color:${colors.accent};border-radius:50%;animation:layoutSpin 1s linear infinite}`,
      `${root} .dot-container .dot{display:none}`
    );
  } else if (style === 'Nabız') {
    parts.push(
      `${root} .module-splash-screen__logo{animation:layoutPulse 1.4s ease-in-out infinite}`,
      `${root} .dot-container{visibility:hidden}`
    );
  } else {
    parts.push(`${root} .dot-container{visibility:hidden}`);
  }
  return parts.join('\n');
}
