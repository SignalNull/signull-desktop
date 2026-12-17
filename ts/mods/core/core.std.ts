// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Çekirdek modların saf yardımcıları (main + renderer + testler ortak).
import { fromBase64 } from '../../Bytes.std.ts';
import { fromWebSafeBase64 } from '../../util/webSafeBase64.std.ts';
import type { ModResult } from '../runner.std.ts';

export const HEALTH_SECTION_ID = 'core-health';

export type ModHealth = Readonly<{
  version: string;
  previousVersion: string | null;
  showUpgradeReport: boolean;
  main: ReadonlyArray<ModResult>;
  renderer: ReadonlyArray<ModResult>;
  disabledAtStartup: ReadonlyArray<string>;
  /** Bu açılışta karantinada olan modlar (65). */
  quarantinedAtStartup: ReadonlyArray<string>;
  /** Önceki oturumdan kalan ve bu oturumdaki süreç çökmeleri. */
  previousCrashes: CrashRecord | null;
  crashes: CrashRecord | null;
}>;

export const SETTING_KEY_PATTERN = /^[a-z0-9][a-z0-9.-]{0,63}$/;
export const MAX_SETTING_VALUE_BYTES = 64 * 1024;
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_IMPORT_KEYS = 1000;

export const CORE_KEY = {
  disabledMods: 'core.disabled-mods',
  lastVersion: 'core.last-version',
  profileColor: 'core.profile-color',
  profileBadge: 'core.profile-badge',
  proxyUrl: 'core.proxy-url',
  crossProfileNotify: 'core.cross-profile-notify',
  singleWindow: 'core.single-window-switch',
} as const;

/** Kapatılamayan modlar: kapatılırsa panel/ayar deposu çalışmaz, geri açılamaz. */
export const PROTECTED_MOD_IDS: ReadonlySet<string> = new Set([
  'settings',
  'core-main',
  'core-renderer',
]);

/**
 * Dışa aktarılmayan ve içe aktarılmayan anahtarlar: dosya yolları (DevTools
 * eklentisi gibi kod yükleyebilir), parola/anahtar türevleri, proxy kimlik
 * bilgisi ve makineye özel sürüm işareti.
 */
const NON_PORTABLE_KEY =
  /(?:^|[.-])(?:permission-grants|quarantined|start-errors|process-crashes|path|file|dir|hash|salt|secret|password|pin|token|proxy-url|last-version)$/;

export function isPortableSettingKey(key: string): boolean {
  return SETTING_KEY_PATTERN.test(key) && !NON_PORTABLE_KEY.test(key);
}

export function parseDisabledMods(value: unknown): ReadonlySet<string> {
  if (!Array.isArray(value)) {
    return new Set();
  }
  return new Set(
    value.filter(
      (id): id is string =>
        typeof id === 'string' && id.length <= 64 && !PROTECTED_MOD_IDS.has(id)
    )
  );
}

// --- Arızalı mod karantinası (65) --------------------------------------------

export const QUARANTINE_THRESHOLD = 3;

export const QUARANTINE_KEY = {
  /** { [modId]: üst üste başarısız başlangıç sayısı } */
  startErrors: 'core.start-errors',
  /** Karantinadaki modlar: kullanıcının kapattıklarından ayrı tutulur. */
  quarantined: 'core.quarantined',
  /** Son başarılı açılıştan beri süreç çökmeleri (bkz. CrashRecord). */
  crashes: 'core.process-crashes',
} as const;

export function parseQuarantined(value: unknown): ReadonlySet<string> {
  return parseDisabledMods(value);
}

function parseCounts(value: unknown): Record<string, number> {
  const counts: Record<string, number> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, count] of Object.entries(value).slice(0, 500)) {
      if (
        id.length <= 64 &&
        typeof count === 'number' &&
        Number.isInteger(count) &&
        count > 0
      ) {
        counts[id] = Math.min(count, QUARANTINE_THRESHOLD);
      }
    }
  }
  return counts;
}

/**
 * Bir sürecin (main veya renderer) başlangıç sonuçlarıyla sayaçları günceller:
 * başarısız +1, başarılı sıfırlanır, kapalı/listede olmayan dokunulmaz (diğer
 * sürecin sayaçları korunur). Eşiğe ulaşan mod karantinaya alınır; çekirdek
 * modlar asla karantinaya girmez.
 */
