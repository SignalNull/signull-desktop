// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'devtools' grubunun saf mantığı (main ve renderer ortak, Electron yok).
// Signal'deki iki MOD HOOK da buradan okur: RemoteConfig.isEnabled ve
// MessageTextRenderer (kod bloğu aralıkları).
import { BodyRange } from '../../types/BodyRange.std.ts';

// --- 20: kod bloğu ---------------------------------------------------------

export type CodeBlock = Readonly<{ start: number; length: number }>;

const FENCE = '```';

/** ``` ... ``` çiftlerini (çitler dahil) bulur; kapanmayan çit yok sayılır. */
export function findCodeBlocks(text: string): Array<CodeBlock> {
  const blocks: Array<CodeBlock> = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf(FENCE, from);
    if (open === -1) {
      break;
    }
    const close = text.indexOf(FENCE, open + FENCE.length);
    if (close === -1) {
      break;
    }
    blocks.push({ start: open, length: close + FENCE.length - open });
    from = close + FENCE.length;
  }
  return blocks;
}

let codeBlocksEnabled = false;
export function setCodeBlocksEnabled(enabled: boolean): void {
  codeBlocksEnabled = enabled;
}

/**
 * Sadece görüntüleme: kod bloklarını Signal'in kendi MONOSPACE biçimine çevirir.
 * Mesaj metni ve kayıtlı bodyRanges değişmez; React metni düz metin basar.
 */
export function getModCodeBlockRanges(
  text: string,
  textLength: number
): Array<BodyRange<BodyRange.Formatting>> {
  if (!codeBlocksEnabled || !text.includes(FENCE)) {
    return [];
  }
  return findCodeBlocks(text.slice(0, textLength)).map(block => ({
    ...block,
    style: BodyRange.Style.MONOSPACE,
  }));
}

// --- 97: özellik bayrakları --------------------------------------------------

/**
 * Yerel override'a izin verilen bayraklar: sadece bu cihazda tanı/uyarı
 * gösterirler, sunucuya giden hiçbir isteği veya protokolü değiştirmezler.
 * (Signal ikisini de sadece üretim dışı sürümlerde kullanır.)
 */
export const SAFE_FLAG_OVERRIDES: ReadonlyArray<string> = [
  'desktop.loggingErrorToasts',
  'desktop.heapSizeWarning',
];

let flagOverrides: Readonly<Record<string, boolean>> = {};

export function setModFlagOverrides(next: unknown): void {
  const clean: Record<string, boolean> = {};
  if (next && typeof next === 'object') {
    for (const [name, value] of Object.entries(next)) {
      if (SAFE_FLAG_OVERRIDES.includes(name) && typeof value === 'boolean') {
        clean[name] = value;
      }
    }
  }
  flagOverrides = clean;
}

export function getModFlagOverride(name: string): boolean | undefined {
  return flagOverrides[name];
}

// --- 98: custom.css ----------------------------------------------------------

export const MAX_CUSTOM_CSS_BYTES = 256 * 1024;

// Dışarıya istek atabilen veya filtreyi atlatabilen her şey: url(), @import,
// image-set(), src(), kaçış dizileri (u\72l( gibi) ve eski IE/Firefox bağları.
const FORBIDDEN_CSS =
  /url\s*\(|@import|image-set\s*\(|src\s*\(|\\|expression\s*\(|-moz-binding|behavior\s*:/i;

/** Sorun yoksa undefined, varsa Türkçe hata metni döner. */
export function checkCustomCss(css: string): string | undefined {
  if (css.length > MAX_CUSTOM_CSS_BYTES) {
    return 'custom.css çok büyük (en fazla 256 KB).';
  }
  const match = FORBIDDEN_CSS.exec(css);
  if (match) {
    return `custom.css reddedildi: "${match[0]}" kullanılamaz (dışarıya istek veya kaçış dizisi).`;
  }
  return undefined;
}

// --- 84/85: monitörler ---------------------------------------------------------

export const MONITOR_LIMIT = 300;

/** Sona ekler, en eski kayıtları atarak boyutu sınırlı tutar. */
export function pushBounded<T>(list: Array<T>, item: T, limit: number): void {
  list.push(item);
  if (list.length > limit) {
    list.splice(0, list.length - limit);
  }
}

/** Sadece host; yol, sorgu ve kimlik bilgisi asla dönmez. */
export function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host || parsed.protocol;
  } catch {
    return '(geçersiz)';
  }
}

/** IPC argümanlarının yaklaşık boyutu (bayt/karakter); içerik saklanmaz. */
export function estimateIpcSize(args: ReadonlyArray<unknown>): number {
  let total = 0;
  for (const arg of args) {
    if (typeof arg === 'string') {
      total += arg.length;
    } else if (ArrayBuffer.isView(arg) || arg instanceof ArrayBuffer) {
      total += arg.byteLength;
    } else if (arg !== undefined) {
      try {
        total += JSON.stringify(arg)?.length ?? 0;
      } catch {
        // Döngüsel veya serileştirilemeyen değer: boyutu bilinmiyor.
      }
    }
  }
  return total;
}

// --- 100: IPC konsolu ----------------------------------------------------------

/** IPC konsolundan çağrılabilen, yan etkisiz (sadece okuyan) mod kanalları. */
export const READONLY_MOD_CHANNELS = [
  'mods:settings:get-all',
  'mods:themes:list',
  'mods:devtools:status',
  'mods:devtools:network',
  'mods:devtools:ipc',
] as const;

const SECRET_KEY = /pin|pass|hash|salt|secret|lock|token/i;

/** Parola/PIN özeti gibi alanları gizler (konsolda göstermek için). */
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactSecrets);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        SECRET_KEY.test(key) ? '[gizlendi]' : redactSecrets(inner),
      ])
    );
  }
  return value;
}
