// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Bildirim sesi seçici (main): yerleşik sesler + kullanıcı dosyası.
// Kullanıcı dosyası türü ve boyutu doğrulanıp userData/mods altına kopyalanır;
// renderer dosya yolu görmez, sadece seçili sesin baytlarını ister.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';

import type { Mod } from '../runner.std.ts';
import { getModSetting, setModSetting } from '../settings.main.ts';
import type { PickSoundResult } from './logic.std.ts';
import {
  CUSTOM_SOUND,
  DEFAULT_SOUND,
  MAX_CUSTOM_SOUND_BYTES,
  SETTING_SOUND,
  getBuiltinSoundFile,
  silenceToastAudio,
  sniffAudioType,
} from './logic.std.ts';

const customSoundPath = () =>
  join(app.getPath('userData'), 'mods', 'notification-sound');

async function readSelectedSound(): Promise<Uint8Array<ArrayBuffer> | null> {
  const selected = getModSetting<unknown>(SETTING_SOUND, DEFAULT_SOUND);
  if (selected === CUSTOM_SOUND) {
    return readFile(customSoundPath());
  }
  const file = getBuiltinSoundFile(selected);
  return file ? readFile(join(app.getAppPath(), 'sounds', file)) : null;
}

async function pickCustomSound(
  win: BrowserWindow | null
): Promise<PickSoundResult> {
  const options: Electron.OpenDialogOptions = {
    title: 'Bildirim sesi seç',
    properties: ['openFile'],
    filters: [{ name: 'Ses dosyası', extensions: ['ogg', 'mp3', 'wav'] }],
  };
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const [path] = result.filePaths;
  if (result.canceled || !path) {
    return { ok: false };
  }
  const { size } = await stat(path);
  if (size > MAX_CUSTOM_SOUND_BYTES) {
    return { ok: false, error: 'Dosya 1 MB’tan büyük olamaz.' };
  }
  const bytes = await readFile(path);
  if (!sniffAudioType(bytes)) {
    return {
      ok: false,
      error: 'Sadece OGG, MP3 veya WAV dosyası seçilebilir.',
    };
  }
  await mkdir(join(app.getPath('userData'), 'mods'), { recursive: true });
  await writeFile(customSoundPath(), bytes);
  await setModSetting(SETTING_SOUND, CUSTOM_SOUND);
  return { ok: true };
}

/** Kanca: app/WindowsNotifications.main.ts. Mod sesi seçiliyse toast sessiz. */
export function applyToastMods(xml: string): string {
  return getModSetting<unknown>(SETTING_SOUND, DEFAULT_SOUND) === DEFAULT_SOUND
    ? xml
    : silenceToastAudio(xml);
}

export const notificationSoundMod: Mod = {
  id: 'notifications.sound',
  start() {
    ipcMain.handle('mods:notifications:sound-bytes', readSelectedSound);
    ipcMain.handle('mods:notifications:pick-sound', event =>
      pickCustomSound(BrowserWindow.fromWebContents(event.sender))
    );
  },
};