export function applyStartResults(
  previousCounts: unknown,
  previousQuarantine: unknown,
  results: ReadonlyArray<Readonly<{ id: string; status: string }>>
): {
  counts: Record<string, number>;
  quarantined: ReadonlyArray<string>;
  added: ReadonlyArray<string>;
} {
  const counts = parseCounts(previousCounts);
  const quarantined = new Set(parseQuarantined(previousQuarantine));
  const added: Array<string> = [];
  for (const { id, status } of results) {
    if (status === 'ok') {
      delete counts[id];
    } else if (status === 'failed' && !PROTECTED_MOD_IDS.has(id)) {
      const count = (counts[id] ?? 0) + 1;
      if (count >= QUARANTINE_THRESHOLD) {
        delete counts[id];
        if (!quarantined.has(id)) {
          quarantined.add(id);
          added.push(id);
        }
      } else {
        counts[id] = count;
      }
    }
  }
  return { counts, quarantined: [...quarantined].sort(), added };
}

export type CrashRecord = Readonly<{
  count: number;
  lastKind: string;
  lastReason: string;
  lastAt: string;
  /** Çökmeyle güvenle ilişkilendirilen modlar (başlangıçta tek bekleyen mod). */
  attributed: ReadonlyArray<string>;
}>;

export function parseCrashRecord(value: unknown): CrashRecord | null {
  const r = fieldsOf(value);
  if (typeof r.count !== 'number' || !(r.count > 0)) {
    return null;
  }
  return {
    count: Math.min(Math.floor(r.count), 9999),
    lastKind: shortText(r.lastKind, 32) ?? '',
    lastReason: shortText(r.lastReason, 32) ?? '',
    lastAt: shortText(r.lastAt, 40) ?? '',
    attributed: listOf(r.attributed, id => shortText(id, 64)).slice(0, 20),
  };
}

/**
 * Çöken renderer'ın başlangıcında bekleyen modlar: sadece tek mod bekliyorsa
 * çökme ona yazılır; birden fazla veya hiç yoksa ilişkilendirilmez.
 */
export function attributeCrash(
  pending: ReadonlyArray<string> | null
): string | undefined {
  return pending?.length === 1 && !PROTECTED_MOD_IDS.has(pending[0] ?? '')
    ? pending[0]
    : undefined;
}

export function recordCrash(
  previous: CrashRecord | null,
  crash: Readonly<{ kind: string; reason: string; at: string }>,
  attributed: string | undefined
): CrashRecord {
  const ids = new Set(previous?.attributed ?? []);
  if (attributed) {
    ids.add(attributed);
  }
  return {
    count: Math.min((previous?.count ?? 0) + 1, 9999),
    lastKind: crash.kind.slice(0, 32),
    lastReason: crash.reason.slice(0, 32),
    lastAt: crash.at.slice(0, 40),
    attributed: [...ids].slice(-20),
  };
}

export const PROFILE_COLORS = {
  blue: { label: 'Mavi', value: '#3a76f0' },
  teal: { label: 'Turkuaz', value: '#1b8a94' },
  green: { label: 'Yeşil', value: '#2f9c55' },
  yellow: { label: 'Sarı', value: '#b98900' },
  orange: { label: 'Turuncu', value: '#dd6b10' },
  red: { label: 'Kırmızı', value: '#d53a3a' },
  pink: { label: 'Pembe', value: '#c94389' },
  gray: { label: 'Gri', value: '#6b7280' },
} as const;

export type ProfileColorId = keyof typeof PROFILE_COLORS;

export function parseProfileColor(value: unknown): ProfileColorId | null {
  return typeof value === 'string' && Object.hasOwn(PROFILE_COLORS, value)
    ? (value as ProfileColorId)
    : null;
}

/** Rozet: en fazla 4 harf/rakam (ör. "İŞ", "EV"). */
export function parseProfileBadge(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().toLocaleUpperCase('tr-TR');
  return /^[\p{L}\p{N}]{1,4}$/u.test(trimmed) ? trimmed : null;
}

const PROXY_PROTOCOLS = new Set([
  'http:',
  'https:',
  'socks:',
  'socks4:',
  'socks4a:',
  'socks5:',
  'socks5h:',
]);

/** Signal'in createProxyAgent'ının kabul ettiği biçim; geçersizse undefined. */
export function parseProxyUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value || value.length > 256) {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (!PROXY_PROTOCOLS.has(url.protocol) || !url.hostname || !url.port) {
      return undefined;
    }
    return value;
  } catch {
    return undefined;
  }
}

export type WindowBounds = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}>;

export const BOUNDS_ARG = '--mods-bounds=';

export function formatBoundsArg(bounds: WindowBounds): string {
  const { x, y, width, height, maximized } = bounds;
  return `${BOUNDS_ARG}${x},${y},${width},${height},${maximized ? 1 : 0}`;
}

