// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Gizlilik kalkanı" main process modları: pencere başlığı (29), rozet (30),
// ekran yakalama durumu (18), çıkışta önbellek temizliği (41), yerel veri
// raporu (50/51/192), ağ kapısı (82/83), VPN algılama (84), TLS (85).
import { X509Certificate } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import {
  BrowserWindow,
  app,
  ipcMain,
  nativeImage,
  safeStorage,
  session,
} from 'electron';
import type { NativeImage } from 'electron';

import { createLogger } from '../../../logging/log.std.ts';
import type { Mod } from '../../runner.std.ts';
import { getModSetting, onModSettingChange } from '../../settings.main.ts';
import { parseProxyUrl } from '../proxyUrl.std.ts';
import {
  BLACKHOLE_PROXY,
  SHIELD_KEY,
  decideNetworkGate,
  detectVpnInterfaces,
  proxyHost,
  shieldTitle,
} from './shield.std.ts';
import type {
  CertificateInfo,
  DataReport,
  NetworkReport,
} from './shield.std.ts';

const log = createLogger('mods:security:shield');

const CLEAR_CACHE_TIMEOUT_MS = 3000;
const MAX_PEM_LENGTH = 20_000;

const flag = (key: string): boolean =>
  getModSetting<unknown>(key, false) === true;

// 30: Windows görev çubuğu düğmesine kırmızı nokta (16x16 BGRA, kodla çizilir).
function createDotIcon(): NativeImage {
  const size = 16;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 36) {
        pixels.set([0x3b, 0x30, 0xe5, 0xff], (y * size + x) * 4);
      }
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

const windowMod: Mod = {
  id: 'security-shield-window',
  start() {
    const titleOptions = () => ({
      plain: flag(SHIELD_KEY.plainTitle),
      dot: flag(SHIELD_KEY.badgeDot),
    });
    // 29/30: başlığı Signal'in belge başlığından türet (document.title değişmez).
    const applyTitle = (win: BrowserWindow) => {
      if (!win.isDestroyed()) {
        win.setTitle(shieldTitle(win.webContents.getTitle(), titleOptions()));
      }
    };
    const attach = (win: BrowserWindow) => {
      win.on('page-title-updated', (event, title) => {
        const next = shieldTitle(title, titleOptions());
        if (next !== title) {
          event.preventDefault();
          win.setTitle(next);
        }
      });
    };
    BrowserWindow.getAllWindows().forEach(attach);
    app.on('browser-window-created', (_event, win) => attach(win));

    // 30: Signal 'set-badge-count' ile sayıyı gönderir (ConversationController).
    // Signal'in dinleyicisi app.setBadgeCount çağırır (sadece macOS/Linux);
    // Windows'ta görev çubuğunda Signal rozeti yok, nokta overlay olarak eklenir.
    let lastCount = 0;
    let dot: NativeImage | undefined;
    let shown = false;
    const applyBadge = () => {
      const show = flag(SHIELD_KEY.badgeDot) && lastCount > 0;
      if (!show && !shown) {
        return; // Signal'in rozetine dokunma
      }
      shown = show;
      if (process.platform === 'win32') {
        dot ??= createDotIcon();
        for (const win of BrowserWindow.getAllWindows()) {
          win.setOverlayIcon(
            show ? dot : null,
            show ? 'Okunmamış mesaj var' : ''
          );
        }
      } else if (process.platform === 'darwin') {
        if (show) {
          app.dock?.setBadge('•');
        } else {
          app.setBadgeCount(lastCount);
        }
      }
    };
    ipcMain.on('set-badge-count', (_event, count: unknown) => {
      lastCount = typeof count === 'number' && count > 0 ? count : 0;
      // Signal'in kendi dinleyicisinden sonra çalış.
      setImmediate(applyBadge);
    });

    onModSettingChange(key => {
      if (key === SHIELD_KEY.plainTitle || key === SHIELD_KEY.badgeDot) {
        BrowserWindow.getAllWindows().forEach(applyTitle);
        applyBadge();
      }
    });
  },
};

// 18: Windows ve macOS başka bir uygulamanın pencereyi yakaladığını bildiren
// bir API sunmuyor (Electron'da da yok). Bilinebilen tek şey pencerenin
// yakalamadan hariç tutulup tutulmadığı (SetWindowDisplayAffinity).
const captureMod: Mod = {
  id: 'security-shield-capture',
  start() {
    const supported =
      process.platform === 'win32' || process.platform === 'darwin';
    ipcMain.handle('mods:security:shield-capture', event => {
      const win = BrowserWindow.fromWebContents(event.sender);
      return {
        supported,
        contentProtected: win?.isContentProtected() === true,
      };
    });
    ipcMain.handle('mods:security:shield-protect', event => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!supported || !win) {
        return false;
      }
      win.setContentProtection(true);
      return win.isContentProtected();
    });
  },
};

