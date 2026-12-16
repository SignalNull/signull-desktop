// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Kilit" bölümü (2. tur) için main ve renderer arasında paylaşılan tipler,
// ayar anahtarları ve saf yardımcılar. Sır (parola, desen) burada tutulmaz.

export const LOCK_KEY = {
  blurLock: 'security.lock.blur-lock',
  blurDelay: 'security.lock.blur-delay-seconds',
  onOsLock: 'security.lock.on-os-lock',
  onSleep: 'security.lock.on-sleep',
  failWarn: 'security.lock.fail-warn',
  hideThumbnail: 'security.lock.hide-thumbnail',
  trayPrivate: 'security.lock.tray-private',
  panicShortcut: 'security.lock.panic-shortcut',
} as const;

export const BLUR_DELAY_CHOICES: ReadonlyArray<number> = [0, 3, 5, 10, 15, 30];
export const FAIL_WARN_CHOICES: ReadonlyArray<number> = [0, 3, 5, 10];

export const MIN_PATTERN_POINTS = 4;
export const MAX_IDS = 500;
const MAX_ID_LENGTH = 128;
const MAX_ACCELERATOR_LENGTH = 64;

/** Uygulama parolası değişirken eski bir parola yeniden girilirse. */
export const REUSE_ERROR =
  'Bu parolayı daha önce kullandın. Yine de kullanmak için tekrar gönder.';

/** Kilit ekranında gösterilen ek bilgi (LockState.extra). Sır içermez. */
export type LockExtraInfo = Readonly<{
  pattern: boolean;
  lastUnlockAt: number | null;
  failedSinceUnlock: number;
  osAuthName: string;
}>;

/**
 * Renderer'ın sohbet listesine ve sohbet görünümüne uyguladığı durum.
 * hide: listeden çıkarılacak sohbetler; cover: açılınca örtülecek sohbetler.
 * Sahte parola oturumunda kilitli sohbetler de hide'a girer, cover boş kalır;
 * renderer hangi oturumda olduğunu bilmez.
 */
export type SecureChatsState = Readonly<{
  hide: ReadonlyArray<string>;
  cover: ReadonlyArray<string>;
}>;

export const EMPTY_SECURE_STATE: SecureChatsState = { hide: [], cover: [] };

export type SecurityLogEntry = Readonly<{ at: number; event: 'duress-unlock' }>;

/** "Kilit" bölümünün gördüğü yapılandırma. Sahte oturumda hep boş görünür. */
export type LockConfig = Readonly<{
  appLock: boolean;
  pattern: boolean;
  decoy: boolean;
  duress: boolean;
  duressLog: boolean;
  chatPassword: boolean;
  hidden: ReadonlyArray<string>;
  locked: ReadonlyArray<string>;
  revealed: boolean;
  encrypted: boolean;
  panicRegistered: boolean;
  log: ReadonlyArray<SecurityLogEntry>;
}>;

export type OsAuthStatus = Readonly<{
  name: string;
  available: boolean;
  detail: string;
}>;

export type SecretKind = 'decoy' | 'duress' | 'chat';

export function isConversationId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH &&
    /^[\w-]+$/.test(value)
  );
}

export function parseIds(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter(isConversationId))].slice(0, MAX_IDS);
}

export function toggleId(
  list: ReadonlyArray<string>,
  id: string,
  on: boolean
): ReadonlyArray<string> {
  const rest = list.filter(x => x !== id);
  return on ? [...rest, id].slice(-MAX_IDS) : rest;
}

/** 3x3 desen: 0-8 arası, tekrarsız, en az 4 nokta. Geçersizse undefined. */
export function parsePattern(
  value: unknown
): ReadonlyArray<number> | undefined {
  if (
    !Array.isArray(value) ||
    value.length < MIN_PATTERN_POINTS ||
    value.length > 9
  ) {
    return undefined;
  }
  const ok = value.every(
    (x: unknown) =>
      typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 8
  );
  if (!ok || new Set(value).size !== value.length) {
    return undefined;
  }
  return value as ReadonlyArray<number>;
}

/** Desen, parola gibi scrypt'e verilecek sabit biçimli metne çevrilir. */
export function patternSecret(pattern: ReadonlyArray<number>): string {
  return `pattern:${pattern.join('-')}`;
}

const MODIFIERS = new Set([
  'commandorcontrol',
  'cmdorctrl',
  'control',
  'ctrl',
  'alt',
  'option',
  'altgr',
  'shift',
  'super',
  'meta',
  'command',
  'cmd',
]);

/**
 * 173: panik kısayolu. Electron accelerator biçimi; en az bir Shift dışı
 * değiştirici ve tek bir harf/rakam/F tuşu. Geçersizse undefined.
 */
