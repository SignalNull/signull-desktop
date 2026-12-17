// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Açılış izi ve kendini kurtarma. Signal'in log sistemi kurulmadan takılan bir
// açılış hiç iz bırakmaz; bu dosya en erken anda (profile.main.ts'den hemen
// sonra) yüklenir ve olayları mods-startup.log'a yazar. Açılış
// RECOVER_AFTER_MS içinde tamamlanmazsa uygulama bir kez kendini yeniden başlatır.
import { appendFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { app, ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';

import { isAccountSetup } from '../profiles.main.ts';
import { shouldRecoverStartup } from './core.std.ts';

const RECOVER_AFTER_MS = 3 * 60 * 1000;
const MAX_TRACE_BYTES = 256 * 1024;
export const RECOVERED_ARG = '--mods-recovered';

const runId = `${process.pid}`;
let loaded = false;

function traceFile(): string {
  // logs/ değil: Signal açılışta o klasörü temizler (main_process_logging).
  return join(app.getPath('userData'), 'mods-startup.log');
}

/** Kişisel veri yazılmaz: yalnızca olay adı, süre ve sayılar. */
function trace(event: string): void {
  try {
    const file = traceFile();
    mkdirSync(app.getPath('userData'), { recursive: true });
    try {
      if (statSync(file).size > MAX_TRACE_BYTES) writeFileSync(file, '');
    } catch {
      // ilk yazım
    }
    const ms = Math.round(process.uptime() * 1000);
    appendFileSync(
      file,
      `${new Date().toISOString()} ${runId} +${ms}ms ${event}\n`
    );
  } catch {
    // İz yazılamıyorsa açılışı engelleme.
  }
}

const recovered = process.argv.includes(RECOVERED_ARG);
trace(`start packaged=${app.isPackaged} recovered=${recovered}`);

app.on('ready', () => trace('ready'));
app.on('browser-window-created', (_event, win: BrowserWindow) => {
  trace('window-created');
  const { webContents } = win;
  webContents.on('did-finish-load', () =>
    trace(`page-loaded ${basename(new URL(webContents.getURL()).pathname)}`)
  );
  webContents.on('render-process-gone', (_e, details) =>
    trace(`renderer-gone ${details.reason}`)
  );
  win.on('unresponsive', () => trace('window-unresponsive'));
  win.on('responsive', () => trace('window-responsive'));
});
ipcMain.on('signal-app-loaded', () => {
  loaded = true;
  trace('signal-app-loaded');
});
app.on('before-quit', () => trace('before-quit'));
app.on('will-quit', () => trace('will-quit'));
process.on('exit', code => trace(`exit ${code}`));

app.on('ready', () => {
  setTimeout(() => {
    if (loaded) return;
    trace('startup-not-complete');
    if (
      !shouldRecoverStartup({
        loaded,
        recovered,
        settingUp: isAccountSetup(),
        packaged: app.isPackaged,
      })
    ) {
      return;
    }
    trace('relaunching');
    app.relaunch({ args: [...process.argv.slice(1), RECOVERED_ARG] });
    app.quit();
    // Takılan bir süreç düzgün kapanamayabilir; veritabanı WAL ile korunur.
    setTimeout(() => app.exit(0), 15_000).unref();
  }, RECOVER_AFTER_MS).unref();
});