/** Profil geçişinde yeni pencerenin konumu; argv'den geldiği için sıkı doğrula. */
export function parseBoundsArg(
  argv: ReadonlyArray<string>
): WindowBounds | undefined {
  const arg = argv.find(a => a.startsWith(BOUNDS_ARG));
  const parts = arg?.slice(BOUNDS_ARG.length).split(',');
  if (parts?.length !== 5 || !parts.every(p => /^-?\d{1,5}$/.test(p))) {
    return undefined;
  }
  const [x, y, width, height, max] = parts.map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (width < 200 || height < 200 || width > 16384 || height > 16384) {
    return undefined;
  }
  return { x, y, width, height, maximized: max === 1 };
}

/**
 * mods.json içe aktarma doğrulaması: düz nesne, geçerli anahtarlar, değer
 * başına boyut sınırı. Taşınamaz anahtarlar (bkz. isPortableSettingKey) atlanır.
 */
export function validateSettingsImport(text: string): {
  values: Record<string, unknown>;
  skipped: ReadonlyArray<string>;
} {
  if (text.length > MAX_IMPORT_BYTES) {
    throw new Error('Dosya çok büyük (en fazla 1 MB).');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Dosya geçerli JSON değil.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Dosya bir ayar nesnesi değil.');
  }
  const entries = Object.entries(parsed);
  if (entries.length > MAX_IMPORT_KEYS) {
    throw new Error('Çok fazla ayar var.');
  }
  const values: Record<string, unknown> = {};
  const skipped: Array<string> = [];
  for (const [key, value] of entries) {
    if (
      !isPortableSettingKey(key) ||
      value == null ||
      JSON.stringify(value).length > MAX_SETTING_VALUE_BYTES
    ) {
      skipped.push(key.slice(0, 64));
      continue;
    }
    values[key] = value;
  }
  return { values, skipped };
}

export function pickPortableSettings(
  all: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(all).filter(([key]) => isPortableSettingKey(key))
  );
}

// --- Ayarlarda canlı önizleme: oturum içi geri alma -------------------------

export type SettingChange = Readonly<{
  key: string;
  /** Değişiklikten önceki değer (undefined: ayar yoktu, varsayılan geçerliydi). */
  previous: unknown;
  next: unknown;
}>;

export const MAX_SETTING_HISTORY = 50;

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Geçmişe bir değişiklik ekler. Art arda aynı anahtar (kaydırıcı, yazı alanı)
 * tek adım sayılır ve ilk "önceki" değer korunur; değer başa dönerse adım silinir.
 */
export function recordSettingChange(
  history: ReadonlyArray<SettingChange>,
  change: SettingChange,
  limit = MAX_SETTING_HISTORY
): ReadonlyArray<SettingChange> {
  const last = history.at(-1);
  if (last?.key === change.key) {
    const rest = history.slice(0, -1);
    return sameValue(last.previous, change.next)
      ? rest
      : [...rest, { ...last, next: change.next }];
  }
  if (sameValue(change.previous, change.next)) {
    return history;
  }
  return [...history, change].slice(-limit);
}

/**
 * Yeniden başlatma gerektiren ayar mı? Desen tam anahtar ya da `*` ile biten
 * önek (ör. `core.proxy-url`, `privacy.lock-*`).
 */
export function matchesSettingPattern(
  key: string,
  patterns: ReadonlyArray<string>
): boolean {
  return patterns.some(pattern =>
    pattern.endsWith('*')
      ? key.startsWith(pattern.slice(0, -1))
      : key === pattern
  );
}

// --- Otomatik uyumluluk raporu (scripts/update-mods.ps1 -Check) ---------------

export const COMPAT_REPORT_FILE = 'mods-compat.json';
export const MAX_COMPAT_REPORT_BYTES = 256 * 1024;

export type CompatStatus = 'ok' | 'conflict' | 'failed';

export type CompatReport = Readonly<{
  tag: string;
  base: string;
  createdAt: string;
  status: CompatStatus;
  conflicts: ReadonlyArray<Readonly<{ file: string; hook: boolean }>>;
  steps: ReadonlyArray<Readonly<{ name: string; ok: boolean }>>;
  typeErrors: ReadonlyArray<Readonly<{ file: string; group: string }>>;
  failedTests: ReadonlyArray<Readonly<{ title: string; group: string }>>;
  incompatibleMods: ReadonlyArray<string>;
}>;

const COMPAT_STATUSES = new Set<string>(['ok', 'conflict', 'failed']);
const MAX_COMPAT_ITEMS = 200;

