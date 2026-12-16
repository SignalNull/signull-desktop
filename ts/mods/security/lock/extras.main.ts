// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Kilit" bölümünün main tarafı (2. tur). Uygulama kilidine (lock.main.ts)
// setLockHooks ile bağlanır. Bütün sırlar (desen, sahte/zorlama parolası,
// sohbet parolası, eski parola özetleri) scrypt özeti olarak, gizli/kilitli
// sohbet listesi ve güvenlik günlüğüyle birlikte userData/mods-security-lock2.bin
// dosyasında durur; safeStorage varsa dosya şifrelidir. Renderer sadece sonucu
// ve listeden ne gizleneceğini görür, sahte oturumda olduğunu göremez.
import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  powerMonitor,
  safeStorage,
  systemPreferences,
} from 'electron';
import { checkAvailability } from '@signalapp/windows-ucv';
import type { Availability } from '@signalapp/windows-ucv';

import { createLogger } from '../../../logging/log.std.ts';
import { drop } from '../../../util/drop.std.ts';
import type { Mod } from '../../runner.std.ts';
import { getModSetting, onModSettingChange } from '../../settings.main.ts';
import { lockCore, setLockHooks } from '../lock.main.ts';
import type { UnlockKind } from '../lock.main.ts';
import {
  hashPassword,
  lockoutDelayMs,
  parsePasswordHash,
  validatePassword,
  verifyPassword,
} from '../password.node.ts';
import type { PasswordHash } from '../password.node.ts';
import type { UnlockResult } from '../types.std.ts';
import {
  BLUR_DELAY_CHOICES,
  FAIL_WARN_CHOICES,
  LOCK_KEY,
  isConversationId,
  parseAccelerator,
  parseIds,
  parsePattern,
  patternSecret,
  toggleId,
} from './model.std.ts';
import type {
  LockConfig,
  OsAuthStatus,
  SecretKind,
  SecureChatsState,
  SecurityLogEntry,
} from './model.std.ts';

const log = createLogger('mods:security:lock2');

const CHANNEL = 'mods:security:lock2';
const MAX_HISTORY = 5;
const MAX_LOG = 100;
const MAX_SECRET_INPUT = 1024;

type Store = {
  pattern: PasswordHash | null;
  decoy: PasswordHash | null;
  duress: PasswordHash | null;
  duressLog: boolean;
  chatPassword: PasswordHash | null;
  history: ReadonlyArray<PasswordHash>;
  hidden: ReadonlyArray<string>;
  locked: ReadonlyArray<string>;
  /** Son açılıştan beri hatalı deneme (kilit ekranında gösterilir). */
  failures: number;
  /** Gerçek kullanıcıya henüz bildirilmemiş hatalı deneme (sahte açılış sıfırlamaz). */
  unreported: number;
  lastUnlockAt: number | null;
  /** Sohbet kilidi / gizli klasör / ayar doğrulaması için ayrı deneme sınırı. */
  chatFailures: number;
  log: ReadonlyArray<SecurityLogEntry>;
};

const EMPTY_STORE: Store = {
  pattern: null,
  decoy: null,
  duress: null,
  duressLog: false,
  chatPassword: null,
  history: [],
  hidden: [],
  locked: [],
  failures: 0,
  unreported: 0,
  lastUnlockAt: null,
  chatFailures: 0,
  log: [],
};

const storePath = () =>
  join(app.getPath('userData'), 'mods-security-lock2.bin');

function canEncrypt(): boolean {
  return (
    safeStorage.isEncryptionAvailable() &&
    !(
      process.platform === 'linux' &&
      safeStorage.getSelectedStorageBackend() === 'basic_text'
    )
  );
}

