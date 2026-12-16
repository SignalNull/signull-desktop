// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 14. Özel uygulama (pencere) ve tepsi ikonu. Kullanıcı .png/.ico seçer; içerik
// imzası, dosya boyutu ve piksel boyutu doğrulanır, userData/mods-appearance/
// altına kopyalanır. Pencere ikonu Electron API'siyle, tepsi ikonu
// SystemTrayService'teki MOD HOOK ile (trayIcon.main.ts) değişir.
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeImage } from 'electron';
import type { NativeImage } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import { getAppRootDir } from '../../util/appRootDir.main.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  onModSettingChange,
  setModSetting,
} from '../settings.main.ts';
import { MAX_ICON_BYTES, isValidIconSize, sniffIcon } from './image.std.ts';
import { ICON_FILE, KEY } from './prefs.std.ts';
import { setModTrayIcon } from './trayIcon.std.ts';

const log = createLogger('mods:appearance');
const dir = () => join(app.getPath('userData'), 'mods-appearance');

type IconKind = 'app' | 'tray';
const KEYS = {
  app: { on: KEY.appIcon, file: KEY.appIconFile },
  tray: { on: KEY.trayIcon, file: KEY.trayIconFile },
} as const;

type PickResult = Readonly<{ ok: true } | { ok: false; error: string }>;

function isIconKind(value: unknown): value is IconKind {
  return value === 'app' || value === 'tray';
}

/** Kayıtlı ve açık ikonu yükler; yoksa veya bozuksa null. */
function loadIcon(kind: IconKind): NativeImage | null {
  if (getModSetting<unknown>(KEYS[kind].on, false) !== true) {
    return null;
  }
  const name = getModSetting<unknown>(KEYS[kind].file, null);
  if (typeof name !== 'string' || !ICON_FILE.test(name)) {
    return null;
  }
  const image = nativeImage.createFromPath(join(dir(), name));
  return image.isEmpty() || !isValidIconSize(image.getSize()) ? null : image;
}

// Signal'in kendi pencere ikonu (app/main.main.ts ile aynı yollar).
function defaultWindowIcon(): string {
  const root = getAppRootDir();
  if (process.platform === 'win32') {
    return join(root, 'build', 'icons', 'win', 'icon.ico');
  }
  if (process.platform === 'linux') {
    return join(root, 'images', 'signal-logo-desktop-linux.png');
  }
  return join(root, 'build', 'icons', 'png', '512x512.png');
}

function applyWindowIcon(win: BrowserWindow, icon: NativeImage | null): void {
  if (win.isDestroyed()) {
    return;
  }
  if (process.platform === 'darwin') {
    // macOS'ta pencere ikonu yok; Dock ikonu değişir.
    if (icon) {
      app.dock?.setIcon(icon);
    }
    return;
  }
  win.setIcon(icon ?? defaultWindowIcon());
}

function applyIcons(): void {
  const appIcon = loadIcon('app');
  for (const win of BrowserWindow.getAllWindows()) {
    applyWindowIcon(win, appIcon);
  }
  setModTrayIcon(loadIcon('tray'));
}

async function removeOldIcons(kind: IconKind, keep?: string): Promise<void> {
  const files = await readdir(dir()).catch(() => []);
  await Promise.all(
    files
      .filter(f => ICON_FILE.test(f) && f.startsWith(`${kind}-`) && f !== keep)
      .map(f => rm(join(dir(), f), { force: true }))
  );
}

async function pickIcon(
  kind: IconKind,
  win: BrowserWindow | null
): Promise<PickResult> {
  const options = {
    title: kind === 'app' ? 'Uygulama ikonu seç' : 'Tepsi ikonu seç',
    properties: ['openFile' as const],
    filters: [{ name: 'İkon', extensions: ['png', 'ico'] }],
  };
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const [source] = filePaths;
  if (canceled || !source) {
    return { ok: false, error: '' };
  }
  const info = await stat(source);
  if (!info.isFile() || info.size > MAX_ICON_BYTES) {
    return { ok: false, error: 'Dosya en fazla 1 MB olabilir.' };
  }
  const bytes = await readFile(source);
  const ext = sniffIcon(bytes);
  if (!ext) {
    return { ok: false, error: 'Sadece PNG veya ICO.' };
  }
  const name = `${kind}-icon-${Date.now()}.${ext}`;
  const target = join(dir(), name);
  await mkdir(dir(), { recursive: true });
  await writeFile(target, bytes);
  // ICO'yu Electron sadece dosyadan okur; çözülemeyen/yanlış boyutlu dosya silinir.
  const image = nativeImage.createFromPath(target);
  if (image.isEmpty() || !isValidIconSize(image.getSize())) {
    await rm(target, { force: true });
    return { ok: false, error: 'İkon 16-1024 piksel arası olmalı.' };
  }
  await setModSetting(KEYS[kind].file, name);
  await setModSetting(KEYS[kind].on, true);
  await removeOldIcons(kind, name);
  return { ok: true };
}

export const iconsMod: Mod = {
  id: 'appearance-icons',
  start() {
    ipcMain.handle('mods:appearance:pick-icon', async (event, kind) => {
      if (!isIconKind(kind)) {
        return { ok: false, error: 'Geçersiz istek.' };
      }
      try {
        return await pickIcon(
          kind,
          BrowserWindow.fromWebContents(event.sender)
        );
      } catch (error) {
        log.error('ikon seçilemedi', error);
        return { ok: false, error: 'İkon kopyalanamadı.' };
      }
    });
    ipcMain.handle('mods:appearance:clear-icon', async (_event, kind) => {
      if (!isIconKind(kind)) {
        return;
      }
      await setModSetting(KEYS[kind].file, null);
      await setModSetting(KEYS[kind].on, false);
      await removeOldIcons(kind);
    });

    onModSettingChange(key => {
      if (key === KEY.appIcon || key === KEY.appIconFile) {
        applyIcons();
      } else if (key === KEY.trayIcon || key === KEY.trayIconFile) {
        setModTrayIcon(loadIcon('tray'));
      }
    });
    app.on('browser-window-created', (_event, win) => {
      const icon = loadIcon('app');
      if (icon) {
        applyWindowIcon(win, icon);
      }
    });
    applyIcons();
  },
};