const shortText = (value: unknown, max = 200): string | undefined =>
  typeof value === 'string' && value.length > 0
    ? value.replace(/[\r\n]+/g, ' ').slice(0, max)
    : undefined;

function listOf<T>(value: unknown, pick: (item: unknown) => T | undefined) {
  return Array.isArray(value)
    ? value
        .slice(0, MAX_COMPAT_ITEMS)
        .map(pick)
        .filter((x): x is T => x !== undefined)
    : [];
}

function fieldsOf(item: unknown): Record<string, unknown> {
  return item && typeof item === 'object'
    ? (item as Record<string, unknown>)
    : {};
}

/**
 * update-mods.ps1 -Check'in yazdığı JSON raporunu doğrular. Dosya diskten
 * okunduğu için güvenilmez sayılır: sadece bilinen alanlar, sınırlı uzunluk.
 */
export function parseCompatReport(text: string): CompatReport | null {
  if (text.length > MAX_COMPAT_REPORT_BYTES) {
    return null;
  }
  let raw: unknown;
  try {
    // PowerShell UTF-8 BOM ile yazabilir.
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return null;
  }
  const r = fieldsOf(raw);
  const tag = shortText(r.tag, 64);
  const status = typeof r.status === 'string' ? r.status : '';
  if (!tag || !COMPAT_STATUSES.has(status)) {
    return null;
  }
  return {
    tag,
    base: shortText(r.base, 64) ?? '',
    createdAt: shortText(r.createdAt, 40) ?? '',
    status: status as CompatStatus,
    conflicts: listOf(r.conflicts, item => {
      const { file, hook } = fieldsOf(item);
      const name = shortText(file);
      return name ? { file: name, hook: hook === true } : undefined;
    }),
    steps: listOf(r.steps, item => {
      const { name, ok } = fieldsOf(item);
      const label = shortText(name, 40);
      return label ? { name: label, ok: ok === true } : undefined;
    }),
    typeErrors: listOf(r.typeErrors, item => {
      const { file, group } = fieldsOf(item);
      const name = shortText(file);
      return name
        ? { file: name, group: shortText(group, 40) ?? '' }
        : undefined;
    }),
    failedTests: listOf(r.failedTests, item => {
      const { title, group } = fieldsOf(item);
      const name = shortText(title);
      return name
        ? { title: name, group: shortText(group, 40) ?? '' }
        : undefined;
    }),
    incompatibleMods: listOf(r.incompatibleMods, id => shortText(id, 64)),
  };
}

// --- 42/59/60: grup daveti bağlantıları --------------------------------------
// Davet içeriği kullanıcı girdisidir: burada yalnız yapı denetlenir, içerik
// (grup anahtarı, parola) asla loglanmaz veya döndürülmez.

export const MAX_INVITE_TEXT = 4096;

/**
 * Davetin geldiği yer. Harici: işletim sistemi sgnl:// ile başlattı; bunu
 * tarayıcı, başka bir uygulama veya komut satırı yapmış olabilir, ayırt
 * edilemez.
 */
export type InviteSource = 'Harici' | 'Sohbet' | 'Profil' | 'Pano';

export const INVITE_SOURCE_LABEL: Readonly<Record<InviteSource, string>> = {
  Harici:
    'Harici kaynak (tarayıcı, başka bir uygulama veya komut satırı; hangisi olduğu bilinemiyor)',
  Sohbet: 'Uygulama içi (sohbetteki bağlantı)',
  Profil: 'Başka bir hesaptan aktarıldı',
  Pano: 'Panodan yapıştırıldı',
};

export type InviteProblem = 'empty' | 'scheme' | 'truncated' | 'invalid';

export type InviteCheck =
  | Readonly<{ ok: true; code: string }>
  | Readonly<{ ok: false; problem: InviteProblem }>;

export const INVITE_PROBLEM_TEXT: Readonly<Record<InviteProblem, string>> = {
  empty: 'Panoda bir grup davet bağlantısı yok.',
  scheme:
    'Bağlantı biçimi tanınmadı. Grup daveti https://signal.group/# ile başlamalı.',
  truncated:
    'Bağlantı eksik görünüyor; kopyalanırken sonu kesilmiş olabilir. Bağlantının tamamını kopyalayıp yeniden dene.',
  invalid: 'Bağlantının içeriği geçerli bir grup daveti değil.',
};

