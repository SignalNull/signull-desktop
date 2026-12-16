// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 60: ekran görüntüsü (main). Pencereyi gizler, pencerenin bulunduğu ekranı
// tam çözünürlükte alır, PNG baytlarını renderer'a döner. Bölge seçimi ve
// kırpma renderer'da (screenshot.dom.tsx).
import { setTimeout as delay } from 'node:timers/promises';
import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';

import { getModSetting } from '../settings.main.ts';
import type { Mod } from '../runner.std.ts';
import { SETTINGS } from './media.std.ts';

// Gizlenen pencerenin ekrandan silinmesi için pencere yöneticisine süre.
const HIDE_SETTLE_MS = 250;

async function captureDisplay(
  win: BrowserWindow
): Promise<Uint8Array<ArrayBuffer>> {
  const display = screen.getDisplayMatching(win.getBounds());
  const { width, height } = display.size;
  const wasVisible = win.isVisible();
  win.hide();
  try {
    await delay(HIDE_SETTLE_MS);
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(width * display.scaleFactor),
        height: Math.round(height * display.scaleFactor),
      },
    });
    const source =
      sources.find(s => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      throw new Error('Ekran görüntüsü alınamadı');
    }
    return new Uint8Array(source.thumbnail.toPNG());
  } finally {
    if (wasVisible) {
      win.show();
      win.focus();
    }
  }
}

export const captureMod: Mod = {
  id: 'media.capture',
  start() {
    ipcMain.handle('mods:media:capture-screen', async event => {
      if (!getModSetting(SETTINGS.screenshot, false)) {
        throw new Error('Ekran görüntüsü aracı kapalı');
      }
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) {
        throw new Error('Pencere bulunamadı');
      }
      return captureDisplay(win);
    });
  },
};