function parseStore(raw: unknown): Store {
  const r = (raw != null && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const hash = (v: unknown) =>
    v == null ? null : (parsePasswordHash(v) ?? null);
  const count = (v: unknown) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0
      ? Math.min(v, 1_000_000)
      : 0;
  return {
    pattern: hash(r.pattern),
    decoy: hash(r.decoy),
    duress: hash(r.duress),
    duressLog: r.duressLog === true,
    chatPassword: hash(r.chatPassword),
    history: (Array.isArray(r.history) ? r.history : [])
      .map(parsePasswordHash)
      .filter((h): h is PasswordHash => h != null)
      .slice(-MAX_HISTORY),
    hidden: parseIds(r.hidden),
    locked: parseIds(r.locked),
    failures: count(r.failures),
    unreported: count(r.unreported),
    lastUnlockAt: typeof r.lastUnlockAt === 'number' ? r.lastUnlockAt : null,
    chatFailures: count(r.chatFailures),
    log: (Array.isArray(r.log) ? r.log : [])
      .filter(
        (e): e is SecurityLogEntry =>
          e != null &&
          typeof e === 'object' &&
          typeof (e as SecurityLogEntry).at === 'number' &&
          (e as SecurityLogEntry).event === 'duress-unlock'
      )
      .slice(-MAX_LOG),
  };
}

function load(): Store {
  const path = storePath();
  let buf: Buffer<ArrayBuffer>;
  try {
    buf = readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.error('kilit ek dosyası okunamadı');
    }
    return EMPTY_STORE;
  }
  try {
    // '{' ile başlıyorsa şifreleme yokken yazılmış düz JSON (özetler ve kimlikler).
    const text =
      buf[0] === 0x7b ? buf.toString('utf8') : safeStorage.decryptString(buf);
    return parseStore(JSON.parse(text));
  } catch (error) {
    // İçerik loglanmaz (JSON hatası parça içerebilir). Dosya silinmez, kenara alınır.
    log.error(
      `kilit ek dosyası çözülemedi (${(error as Error).name}), .corrupt olarak saklandı`
    );
    try {
      renameSync(path, `${path}.corrupt`);
    } catch {
      // yeniden adlandırılamazsa bir sonraki kayıt üzerine yazar
    }
    return EMPTY_STORE;
  }
}

let store: Store = EMPTY_STORE;

function save(next: Store): void {
  store = next;
  const path = storePath();
  const json = JSON.stringify(store);
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, canEncrypt() ? safeStorage.encryptString(json) : json, {
    mode: 0o600,
  });
  renameSync(tmp, path);
}

// --- Oturum (sadece bellekte) ---------------------------------------------
let decoySession = false;
let revealed = false;
const unlockedChats = new Set<string>();
let chatBlockedUntil = 0;
let chatVerifying = false;
let panicRegistered: string | undefined;
let thumbnailClipped = false;
let dummyHash: Promise<PasswordHash> | undefined;
/** Ayarlanmamış sahte/zorlama parolası yerine karşılaştırılan rastgele özet. */
const getDummyHash = () =>
  (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

function sendAll(channel: string, ...args: ReadonlyArray<unknown>): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, ...args);
  }
}

function secureState(): SecureChatsState {
  if (decoySession) {
    return {
      hide: [...new Set([...store.hidden, ...store.locked])],
      cover: [],
    };
  }
  return {
    hide: revealed ? [] : store.hidden,
    cover: store.locked.filter(id => !unlockedChats.has(id)),
  };
}

function broadcastSecure(): void {
  sendAll(`${CHANNEL}:changed`, secureState());
}

function config(): LockConfig {
  const base = {
    appLock: lockCore.isEnabled(),
    pattern: store.pattern != null,
    encrypted: canEncrypt(),
    panicRegistered: panicRegistered != null,
  };
  if (decoySession) {
    return {
      ...base,
      decoy: false,
      duress: false,
      duressLog: false,
      chatPassword: false,
      hidden: [],
      locked: [],
      revealed: false,
      log: [],
    };
  }
  return {
    ...base,
    decoy: store.decoy != null,
    duress: store.duress != null,
    duressLog: store.duressLog,
    chatPassword: store.chatPassword != null,
    hidden: store.hidden,
    locked: store.locked,
    revealed,
    log: store.log,
  };
}

function setting<T>(key: string, choices: ReadonlyArray<T>, fallback: T): T {
  const value = getModSetting<unknown>(key, fallback);
  return choices.includes(value as T) ? (value as T) : fallback;
}

const flag = (key: string): boolean =>
  getModSetting<unknown>(key, false) === true;

function requireNormal(): void {
  if (lockCore.isLocked()) {
    throw new Error('Uygulama kilitli');
  }
  if (decoySession) {
    throw new Error('Bu işlem şu anda yapılamıyor');
  }
}