function readVarint(
  bytes: Uint8Array<ArrayBuffer>,
  at: number
): { value: number; next: number } | undefined {
  let value = 0;
  for (let i = 0; i < 5; i += 1) {
    const byte = bytes[at + i];
    if (byte === undefined) return undefined;
    value += (byte % 128) * 2 ** (7 * i);
    if (byte < 0x80) return { value, next: at + i + 1 };
  }
  return undefined;
}

type Fields = 'truncated' | 'invalid' | Map<number, Uint8Array<ArrayBuffer>>;

// Yalnız uzunluk sınırlı (wire type 2) alanlardan oluşan protobuf mesajı.
function readMessage(bytes: Uint8Array<ArrayBuffer>): Fields {
  const fields = new Map<number, Uint8Array<ArrayBuffer>>();
  let at = 0;
  while (at < bytes.length) {
    const key = readVarint(bytes, at);
    if (!key) return 'truncated';
    if (key.value % 8 !== 2) return 'invalid';
    const size = readVarint(bytes, key.next);
    if (!size) return 'truncated';
    const end = size.next + size.value;
    if (end > bytes.length) return 'truncated';
    fields.set(Math.floor(key.value / 8), bytes.subarray(size.next, end));
    at = end;
  }
  return fields;
}

/** Signal'in GroupInviteLink.contentsV1 yapısına göre davet kodunu denetler. */
export function checkInviteCode(code: string): InviteCheck {
  if (!code) return { ok: false, problem: 'empty' };
  if (code.length > MAX_INVITE_TEXT || !/^[A-Za-z0-9_-]+={0,2}$/.test(code)) {
    return { ok: false, problem: 'invalid' };
  }
  const bare = code.replace(/=+$/, '');
  if (bare.length % 4 === 1) return { ok: false, problem: 'truncated' };
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(fromWebSafeBase64(bare));
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  const outer = readMessage(bytes);
  if (typeof outer === 'string') return { ok: false, problem: outer };
  const v1 = outer.get(1);
  if (!v1) return { ok: false, problem: 'invalid' };
  const inner = readMessage(v1);
  if (typeof inner === 'string') return { ok: false, problem: inner };
  const masterKey = inner.get(1);
  const password = inner.get(2);
  if (!masterKey || !password) {
    // İç mesaj eksikse ama dış uzunluk tutuyorsa içerik bozuktur.
    return { ok: false, problem: 'invalid' };
  }
  if (masterKey.length !== 32 || password.length === 0) {
    return { ok: false, problem: 'invalid' };
  }
  return { ok: true, code: bare };
}

const INVITE_URL =
  /^(?:https:\/\/signal\.group|sgnl:\/\/signal\.group|sgnl:\/\/joingroup)\/?#([^/\s]*)$/i;

/** Panodan veya argv'den gelen metni davet koduna çevirir. */
export function parseInviteText(text: string): InviteCheck {
  const value = text.trim();
  if (!value) return { ok: false, problem: 'empty' };
  if (value.length > MAX_INVITE_TEXT) return { ok: false, problem: 'invalid' };
  const match = INVITE_URL.exec(value);
  if (match) return checkInviteCode(match[1] ?? '');
  return /signal\.group|joingroup/i.test(value)
    ? { ok: false, problem: 'scheme' }
    : { ok: false, problem: 'empty' };
}

// --- 106: tek pencere geçişinde kapak ---------------------------------------

export const SWITCH_TIMEOUT_MS = 30_000;

export type SwitchState = 'done' | 'failed' | 'timeout' | 'wait';

/**
 * Hedef profil odaklandıysa geçiş biter. Başlatıcı süreç çıktı ve hedefin
 * çalışan süreci yoksa hedef açılamadı veya çöktü. Hiçbiri olmazsa zaman aşımı.
 */
export function switchState(
  s: Readonly<{
    since: number;
    now: number;
    focusedAt: number | undefined;
    alive: boolean;
    launcherExited: boolean;
    timeoutMs?: number;
  }>
): SwitchState {
  if (s.focusedAt !== undefined && s.focusedAt >= s.since) return 'done';
  if (s.launcherExited && !s.alive) return 'failed';
  if (s.now - s.since >= (s.timeoutMs ?? SWITCH_TIMEOUT_MS)) return 'timeout';
  return 'wait';
}

/**
 * Açılış tamamlanmadıysa bir kez yeniden başlatılır. Kurulumu süren yeni hesap
 * (QR/telefon ekranında beklemesi normal) ve geliştirme çalışması hariç.
 */
export function shouldRecoverStartup(s: {
  loaded: boolean;
  recovered: boolean;
  settingUp: boolean;
  packaged: boolean;
}): boolean {
  return !s.loaded && !s.recovered && !s.settingUp && s.packaged;
}
