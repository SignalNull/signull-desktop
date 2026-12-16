// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 58: toplu kayıt için klasör seçimi (main). Yol sadece kullanıcının seçtiği
// native iletişim kutusundan gelir; renderer yol gönderemez.
import { BrowserWindow, app, dialog, ipcMain } from 'electron';

import { getModSetting } from '../settings.main.ts';
import type { Mod } from '../runner.std.ts';
import { SETTINGS } from './media.std.ts';

// Mock testleri native iletişim kutusunu süremez; sadece paketlenmemiş
// uygulama + MOCK_TEST ortamında bu klasör kullanılır.
function testOverride(): string | undefined {
  if (app.isPackaged || process.env.MOCK_TEST !== 'true') {
    return undefined;
  }
  return process.env.MODS_MEDIA_TEST_SAVE_DIR || undefined;
}

export const folderMod: Mod = {
  id: 'media.folder',
  start() {
    ipcMain.handle('mods:media:pick-folder', async event => {
      if (!getModSetting(SETTINGS.bulkSave, false)) {
        throw new Error('Toplu medya indirme kapalı');
      }
      const override = testOverride();
      if (override) {
        return override;
      }
      const win = BrowserWindow.fromWebContents(event.sender);
      const options: Electron.OpenDialogOptions = {
        title: 'Medyanın kaydedileceği klasör',
        buttonLabel: 'Kaydet',
        properties: ['openDirectory', 'createDirectory'],
      };
      const { canceled, filePaths } = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      return canceled || filePaths.length !== 1 ? null : filePaths[0];
    });
  },
};