export function parseAccelerator(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_ACCELERATOR_LENGTH) {
    return undefined;
  }
  const parts = value
    .split('+')
    .map(p => p.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return undefined;
  }
  const key = parts[parts.length - 1] ?? '';
  const mods = parts.slice(0, -1);
  const lowerMods = mods.map(m => m.toLowerCase());
  if (
    !lowerMods.every(m => MODIFIERS.has(m)) ||
    new Set(lowerMods).size !== lowerMods.length ||
    lowerMods.every(m => m === 'shift') ||
    !/^([A-Za-z0-9]|F([1-9]|1[0-9]|2[0-4]))$/.test(key)
  ) {
    return undefined;
  }
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join('+');
}

const COMMON = [
  '123456',
  'password',
  'parola',
  'sifre',
  'qwerty',
  'abc123',
  '111111',
  'signal',
  'asdf',
];

export type PasswordStrength = Readonly<{
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
}>;

const LABELS = ['Çok zayıf', 'Zayıf', 'Orta', 'İyi', 'Güçlü'] as const;

/** 10: kaba bir güç tahmini (uzunluk, karakter çeşitliliği, bilinen kalıplar). */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length === 0) {
    return { score: 0, label: LABELS[0] };
  }
  const lower = password.toLocaleLowerCase('tr-TR');
  const classes = [/[a-zçğıöşü]/, /[A-ZÇĞİÖŞÜ]/, /\d/, /[^\p{L}\d]/u].filter(
    re => re.test(password)
  ).length;
  const unique = new Set(password).size;
  let points = 0;
  points += password.length >= 8 ? 1 : 0;
  points += password.length >= 12 ? 1 : 0;
  points += password.length >= 16 ? 1 : 0;
  points += classes >= 2 ? 1 : 0;
  points += classes >= 3 ? 1 : 0;
  if (
    COMMON.some(word => lower.includes(word)) ||
    unique <= Math.max(2, password.length / 4) ||
    /(?:0123|1234|2345|3456|4567|5678|6789|abcd)/.test(lower)
  ) {
    points -= 2;
  }
  const score = Math.max(
    0,
    Math.min(4, points - 1)
  ) as PasswordStrength['score'];
  return { score, label: LABELS[score] };
}

type WithId = { id: string };
type MaybeLoaded =
  | { isLoading: true }
  | { isLoading: false; results: ReadonlyArray<unknown> };

const LIST_FIELDS = [
  'conversations',
  'archivedConversations',
  'pinnedConversations',
] as const;
const RESULT_FIELDS = ['conversationResults', 'contactResults'] as const;

/**
 * 174/175: sol panelin mod özelliklerinden gizli sohbetleri çıkarır, kilitli
 * sohbetlerin önizlemesini (son mesaj, taslak, yazıyor) maskeler. Signal'in
 * selector'larına dokunmaz; sadece bileşene giden props'u değiştirir.
 */
export function secureModeProps<P extends object>(
  props: P,
  hide: ReadonlySet<string>,
  cover: ReadonlySet<string>
): P {
  if (hide.size === 0 && cover.size === 0) {
    return props;
  }
  const mask = <T extends WithId>(item: T): T =>
    cover.has(item.id)
      ? {
          ...item,
          lastMessage: { text: 'Kilitli sohbet', deletedForEveryone: false },
          draftPreview: undefined,
          shouldShowDraft: false,
          typingContactIdTimestamps: {},
        }
      : item;
  const clean = (list: ReadonlyArray<unknown>): ReadonlyArray<unknown> =>
    list
      .filter(item => !hide.has((item as WithId).id))
      .map(item => mask(item as WithId));
  const source = props as Record<string, unknown>;
  const next: Record<string, unknown> = { ...source };
  let changed = false;
  for (const field of LIST_FIELDS) {
    const list = source[field];
    if (Array.isArray(list)) {
      next[field] = clean(list);
      changed = true;
    }
  }
  for (const field of RESULT_FIELDS) {
    const value = source[field] as MaybeLoaded | undefined;
    if (value != null && !value.isLoading) {
      next[field] = { ...value, results: clean(value.results) };
      changed = true;
    }
  }
  const messages = source.messageResults as MaybeLoaded | undefined;
  if (messages != null && !messages.isLoading) {
    next.messageResults = {
      ...messages,
      results: messages.results.filter(m => {
        const id = (m as { conversationId?: string }).conversationId;
        return id == null || (!hide.has(id) && !cover.has(id));
      }),
    };
    changed = true;
  }
  return changed ? (next as P) : props;
}
