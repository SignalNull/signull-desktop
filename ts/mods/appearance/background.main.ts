// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Sohbet arka planı (main): kullanıcı resmi seçer, içerik doğrulanır ve
// userData/mods-appearance/ altına kopyalanır. Renderer dosya yolunu hiç görmez;
// sadece doğrulanmış baytları IPC ile alıp kendi blob: URL'ini üretir (CSP: img-src blob:).
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, setModSetting } from '../settings.main.ts';
import { MAX_BACKGROUND_BYTES, sniffImage } from './image.std.ts';
import { BACKGROUND_FILE, KEY } from './prefs.std.ts';

const log = createLogger('mods:appearance');
const dir = () => join(app.getPath('userData'), 'mods-appearance');

type PickResult = Readonly<{ ok: true } | { ok: false; error: string }>;

async function removeOldBackgrounds(keep?: string): Promise<void> {
  const files = await readdir(dir()).catch(() => []);
  await Promise.all(
    files
      .filter(f => BACKGROUND_FILE.test(f) && f !== keep)
      .map(f => rm(join(dir(), f), { force: true }))
  );
}

async function pickBackground(win: BrowserWindow | null): Promise<PickResult> {
  const options = {
    title: 'Sohbet arka planı seç',
    properties: ['openFile' as const],
    filters: [
      { name: 'Resim', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
    ],
  };
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const [source] = filePaths;
  if (canceled || !source) {
    return { ok: false, error: '' };
  }
  const info = await stat(source);
  if (!info.isFile() || info.size > MAX_BACKGROUND_BYTES) {
    return { ok: false, error: 'Dosya en fazla 8 MB olabilir.' };
  }
  const bytes = await readFile(source);
  const kind = sniffImage(bytes);
  if (!kind) {
    return { ok: false, error: 'Sadece PNG, JPEG, WebP veya GIF.' };
  }
  const name = `background-${Date.now()}.${kind.ext}`;
  await mkdir(dir(), { recursive: true });
  await writeFile(join(dir(), name), bytes);
  await setModSetting(KEY.backgroundFile, name);
  await setModSetting(KEY.background, true);
  await removeOldBackgrounds(name);
  return { ok: true };
}

/** Ayarda kayıtlı arka planı doğrulayıp döndürür; yoksa null. */
async function readBackground(): Promise<{
  mime: string;
  bytes: Uint8Array<ArrayBuffer>;
} | null> {
  const name = getModSetting<unknown>(KEY.backgroundFile, null);
  if (typeof name !== 'string' || !BACKGROUND_FILE.test(name)) {
    return null;
  }
  try {
    const bytes = await readFile(join(dir(), name));
    const kind = sniffImage(bytes);
    if (!kind || bytes.length > MAX_BACKGROUND_BYTES) {
      return null;
    }
    return { mime: kind.mime, bytes };
  } catch {
    return null;
  }
}

export const backgroundMod: Mod = {
  id: 'appearance-background',
  start() {
    ipcMain.handle('mods:appearance:pick-background', async event => {
      try {
        return await pickBackground(
          BrowserWindow.fromWebContents(event.sender)
        );
      } catch (error) {
        log.error('arka plan seçilemedi', error);
        return { ok: false, error: 'Resim kopyalanamadı.' };
      }
    });
    ipcMain.handle('mods:appearance:read-background', () => readBackground());
    ipcMain.handle('mods:appearance:clear-background', async () => {
      await setModSetting(KEY.backgroundFile, null);
      await setModSetting(KEY.background, false);
      await removeOldBackgrounds();
    });
  },
};