const isSecretInput = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_SECRET_INPUT;

/** 186: sohbet kilidi, gizli klasör ve ayar doğrulaması için artan bekleme. */
async function guarded(verify: () => Promise<boolean>): Promise<UnlockResult> {
  const now = Date.now();
  if (chatBlockedUntil > now) {
    return {
      ok: false,
      error: 'Çok fazla hatalı deneme',
      retryAfterMs: chatBlockedUntil - now,
    };
  }
  if (chatVerifying) {
    return { ok: false, error: 'Doğrulama sürüyor', retryAfterMs: 0 };
  }
  chatVerifying = true;
  try {
    if (await verify()) {
      chatBlockedUntil = 0;
      if (store.chatFailures > 0) {
        save({ ...store, chatFailures: 0 });
      }
      return { ok: true, retryAfterMs: 0 };
    }
    const chatFailures = store.chatFailures + 1;
    save({ ...store, chatFailures });
    chatBlockedUntil = Date.now() + lockoutDelayMs(chatFailures);
    log.warn(`hatalı sohbet/ayar parolası denemesi (${chatFailures})`);
    return {
      ok: false,
      error: 'Parola yanlış',
      retryAfterMs: Math.max(0, chatBlockedUntil - Date.now()),
    };
  } finally {
    chatVerifying = false;
  }
}

async function requireAppPassword(value: unknown): Promise<void> {
  if (!lockCore.isEnabled()) {
    throw new Error('Önce uygulama kilidini etkinleştir');
  }
  const result = await guarded(() => lockCore.verifyAppPassword(value));
  if (!result.ok) {
    throw new Error(result.error ?? 'Parola yanlış');
  }
}

const hasSecondary = () => store.chatPassword != null || lockCore.isEnabled();

/** Sohbet kilidi ve gizli klasör: sohbet parolası, yoksa uygulama parolası. */
async function verifySecondary(value: unknown): Promise<boolean> {
  if (!isSecretInput(value) || decoySession) {
    return false;
  }
  if (store.chatPassword) {
    return verifyPassword(value, store.chatPassword);
  }
  return lockCore.verifyAppPassword(value);
}

async function anyMatch(
  value: string,
  hashes: ReadonlyArray<PasswordHash | null | undefined>
): Promise<boolean> {
  const results = await Promise.all(
    hashes
      .filter((h): h is PasswordHash => h != null)
      .map(h => verifyPassword(value, h))
  );
  return results.some(Boolean);
}

// --- Sistem tetikleyicileri ------------------------------------------------
function applyThumbnail(locked: boolean): void {
  if (process.platform !== 'win32') {
    return;
  }
  const clip = locked && flag(LOCK_KEY.hideThumbnail);
  if (clip === thumbnailClipped) {
    return;
  }
  thumbnailClipped = clip;
  for (const win of BrowserWindow.getAllWindows()) {
    // 1x1 kırpma önizlemeyi boşaltır; boş bölge tüm pencereye geri döndürür.
    win.setThumbnailClip(
      clip
        ? { x: 0, y: 0, width: 1, height: 1 }
        : { x: 0, y: 0, width: 0, height: 0 }
    );
  }
}

function panic(): void {
  log.info('panik kısayolu');
  lockCore.lock();
  for (const win of BrowserWindow.getAllWindows()) {
    win.hide();
  }
}

function applyPanicShortcut(): void {
  if (panicRegistered) {
    globalShortcut.unregister(panicRegistered);
    panicRegistered = undefined;
  }
  const accelerator = parseAccelerator(
    getModSetting<unknown>(LOCK_KEY.panicShortcut, '')
  );
  if (!accelerator) {
    return;
  }
  try {
    if (globalShortcut.register(accelerator, panic)) {
      panicRegistered = accelerator;
    } else {
      log.warn(
        'panik kısayolu kaydedilemedi (başka uygulama kullanıyor olabilir)'
      );
    }
  } catch {
    log.warn('panik kısayolu geçersiz');
  }
}

