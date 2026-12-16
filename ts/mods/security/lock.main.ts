// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Uygulama kilidi (69) ve hareketsizlikte otomatik kilit (70).
// Kilit durumu ve parola özeti sadece main process'te tutulur; renderer kilit
// ekranını çizer ama kilidi kendisi açamaz. Özet ayrı bir dosyada durur
// (mods.json'a renderer genel ayar kanalıyla yazabildiği için orada değil).
import { readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import { promptOSAuth } from '../../util/os/promptOSAuthMain.main.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, onModSettingChange } from '../settings.main.ts';
import {
  hashPassword,
  lockoutDelayMs,
  parsePasswordHash,
  validatePassword,
  verifyPassword,
} from './password.node.ts';
import type { PasswordHash } from './password.node.ts';
import { AUTOLOCK_CHOICES, AUTOLOCK_KEY } from './types.std.ts';
import type { LockState, UnlockResult } from './types.std.ts';
import { REUSE_ERROR } from './lock/model.std.ts';
import type { LockExtraInfo } from './lock/model.std.ts';

const log = createLogger('mods:security:lock');

// 2. tur: lock/extras.main.ts setLockHooks ile bağlanır (desen, sahte parola, kalıcı
// sayaç). Buradan lock/'a sadece model.std.ts (tip, sabit) bağımlılığı var.
export type UnlockKind = 'password' | 'pattern' | 'os' | 'decoy' | 'duress';
export type LockHooks = Readonly<{
  /** Sahte/zorlama parolası mı? Her denemede gerçek parolayla paralel çalışır. */
  verifyDecoy(password: string): Promise<'decoy' | 'duress' | undefined>;
  onUnlock(kind: UnlockKind): void;
  onFailure(): void;
  onLockChange(locked: boolean): void;
  /** Yeni uygulama parolası eski bir parola veya sahte parolayla aynı mı? */
  checkNewPassword(
    password: string,
    current: PasswordHash | undefined
  ): Promise<'reused' | 'conflict' | undefined>;
  onPasswordChanged(previous: PasswordHash | undefined): void;
  onLockRemoved(): void;
  info(): LockExtraInfo;
}>;
let hooks: LockHooks | undefined;
export function setLockHooks(next: LockHooks): void {
  hooks = next;
}

const CHECK_INTERVAL_MS = 10_000;

type LockFile = Readonly<{
  version: 1;
  password: PasswordHash;
  osAuth: boolean;
}>;

const lockPath = () => join(app.getPath('userData'), 'mods-security-lock.json');

// Linux'ta Signal'in polkit eylemleri sadece kendi amaçları için kayıtlı.
const osAuthSupported =
  process.platform === 'win32' || process.platform === 'darwin';

function readLockFile(): LockFile | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(lockPath(), 'utf8'));
    if (parsed == null || typeof parsed !== 'object') {
      throw new Error('kilit dosyası nesne değil');
    }
    const { password, osAuth } = parsed as Record<string, unknown>;
    const hash = parsePasswordHash(password);
    if (!hash) {
      throw new Error('kilit dosyasında geçersiz özet');
    }
    return { version: 1, password: hash, osAuth: osAuth === true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      // Bozuk dosya: kilidi sessizce kapatmak yerine kilitli başla; kullanıcı
      // dosyayı silerek kurtarabilir (rapordaki "parolamı unuttum" yolu).
      log.error('kilit dosyası okunamadı, uygulama kilitli açılıyor', error);
      return { version: 1, password: CORRUPT_HASH, osAuth: false };
    }
    return undefined;
  }
}

// Pratikte hiçbir parolanın üretemeyeceği sıfır özet (bozuk dosya durumu).
const CORRUPT_HASH: PasswordHash = {
  salt: Buffer.alloc(16).toString('base64'),
  hash: Buffer.alloc(32).toString('base64'),
  N: 2,
  r: 1,
  p: 1,
};

let lockFile: LockFile | undefined;
let locked = false;
let failures = 0;
let blockedUntil = 0;
let verifying = false;
let lastActivity = Date.now();

function getState(): LockState {
  return {
    enabled: lockFile != null,
    locked,
    osAuth: lockFile?.osAuth === true && osAuthSupported,
    osAuthSupported,
    retryAfterMs: Math.max(0, blockedUntil - Date.now()),
    extra: hooks?.info(),
  };
}

function broadcast(): void {
  const state = getState();
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('mods:security:lock-changed', state);
  }
}

