// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// JSON tema -> CSS. Temalar kullanıcıdan gelir (güvenilmez girdi): sadece renk ve
// sayı kabul edilir, url()/import gibi dışarı istek atabilen her şey reddedilir.
// Signal'in sınıf adları yerine olabildiğince --axo-color-* token'larını ezer;
// token'lar Signal güncellemelerinde sınıf adlarından çok daha az değişir.

import { z } from 'zod';

const ALLOWED_CSS_FUNCTIONS = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'oklch',
  'oklab',
  'color-mix',
  'light-dark',
]);

export function isSafeCssColor(value: string): boolean {
  if (value.length > 120 || !/^[#a-zA-Z0-9\s.,%()/-]+$/.test(value)) {
    return false;
  }
  for (const [, name] of value.matchAll(/([a-zA-Z-]+)\s*\(/g)) {
    if (!name || !ALLOWED_CSS_FUNCTIONS.has(name.toLowerCase())) {
      return false;
    }
  }
  return true;
}

const color = z.string().refine(isSafeCssColor, 'Geçersiz renk değeri');

export const colorsSchema = z
  .object({
    background: color,
    surface: color,
    header: color,
    headerText: color,
    incomingBubble: color,
    incomingBorder: color,
    incomingText: color,
    outgoingBubble: color,
    outgoingText: color,
    incomingMeta: color,
    outgoingMeta: color,
    incomingLink: color,
    outgoingLink: color,
    accent: color,
    text: color,
    secondaryText: color,
    selectedChat: color,
  })
  .partial()
  .strict();

export const themeSchema = z
  .object({
    name: z.string().min(1).max(64),
    author: z.string().max(64).optional(),
    light: colorsSchema.optional(),
    dark: colorsSchema.optional(),
    radius: z
      .object({
        bubble: z.number().min(0).max(40),
        tail: z.number().min(0).max(40),
      })
      .partial()
      .strict()
      .optional(),
    density: z.enum(['compact', 'normal', 'comfortable']).optional(),
  })
  .strict();

export type ThemeType = z.infer<typeof themeSchema>;
export type ColorsType = z.infer<typeof colorsSchema>;
export type ColorKey = keyof ColorsType;

/** Düzenleyicide gösterilen alanlar (sıra = arayüz sırası). */
export const COLOR_FIELDS: ReadonlyArray<{ key: ColorKey; label: string }> = [
  { key: 'background', label: 'Zemin' },
  { key: 'surface', label: 'Yüzey (kenar çubuğu)' },
  { key: 'header', label: 'Başlık' },
  { key: 'headerText', label: 'Başlık yazısı' },
  { key: 'text', label: 'Yazı' },
  { key: 'secondaryText', label: 'İkincil yazı' },
  { key: 'selectedChat', label: 'Seçili sohbet' },
  { key: 'accent', label: 'Vurgu' },
  { key: 'incomingBubble', label: 'Gelen balon' },
  { key: 'incomingBorder', label: 'Gelen balon kenarı' },
  { key: 'incomingText', label: 'Gelen yazı' },
  { key: 'incomingMeta', label: 'Gelen saat/bilgi' },
  { key: 'incomingLink', label: 'Gelen bağlantı' },
  { key: 'outgoingBubble', label: 'Giden balon' },
  { key: 'outgoingText', label: 'Giden yazı' },
  { key: 'outgoingMeta', label: 'Giden saat/bilgi' },
  { key: 'outgoingLink', label: 'Giden bağlantı' },
];

const TOKEN_MAP: Readonly<
  Record<
    Exclude<
      ColorKey,
      | 'selectedChat'
      | 'headerText'
      | 'incomingBorder'
      | `${'incoming' | 'outgoing'}${'Text' | 'Meta' | 'Link'}`
    >,
    ReadonlyArray<string>
  >
> = {
  background: [
    '--axo-color-surface-primary',
    '--axo-color-legacy-signal-conversation-bg',
  ],
  surface: ['--axo-color-surface-secondary'],
  header: ['--axo-color-legacy-conversation-header-bg'],
  incomingBubble: ['--axo-color-surface-message-incoming'],
  outgoingBubble: ['--axo-color-surface-message-outgoing'],
  accent: [
    '--axo-color-fill-accent',
    '--axo-color-label-accent',
    '--axo-color-brand-primary',
    '--axo-color-border-selected',
  ],
  text: ['--axo-color-label-primary'],
  secondaryText: ['--axo-color-label-secondary'],
};

const MESSAGE_MARGIN = { compact: 2, normal: 6, comfortable: 10 } as const;

function rule(selector: string, decls: ReadonlyArray<string>): string {
  return decls.length ? `${selector} {\n  ${decls.join(';\n  ')};\n}\n` : '';
}

function compileColors(scope: string, colors: ColorsType): string {
  const tokens = Object.entries(TOKEN_MAP).flatMap(([key, vars]) => {
    const value = colors[key as keyof typeof TOKEN_MAP];
    return value ? vars.map(name => `${name}: ${value}`) : [];
  });

  const { surface, text, accent, background } = colors;
  if (surface && text) {
    tokens.push(
      '--axo-color-material-primary: ' + surface,
      '--axo-color-material-secondary: ' + surface,
      '--axo-color-material-dialog: ' + surface,
      '--axo-color-material-tertiary: var(--axo-color-surface-tertiary)',
      '--axo-color-material-quaternary: var(--axo-color-surface-quaternary)',
      '--axo-color-surface-card: color-mix(in srgb, ' +
        text +
        ' 4%, ' +
        surface +
        ')',
      '--axo-color-surface-tertiary: color-mix(in srgb, ' +
        text +
        ' 5%, ' +
        surface +
        ')',
      '--axo-color-surface-quaternary: color-mix(in srgb, ' +
        text +
        ' 10%, ' +
        surface +
        ')',
      '--axo-color-border-secondary: color-mix(in srgb, ' +
        text +
        ' 13%, transparent)',
      '--axo-color-label-placeholder: color-mix(in srgb, ' +
        text +
        ' 66%, transparent)'
    );
  }
  if (accent) {
    tokens.push(
      '--axo-color-border-focused-outer: ' + accent,
      '--axo-color-fill-accent-pressed: color-mix(in srgb, ' +
        accent +
        ' 87%, black)',
      '--axo-color-fill-accent-tint: color-mix(in srgb, ' +
        accent +
        ' 15%, transparent)'
    );
    if (titleBarColors({ header: accent }).text === '#000000') {
      tokens.push(
        '--axo-color-fill-accent: color-mix(in srgb, ' +
          accent +
          ' 64%, black)',
        '--axo-color-fill-accent-pressed: color-mix(in srgb, ' +
          accent +
          ' 55%, black)'
      );
    }
  }
  const muted = (value: string) =>
    `color-mix(in srgb, ${value} 70%, transparent)`;
  const out: Array<string> = [];
  if (colors.outgoingBubble) {
    // Signal giden balona sohbet rengini inline style ile basıyor; tema kazansın.
    out.push(`background: ${colors.outgoingBubble} !important`);
  }
  if (colors.outgoingText) {
    out.push(
      `color: ${colors.outgoingText}`,
      `--axo-color-label-primary-oncolor: ${colors.outgoingText}`
    );
  }
  const outMeta =
    colors.outgoingMeta ??
    (colors.outgoingText ? muted(colors.outgoingText) : undefined);
  if (outMeta) {
    // Saat ve tikler bu token'ı kullanır (.module-message__metadata--outgoing).
    out.push(`--axo-color-label-secondary-oncolor: ${outMeta}`);
  }

  const inc: Array<string> = [];
  if (colors.incomingText) {
    inc.push(`color: ${colors.incomingText}`);
  }
  if (colors.incomingBorder) {
    inc.push(`box-shadow: inset 0 0 0 1px ${colors.incomingBorder}`);
  }
  if (colors.incomingMeta) {
    inc.push(`--axo-color-label-secondary: ${colors.incomingMeta}`);
  }

  // .module-message__text ve içindeki <a> kendi rengini sabit basıyor; balon
  // kapsayıcısının color'ı yetmez, metne ve bağlantıya ayrıca ver.
  const textRules = (['incoming', 'outgoing'] as const).flatMap(dir => {
    const bubbleText = colors[`${dir}Text`];
    const link = colors[`${dir}Link`] ?? bubbleText;
    const base = `${scope} .module-message__container--${dir} .module-message__text`;
    return [
      rule(base, bubbleText ? [`color: ${bubbleText}`] : []),
      rule(`${base} a`, link ? [`color: ${link}`] : []),
    ];
  });

  const header = colors.headerText
    ? [
        `--axo-color-label-primary: ${colors.headerText}`,
        `--axo-color-label-secondary: ${muted(colors.headerText)}`,
        `color: ${colors.headerText}`,
      ]
    : [];

  if (colors.header) {
    header.push(
      'background-color: ' + colors.header,
      '--axo-color-surface-primary: ' + colors.header
    );
  }
  const rowClass = '.module-conversation-list__item--contact-or-conversation';
  const row = scope + ' ' + rowClass;
  const activeRow = titleBarColors({ header: colors.selectedChat });
  const selected =
    accent && surface
      ? 'color-mix(in srgb, ' + accent + ' 17%, ' + surface + ')'
      : undefined;
  const defaultRow = selected
    ? [
        '--conversation-item-bg: ' + selected,
        'box-shadow: inset 3px 0 ' + accent,
      ]
    : [];
  return [
    rule(scope, tokens),
    rule(
      row + ' ' + rowClass + '__content__header__name',
      text ? ['color: var(--axo-color-label-primary) !important'] : []
    ),
    ...['header__date', 'message__text'].map(part =>
      rule(
        row + ' ' + rowClass + '__content__' + part,
        colors.secondaryText
          ? ['color: var(--axo-color-label-secondary) !important']
          : []
      )
    ),
    rule(
      row + '--is-selected',
      activeRow.caption && activeRow.text
        ? [
            '--conversation-item-bg: ' + activeRow.caption,
            '--axo-color-label-primary: ' + activeRow.text,
            '--axo-color-label-secondary: ' + activeRow.text,
            'color: ' + activeRow.text,
          ]
        : defaultRow
    ),
    rule(
      scope + ' .module-message__text::selection',
      accent
        ? ['background-color: var(--axo-color-fill-accent)', 'color: #fff']
        : []
    ),
    rule(
      'html:not([data-mods-background]) ' +
        scope +
        ' .ConversationView__timeline--container',
      background ? ['background-color: ' + background] : []
    ),
    rule(
      scope + ' .CompositionArea',
      surface && text ? ['background-color: ' + surface, 'color: ' + text] : []
    ),
    rule(scope + ' .ModsDrawer__Header:not([data-mods-profile-color])', header),

    rule(`${scope} .module-message__container--outgoing`, out),
    rule(`${scope} .module-message__container--incoming`, inc),
    ...textRules,
    rule(`${scope} .module-ConversationHeader`, header),
  ].join('');
}

export function compileThemeCss(theme: ThemeType): string {
  const parts = [
    `/* signal-mods tema: ${theme.name.replace(/\*\//g, '')} */\n`,
  ];
  if (theme.light) {
    parts.push(compileColors('body.light-theme', theme.light));
  }
  if (theme.dark) {
    parts.push(compileColors('body.dark-theme', theme.dark));
  }

  const container: Array<string> = [];
  if (theme.radius?.bubble !== undefined) {
    container.push(`border-radius: ${theme.radius.bubble}px`);
  }
  if (theme.density) {
    container.push(`margin-block: ${MESSAGE_MARGIN[theme.density]}px`);
  }
  // body öneki Signal'in tekil sınıf kuralını ezer; gruplanmış mesajların
  // 4px köşe/1px boşluk kuralları (daha spesifik) korunur.
  parts.push(rule('body .module-message__container', container));

  if (theme.radius?.tail !== undefined) {
    const tail = `${theme.radius.tail}px`;
    parts.push(
      rule('body .module-message--incoming .module-message__container', [
        `border-end-start-radius: ${tail}`,
      ]),
      rule('body .module-message--outgoing .module-message__container', [
        `border-end-end-radius: ${tail}`,
      ])
    );
  }
  return parts.join('');
}

// --- İçe/dışa aktarma ve kaydetme yardımcıları (saf; main'de kullanılır) ---

export const MAX_THEME_BYTES = 64 * 1024;

export type ParseResult =
  | Readonly<{ ok: true; theme: ThemeType }>
  | Readonly<{ ok: false; error: string }>;

export function parseThemeJson(text: string): ParseResult {
  if (text.length > MAX_THEME_BYTES) {
    return { ok: false, error: 'Dosya en fazla 64 KB olabilir.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Geçerli bir JSON değil.' };
  }
  const result = themeSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      error:
        `Tema geçersiz: ${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}`.trim(),
    };
  }
  return { ok: true, theme: result.data };
}