const WINDOWS_HELLO: Record<Availability, string> = {
  available: 'Kullanılabilir',
  deviceBusy: 'Doğrulama aygıtı meşgul',
  deviceNotPresent: 'Bu cihazda Windows Hello aygıtı yok',
  disabledByPolicy: 'Windows Hello yönetici ilkesiyle kapatılmış',
  notConfiguredForUser: 'Windows Hello bu kullanıcı için kurulmamış',
  unknown: 'Windows Hello durumu bilinmiyor',
};

async function osAuthStatus(): Promise<OsAuthStatus> {
  if (process.platform === 'win32') {
    try {
      const availability = await checkAvailability();
      return {
        name: 'Windows Hello',
        available: availability === 'available',
        detail: WINDOWS_HELLO[availability] ?? WINDOWS_HELLO.unknown,
      };
    } catch {
      return {
        name: 'Windows Hello',
        available: false,
        detail: 'Windows Hello durumu okunamadı',
      };
    }
  }
  if (process.platform === 'darwin') {
    const available = systemPreferences.canPromptTouchID();
    return {
      name: 'Touch ID',
      available,
      detail: available
        ? 'Kullanılabilir'
        : 'Bu Mac’te Touch ID kullanılamıyor',
    };
  }
  return {
    name: 'Sistem doğrulaması',
    available: false,
    detail: 'Bu işletim sisteminde desteklenmiyor',
  };
}

function onUnlock(kind: UnlockKind): void {
  const isDecoy = kind === 'decoy' || kind === 'duress';
  decoySession = isDecoy;
  revealed = false;
  unlockedChats.clear();
  const now = Date.now();
  const reported = store.unreported;
  const logDuress = kind === 'duress' && store.duressLog && canEncrypt();
  save({
    ...store,
    failures: 0,
    lastUnlockAt: now,
    unreported: isDecoy ? store.unreported : 0,
    log: logDuress
      ? [...store.log, { at: now, event: 'duress-unlock' as const }].slice(
          -MAX_LOG
        )
      : store.log,
  });
  broadcastSecure();
  const threshold = setting(LOCK_KEY.failWarn, FAIL_WARN_CHOICES, 0);
  if (!isDecoy && threshold > 0 && reported >= threshold) {
    // Kilit açıldı yayınından sonra gitsin: kilit ekranı yeni öğeleri inert yapar.
    setTimeout(() => sendAll('mods:security:lock-warning', reported), 0);
  }
}