function setLocked(next: boolean): void {
  if (next && !lockFile) {
    return;
  }
  if (locked === next) {
    return;
  }
  locked = next;
  lastActivity = Date.now();
  if (locked) {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.closeDevTools();
    }
  }
  log.info(locked ? 'kilitlendi' : 'kilit açıldı');
  hooks?.onLockChange(locked);
  broadcast();
}

function unlockAs(kind: UnlockKind): void {
  hooks?.onUnlock(kind);
  setLocked(false);
}

async function saveLockFile(next: LockFile | undefined): Promise<void> {
  if (next) {
    await writeFile(lockPath(), `${JSON.stringify(next)}\n`, { mode: 0o600 });
  } else {
    await rm(lockPath(), { force: true });
  }
  lockFile = next;
  broadcast();
}

type AttemptResult = UnlockResult & { kind?: UnlockKind };

/** Deneme sınırı ve eşzamanlı deneme engeli; parola ve desen paylaşır. */
async function attempt(
  verify: (file: LockFile) => Promise<UnlockKind | undefined>
): Promise<AttemptResult> {
  if (!lockFile) {
    return { ok: false, error: 'Kilit etkin değil', retryAfterMs: 0 };
  }
  const now = Date.now();
  if (blockedUntil > now) {
    return {
      ok: false,
      error: 'Çok fazla hatalı deneme',
      retryAfterMs: blockedUntil - now,
    };
  }
  if (verifying) {
    return { ok: false, error: 'Doğrulama sürüyor', retryAfterMs: 0 };
  }
  verifying = true;
  try {
    const kind = await verify(lockFile);
    if (kind) {
      failures = 0;
      blockedUntil = 0;
      return { ok: true, retryAfterMs: 0, kind };
    }
    failures += 1;
    blockedUntil = Date.now() + lockoutDelayMs(failures);
    log.warn(`hatalı parola denemesi (${failures})`);
    hooks?.onFailure();
    return {
      ok: false,
      error: 'Parola yanlış',
      retryAfterMs: Math.max(0, blockedUntil - Date.now()),
    };
  } finally {
    verifying = false;
  }
}

/** Parolayı doğrular. allowDecoy sadece kilit ekranında: ayar değişikliği gerçek parola ister. */
function checkPassword(
  value: unknown,
  allowDecoy = false
): Promise<AttemptResult> {
  return attempt(async file => {
    if (typeof value !== 'string' || value.length > 1024) {
      return undefined;
    }
    const [real, decoy] = await Promise.all([
      verifyPassword(value, file.password),
      allowDecoy && hooks ? hooks.verifyDecoy(value) : undefined,
    ]);
    return real ? 'password' : decoy;
  });
}

/** Renderer'a sadece sonuç gider; açılışın türü (sahte mi) asla gitmez. */
function toPublic({ ok, error, retryAfterMs }: AttemptResult): UnlockResult {
  return error == null ? { ok, retryAfterMs } : { ok, error, retryAfterMs };
}

/** lock/extras.main.ts'in kullandığı çekirdek işlemler. */
export const lockCore = {
  isEnabled: (): boolean => lockFile != null,
  isLocked: (): boolean => locked,
  lock: (): void => setLocked(true),
  broadcast,
  /** Ortak deneme sınırıyla kilidi açmayı dener (desen). */
  async tryUnlock(
    verify: (file: LockFile) => Promise<UnlockKind | undefined>
  ): Promise<UnlockResult> {
    const result = await attempt(verify);
    if (result.ok && result.kind) {
      unlockAs(result.kind);
    } else {
      broadcast();
    }
    return toPublic(result);
  },
  /** Sınırsız doğrulama; çağıran kendi deneme sınırını uygular. */
  async verifyAppPassword(value: unknown): Promise<boolean> {
    return (
      lockFile != null &&
      typeof value === 'string' &&
      value.length <= 1024 &&
      verifyPassword(value, lockFile.password)
    );
  },
  /** Kalıcı sayaçtan: yeniden başlatma deneme sınırını sıfırlamasın. */
  restoreFailures(count: number): void {
    failures = count;
    blockedUntil = count > 0 ? Date.now() + lockoutDelayMs(count) : 0;
  },
};

function requireUnlocked(): void {
  if (locked) {
    throw new Error('Uygulama kilitli');
  }
}

function autoLockMinutes(): number {
  const value = getModSetting<unknown>(AUTOLOCK_KEY, 0);
  return typeof value === 'number' && AUTOLOCK_CHOICES.includes(value)
    ? value
    : 0;
}