// 41: çıkışta Chromium HTTP önbelleği ve kod önbelleği. Signal'in veritabanı,
// ekleri, ayarları ve çerezleri/yerel depolaması silinmez.
async function clearCaches(): Promise<void> {
  const { defaultSession } = session;
  try {
    await Promise.race([
      Promise.all([
        defaultSession.clearCache(),
        defaultSession.clearCodeCaches({}),
      ]),
      new Promise(resolve => setTimeout(resolve, CLEAR_CACHE_TIMEOUT_MS)),
    ]);
    log.info('çıkışta önbellek temizlendi');
  } catch (error) {
    log.error('önbellek temizlenemedi', error);
  } finally {
    app.quit();
  }
}

const cacheMod: Mod = {
  id: 'security-shield-clear-cache',
  start() {
    let done = false;
    app.on('will-quit', event => {
      if (done || !flag(SHIELD_KEY.clearCacheOnExit)) {
        return;
      }
      event.preventDefault();
      done = true;
      void clearCaches();
    });
  },
};

async function sizeOf(path: string): Promise<number | null> {
  try {
    return (await stat(path)).size;
  } catch {
    return null;
  }
}

// 50/51/192: anahtarın kendisi okunmaz ve döndürülmez, sadece hangi alanda
// durduğu (config.json: "encryptedKey" safeStorage ile şifreli, "key" düz).
async function buildDataReport(): Promise<DataReport> {
  const userData = app.getPath('userData');
  let keyStorage: DataReport['keyStorage'];
  try {
    const parsed: unknown = JSON.parse(
      await readFile(join(userData, 'config.json'), 'utf8')
    );
    const record =
      parsed != null && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : {};
    const encrypted = typeof record.encryptedKey === 'string';
    const plain = typeof record.key === 'string';
    if (encrypted && plain) {
      keyStorage = 'both';
    } else if (encrypted) {
      keyStorage = 'safeStorage';
    } else if (plain) {
      keyStorage = 'plaintext';
    } else {
      keyStorage = 'missing';
    }
  } catch {
    keyStorage = 'unreadable';
  }
  return {
    dbBytes: await sizeOf(join(userData, 'sql', 'db.sqlite')),
    walBytes: await sizeOf(join(userData, 'sql', 'db.sqlite-wal')),
    keyStorage,
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    backend:
      process.platform === 'linux'
        ? safeStorage.getSelectedStorageBackend()
        : null,
    platform: process.platform,
  };
}

const dataMod: Mod = {
  id: 'security-shield-data-report',
  start() {
    ipcMain.handle('mods:security:shield-data-report', () => buildDataReport());
  },
};

function currentVpnInterfaces(): ReadonlyArray<string> {
  return detectVpnInterfaces(networkInterfaces());
}

// 82/83: karar açılışta verilir; Signal proxy adresini pencere açılırken
// (get-config) okur. Bu yüzden mod sırası: security-proxy ve çekirdek profil
// proxy'sinden sonra.
const networkMod: Mod = {
  id: 'security-shield-network',
  start() {
    const configured = process.env.HTTPS_PROXY || process.env.https_proxy;
    const parsed = configured ? parseProxyUrl(configured) : undefined;
    const gate = decideNetworkGate({
      killSwitch: flag(SHIELD_KEY.killSwitch),
      vpnOnly: flag(SHIELD_KEY.vpnOnly),
      // Geçersiz proxy libsignal'de clearProxy'ye düşer (doğrudan bağlantı);
      // kill switch için yok sayılır.
      proxyUrl: parsed?.ok ? parsed.url : undefined,
      vpnInterfaces: currentVpnInterfaces(),
    });
    if (gate.blocked) {
      process.env.HTTPS_PROXY = BLACKHOLE_PROXY;
      delete process.env.https_proxy;
      log.warn(`ağ kapısı kapalı, Signal bağlanmayacak: ${gate.reason}`);
    }

    ipcMain.handle(
      'mods:security:shield-network',
      (): NetworkReport => ({
        gate,
        proxy: proxyHost(process.env.HTTPS_PROXY || process.env.https_proxy),
        vpnInterfaces: currentVpnInterfaces(),
      })
    );

    // 85: Signal'in bu oturumda kullandığı CA (config.certificateAuthority)
    // renderer'dan gelir; sadece açık sertifika bilgisi döner.
    ipcMain.handle(
      'mods:security:shield-certificate',
      (_event, pem: unknown): CertificateInfo | null => {
        if (typeof pem !== 'string' || pem.length > MAX_PEM_LENGTH) {
          return null;
        }
        try {
          const cert = new X509Certificate(pem);
          return {
            subject: cert.subject.replace(/\n/g, ', '),
            validTo: cert.validTo,
            fingerprint256: cert.fingerprint256,
          };
        } catch {
          return null;
        }
      }
    );

    ipcMain.handle('mods:security:shield-relaunch', () => {
      app.relaunch();
      app.quit();
    });
  },
};

export const shieldMainMods: ReadonlyArray<Mod> = [
  windowMod,
  captureMod,
  cacheMod,
  dataMod,
  networkMod,
];
