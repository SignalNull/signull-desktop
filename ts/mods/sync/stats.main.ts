// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Son açılıştaki backlog boyutu ve süresi. Signal'in kendi
// 'signal-app-loaded' IPC'sini dinler (app/main.main.ts aynı olayla
// "App loaded - time" loglar), sonucu mod ayarına yazar; yan panel okur.
import { ipcMain } from 'electron';

import type { Mod } from '../runner.std.ts';
import { setModSetting } from '../settings.main.ts';
import { parseAppLoadedInfo, SYNC_LAST_BACKLOG_KEY } from './stats.std.ts';

export const backlogStatsMod: Mod = {
  id: 'sync-backlog-stats',
  start() {
    ipcMain.once('signal-app-loaded', (_event, info: unknown) => {
      const stats = parseAppLoadedInfo(
        info,
        Math.round(process.uptime() * 1000),
        Date.now()
      );
      if (stats) {
        void setModSetting(SYNC_LAST_BACKLOG_KEY, stats);
      }
    });
  },
};