export const lockMod: Mod = {
  id: 'security-lock',
  start() {
    lockFile = readLockFile();
    locked = lockFile != null;

    ipcMain.handle('mods:security:lock-state', () => getState());

    ipcMain.on('mods:security:activity', () => {
      if (!locked) {
        lastActivity = Date.now();
      }
    });

    ipcMain.handle('mods:security:lock-now', () => {
      setLocked(true);
      return getState();
    });

    ipcMain.handle(
      'mods:security:unlock',
      async (_event, password: unknown): Promise<UnlockResult> => {
        const result = await checkPassword(password, true);
        if (result.ok && result.kind) {
          unlockAs(result.kind);
        } else {
          broadcast();
        }
        return toPublic(result);
      }
    );

    ipcMain.handle(
      'mods:security:unlock-os',
      async (): Promise<UnlockResult> => {
        if (!lockFile?.osAuth || !osAuthSupported) {
          return {
            ok: false,
            error: 'Sistem doğrulaması kapalı',
            retryAfterMs: 0,
          };
        }
        const result = await promptOSAuth({
          reason: 'view-aep',
          localeString: 'Signal kilidini aç',
        });
        if (result === 'success') {
          failures = 0;
          blockedUntil = 0;
          unlockAs('os');
          return { ok: true, retryAfterMs: 0 };
        }
        const messages: Record<typeof result, string> = {
          canceled: 'Sistem doğrulaması iptal edildi',
          unauthorized: 'Sistem doğrulaması başarısız',
          unsupported: 'Bu cihazda sistem doğrulaması kullanılamıyor',
          error: 'Sistem doğrulaması hata verdi',
        };
        return { ok: false, error: messages[result], retryAfterMs: 0 };
      }
    );

    ipcMain.handle(
      'mods:security:lock-set-password',
      async (_event, current: unknown, next: unknown, allowReuse: unknown) => {
        requireUnlocked();
        const password = validatePassword(next);
        if (lockFile) {
          const check = await checkPassword(current);
          if (!check.ok) {
            throw new Error(check.error ?? 'Mevcut parola yanlış');
          }
        }
        // 10: sadece özet karşılaştırması (bkz. lock/extras.main.ts).
        const issue = await hooks?.checkNewPassword(
          password,
          lockFile?.password
        );
        if (issue === 'conflict') {
          throw new Error(
            'Uygulama parolası sahte/zorlama parolasıyla aynı olamaz'
          );
        }
        if (issue === 'reused' && allowReuse !== true) {
          throw new Error(REUSE_ERROR);
        }
        const previous = lockFile?.password;
        await saveLockFile({
          version: 1,
          password: await hashPassword(password),
          osAuth: lockFile?.osAuth ?? false,
        });
        hooks?.onPasswordChanged(previous);
        return getState();
      }
    );

    ipcMain.handle('mods:security:lock-disable', async (_event, current) => {
      requireUnlocked();
      const check = await checkPassword(current);
      if (!check.ok) {
        throw new Error(check.error ?? 'Mevcut parola yanlış');
      }
      await saveLockFile(undefined);
      hooks?.onLockRemoved();
      return getState();
    });

    ipcMain.handle('mods:security:lock-set-os-auth', async (_event, value) => {
      requireUnlocked();
      if (typeof value !== 'boolean' || !lockFile) {
        throw new Error('Geçersiz istek');
      }
      await saveLockFile({ ...lockFile, osAuth: value && osAuthSupported });
      return getState();
    });

    // Kilitliyken geliştirici araçlarıyla kilit ekranı kaldırılamasın.
    const guard = (win: BrowserWindow) => {
      win.webContents.on('devtools-opened', () => {
        if (locked) {
          win.webContents.closeDevTools();
        }
      });
    };
    BrowserWindow.getAllWindows().forEach(guard);
    app.on('browser-window-created', (_event, win) => guard(win));

    // 70: Signal'de son kullanıcı etkinliğinden bu yana geçen süre.
    setInterval(() => {
      const minutes = autoLockMinutes();
      if (
        !locked &&
        lockFile &&
        minutes > 0 &&
        Date.now() - lastActivity >= minutes * 60_000
      ) {
        log.info('hareketsizlik nedeniyle kilitleniyor');
        setLocked(true);
      }
    }, CHECK_INTERVAL_MS);
    onModSettingChange(key => {
      if (key === AUTOLOCK_KEY) {
        lastActivity = Date.now();
      }
    });
    // Otomatik kilit açıksa sistem kilitlenince veya uykuya geçince de kilitle.
    const lockOnSystemEvent = () => {
      if (autoLockMinutes() > 0) {
        setLocked(true);
      }
    };
    powerMonitor.on('lock-screen', lockOnSystemEvent);
    powerMonitor.on('suspend', lockOnSystemEvent);
  },
};