export const lockExtrasMod: Mod = {
  id: 'security-lock-extras',
  start() {
    store = load();
    drop(getDummyHash());
    chatBlockedUntil =
      store.chatFailures > 0
        ? Date.now() + lockoutDelayMs(store.chatFailures)
        : 0;

    setLockHooks({
      async verifyDecoy(password) {
        // Ayarlı olsun olmasın iki özet de hesaplanır: süre ipucu vermesin.
        const dummy = await getDummyHash();
        const [decoy, duress] = await Promise.all([
          verifyPassword(password, store.decoy ?? dummy),
          verifyPassword(password, store.duress ?? dummy),
        ]);
        if (duress && store.duress) {
          return 'duress';
        }
        return decoy && store.decoy ? 'decoy' : undefined;
      },
      onUnlock,
      onFailure() {
        save({
          ...store,
          failures: store.failures + 1,
          unreported: store.unreported + 1,
        });
      },
      onLockChange(locked) {
        if (locked) {
          decoySession = false;
          revealed = false;
          unlockedChats.clear();
          broadcastSecure();
        }
        applyThumbnail(locked);
      },
      async checkNewPassword(password, current) {
        if (await anyMatch(password, [store.decoy, store.duress])) {
          return 'conflict';
        }
        return (await anyMatch(password, [current, ...store.history]))
          ? 'reused'
          : undefined;
      },
      onPasswordChanged(previous) {
        if (previous) {
          save({
            ...store,
            history: [...store.history, previous].slice(-MAX_HISTORY),
          });
        }
      },
      onLockRemoved() {
        // Sohbet parolası yoksa gizli/kilitli sohbetler açılamaz hale gelmesin.
        const keepLists = store.chatPassword != null;
        save({
          ...store,
          pattern: null,
          decoy: null,
          duress: null,
          hidden: keepLists ? store.hidden : [],
          locked: keepLists ? store.locked : [],
        });
        broadcastSecure();
      },
      info: () => ({
        pattern: store.pattern != null,
        lastUnlockAt: store.lastUnlockAt,
        failedSinceUnlock: store.failures,
        osAuthName:
          process.platform === 'darwin' ? 'Touch ID' : 'Windows Hello',
      }),
    });
    lockCore.restoreFailures(store.failures);
    lockCore.broadcast();

    ipcMain.handle(`${CHANNEL}:secure-state`, () => secureState());
    ipcMain.handle(`${CHANNEL}:config`, () => {
      // Sahte oturumda hata değil, "hiçbir şey ayarlı değil" görünümü döner.
      if (lockCore.isLocked()) {
        throw new Error('Uygulama kilitli');
      }
      return config();
    });
    ipcMain.handle(`${CHANNEL}:os-auth-status`, () => osAuthStatus());

    // 2: desenle kilit açma; parola ile aynı deneme sınırını paylaşır.
    ipcMain.handle('mods:security:unlock-pattern', (_event, value: unknown) => {
      if (!lockCore.isLocked()) {
        return { ok: false, error: 'Kilitli değil', retryAfterMs: 0 };
      }
      const pattern = parsePattern(value);
      return lockCore.tryUnlock(async () =>
        pattern != null &&
        store.pattern != null &&
        (await verifyPassword(patternSecret(pattern), store.pattern))
          ? 'pattern'
          : undefined
      );
    });

    ipcMain.handle(
      `${CHANNEL}:set-pattern`,
      async (_event, appPassword: unknown, value: unknown) => {
        requireNormal();
        let next: PasswordHash | null = null;
        if (value != null) {
          const pattern = parsePattern(value);
          if (!pattern) {
            throw new Error('Desen en az 4 farklı noktadan oluşmalı');
          }
          next = await hashPassword(patternSecret(pattern));
        }
        await requireAppPassword(appPassword);
        save({ ...store, pattern: next });
        lockCore.broadcast();
        return config();
      }
    );

    ipcMain.handle(
      `${CHANNEL}:set-secret`,
      async (_event, kind: unknown, current: unknown, next: unknown) => {
        requireNormal();
        if (kind !== 'decoy' && kind !== 'duress' && kind !== 'chat') {
          throw new Error('Geçersiz istek');
        }
        const secretKind: SecretKind = kind;
        const password = next == null ? null : validatePassword(next);

        if (secretKind === 'chat') {
          if (store.chatPassword) {
            const ok = await guarded(async () =>
              isSecretInput(current) && store.chatPassword != null
                ? verifyPassword(current, store.chatPassword)
                : false
            );
            if (!ok.ok) {
              throw new Error(ok.error ?? 'Parola yanlış');
            }
          } else if (lockCore.isEnabled()) {
            await requireAppPassword(current);
          }
          if (
            password == null &&
            !lockCore.isEnabled() &&
            store.hidden.length + store.locked.length > 0
          ) {
            throw new Error('Önce kilitli ve gizli sohbetleri kaldır');
          }
          save({
            ...store,
            chatPassword:
              password == null ? null : await hashPassword(password),
          });
          return config();
        }

        await requireAppPassword(current);
        if (password != null) {
          if (await lockCore.verifyAppPassword(password)) {
            throw new Error('Uygulama parolasıyla aynı olamaz');
          }
          const other = secretKind === 'decoy' ? store.duress : store.decoy;
          if (await anyMatch(password, [other])) {
            throw new Error('Sahte ve zorlama parolası farklı olmalı');
          }
        }
        save({
          ...store,
          [secretKind]: password == null ? null : await hashPassword(password),
        });
        return config();
      }
    );

    ipcMain.handle(`${CHANNEL}:set-duress-log`, (_event, on: unknown) => {
      requireNormal();
      if (typeof on !== 'boolean') {
        throw new Error('Geçersiz istek');
      }
      if (on && !canEncrypt()) {
        throw new Error('Bu cihazda şifreleme yok; günlük tutulamaz');
      }
      save({ ...store, duressLog: on });
      return config();
    });

    ipcMain.handle(`${CHANNEL}:log-clear`, () => {
      requireNormal();
      save({ ...store, log: [] });
      return config();
    });

    // 174: sohbet kilidi.
    ipcMain.handle(
      `${CHANNEL}:chat-lock`,
      (_event, id: unknown, on: unknown) => {
        requireNormal();
        if (!isConversationId(id) || typeof on !== 'boolean') {
          throw new Error('Geçersiz istek');
        }
        if (on && !hasSecondary()) {
          throw new Error('Önce sohbet parolası veya uygulama kilidi belirle');
        }
        if (!on && store.locked.includes(id) && !unlockedChats.has(id)) {
          throw new Error('Önce sohbetin kilidini aç');
        }
        save({ ...store, locked: toggleId(store.locked, id, on) });
        broadcastSecure();
        return config();
      }
    );

    ipcMain.handle(
      `${CHANNEL}:chat-unlock`,
      async (_event, id: unknown, password: unknown): Promise<UnlockResult> => {
        if (lockCore.isLocked() || !isConversationId(id)) {
          return { ok: false, error: 'Geçersiz istek', retryAfterMs: 0 };
        }
        const result = await guarded(() => verifySecondary(password));
        if (result.ok && store.locked.includes(id)) {
          unlockedChats.add(id);
          broadcastSecure();
        }
        return result;
      }
    );

    ipcMain.on(`${CHANNEL}:chat-relock`, (_event, id: unknown) => {
      if (isConversationId(id) && unlockedChats.delete(id)) {
        broadcastSecure();
      }
    });

    // 175: gizli sohbet klasörü.
    ipcMain.handle(`${CHANNEL}:hide`, (_event, id: unknown, on: unknown) => {
      requireNormal();
      if (!isConversationId(id) || typeof on !== 'boolean') {
        throw new Error('Geçersiz istek');
      }
      if (on && !hasSecondary()) {
        throw new Error('Önce sohbet parolası veya uygulama kilidi belirle');
      }
      if (!on && !revealed) {
        throw new Error('Önce gizli sohbetleri göster');
      }
      save({ ...store, hidden: toggleId(store.hidden, id, on) });
      broadcastSecure();
      return config();
    });

    ipcMain.handle(
      `${CHANNEL}:reveal`,
      async (_event, password: unknown): Promise<UnlockResult> => {
        if (password == null) {
          revealed = false;
          broadcastSecure();
          return { ok: true, retryAfterMs: 0 };
        }
        if (lockCore.isLocked()) {
          return { ok: false, error: 'Uygulama kilitli', retryAfterMs: 0 };
        }
        const result = await guarded(() => verifySecondary(password));
        if (result.ok) {
          revealed = true;
          broadcastSecure();
        }
        return result;
      }
    );

    // 3: odaktan çıkınca kilit.
    let blurTimer: NodeJS.Timeout | undefined;
    app.on('browser-window-blur', () => {
      clearTimeout(blurTimer);
      if (
        !flag(LOCK_KEY.blurLock) ||
        !lockCore.isEnabled() ||
        lockCore.isLocked()
      ) {
        return;
      }
      const seconds = setting(LOCK_KEY.blurDelay, BLUR_DELAY_CHOICES, 0);
      blurTimer = setTimeout(() => {
        if (BrowserWindow.getFocusedWindow() == null) {
          log.info('odak kaybı nedeniyle kilitleniyor');
          lockCore.lock();
        }
      }, seconds * 1000);
    });
    app.on('browser-window-focus', () => clearTimeout(blurTimer));

    // 4 ve 5: sistem kilidi, uyku/hazırda bekletme (otomatik kilitten bağımsız).
    powerMonitor.on('lock-screen', () => {
      if (flag(LOCK_KEY.onOsLock)) {
        lockCore.lock();
      }
    });
    const onSleep = () => {
      if (flag(LOCK_KEY.onSleep)) {
        lockCore.lock();
      }
    };
    powerMonitor.on('suspend', onSleep);
    powerMonitor.on('resume', onSleep);

    // 8 ve 173: ayar değişince uygula.
    applyPanicShortcut();
    onModSettingChange(key => {
      if (key === LOCK_KEY.panicShortcut) {
        applyPanicShortcut();
      } else if (key === LOCK_KEY.hideThumbnail) {
        applyThumbnail(lockCore.isLocked());
      }
    });
    app.on('will-quit', () => {
      if (panicRegistered) {
        globalShortcut.unregister(panicRegistered);
      }
    });
  },
};
