// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'appearance' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import { app, ipcMain } from 'electron';
import type { Mod } from '../runner.std.ts';
import { backgroundMod } from './background.main.ts';
import { iconsMod } from './icons.main.ts';
import { powerMod } from './layout/power.main.ts';

export const appearanceMainMods: ReadonlyArray<Mod> = [
  backgroundMod,
  iconsMod,
  powerMod,
  {
    id: 'studio-links',
    start() {
      ipcMain.handle('mods:studio:links', () =>
        process.platform === 'win32'
          ? ['sgnl', 'signalcaptcha']
              .map(
                s =>
                  s +
                  ' → ' +
                  (app.getApplicationNameForProtocol(s + '://') ||
                    'Kayıt bulunamadı')
              )
              .join(' · ')
          : 'Yalnızca Windows üzerinde kullanılabilir.'
      );
    },
  },
];