/** Ad alınmışsa "Ad (2)", "Ad (3)"... (64 karakter sınırı korunur). */
export function uniqueThemeName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map(n => n.toLocaleLowerCase('tr')));
  if (!used.has(name.toLocaleLowerCase('tr'))) {
    return name;
  }
  for (let i = 2; ; i += 1) {
    const suffix = ` (${i})`;
    const candidate = `${name.slice(0, 64 - suffix.length)}${suffix}`;
    if (!used.has(candidate.toLocaleLowerCase('tr'))) {
      return candidate;
    }
  }
}

/** Tema adından klasörde çakışmayan güvenli bir dosya adı (yol ayırıcı yok). */
export function themeFileName(name: string, taken: Iterable<string>): string {
  const slug =
    name
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'i')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'tema';
  const used = new Set([...taken].map(f => f.toLowerCase()));
  let file = `${slug}.json`;
  for (let i = 2; used.has(file); i += 1) {
    file = `${slug}-${i}.json`;
  }
  return file;
}

/** #rgb / #rrggbb -> Windows COLORREF (0x00BBGGRR); başka biçimler: undefined. */
export function hexToColorRef(value: string | undefined): number | undefined {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value?.trim() ?? '');
  if (!match?.[1]) {
    return undefined;
  }
  const hex = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return b * 0x10000 + g * 0x100 + r;
}

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Üst bar (Windows başlık çubuğu) renkleri: başlık > yüzey > zemin. Yazı rengi
 * verilmemişse zemine göre okunur olanı (WCAG bağıl parlaklık) seçilir.
 */
export function titleBarColors(
  colors: Readonly<Partial<Record<string, string>>> | undefined
): { caption?: string; text?: string } {
  const caption = [colors?.header, colors?.surface, colors?.background].find(
    value => value != null && HEX_COLOR.test(value.trim())
  );
  if (caption == null) {
    return {};
  }
  const explicit = colors?.headerText;
  if (explicit != null && HEX_COLOR.test(explicit.trim())) {
    return { caption, text: explicit };
  }
  const ref = hexToColorRef(caption) ?? 0;
  const channel = (shift: number) => {
    const c = (Math.floor(ref / 2 ** shift) % 256) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(16);
  return { caption, text: luminance > 0.179 ? '#000000' : '#FFFFFF' };
}
