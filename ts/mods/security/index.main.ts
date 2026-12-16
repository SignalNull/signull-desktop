// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'security' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import { BrowserWindow, ipcMain } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, setModSetting } from '../settings.main.ts';
import { lockMod } from './lock.main.ts';
import { lockExtrasMod } from './lock/extras.main.ts';
import { parseProxyUrl } from './proxyUrl.std.ts';
import { shieldMainMods } from './shield/shield.main.ts';
import { PROXY_KEY } from './types.std.ts';

const log = createLogger('mods:security');

// 68: belirli sohbet açıkken pencereye içerik koruması. Kapanınca pencerenin
// önceki durumuna (Signal'in genel "ekran güvenliği" ayarı) geri döner.
const chatProtectionMod: Mod = {
  id: 'security-chat-protection',
  start() {
    const previous = new WeakMap<BrowserWindow, boolean>();
    ipcMain.on('mods:security:content-protection', (event, on: unknown) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (typeof on !== 'boolean' || !win) {
        return;
      }
      if (on && !previous.has(win)) {
        previous.set(win, win.isContentProtected());
        win.setContentProtection(true);
      } else if (!on && previous.has(win)) {
        win.setContentProtection(previous.get(win) === true);
        previous.delete(win);
      }
    });
  },
};

// 76: Signal proxy'yi HTTPS_PROXY ortam değişkeninden okuyor (get-config,
// renderer açılırken soruluyor). Ayar varsa açılışta oraya yazılır.
const proxyMod: Mod = {
  id: 'security-proxy',
  start() {
    const saved = getModSetting<unknown>(PROXY_KEY, null);
    if (saved != null) {
      const parsed = parseProxyUrl(saved);
      if (parsed.ok) {
        process.env.HTTPS_PROXY = parsed.url;
        log.info('proxy ayarı uygulandı');
      } else {
        log.error(`kayıtlı proxy ayarı geçersiz, yok sayıldı: ${parsed.error}`);
      }
    }
    ipcMain.handle('mods:security:proxy-set', async (_event, value) => {
      if (value == null || value === '') {
        await setModSetting(PROXY_KEY, null);
        return { ok: true };
      }
      const parsed = parseProxyUrl(value);
      if (!parsed.ok) {
        return parsed;
      }
      await setModSetting(PROXY_KEY, parsed.url);
      return parsed;
    });
  },
};

export const securityMainMods: ReadonlyArray<Mod> = [
  lockMod,
  lockExtrasMod,
  chatProtectionMod,
  proxyMod,
  // Ağ kapısı (82/83) proxy ayarlarından sonra karar vermeli.
  ...shieldMainMods,
];
