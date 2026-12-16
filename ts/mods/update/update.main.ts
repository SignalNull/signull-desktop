// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yeni resmi Signal sürümü çıkınca "Güncelle" çubuğu gösterir. Signal'in kendi
// güncelleyicisi modlu buildde kapalı (resmi kurulum modları ezer); düğme
// bunun yerine repo'daki update-mods.ps1'i açar: modları yeni sürüme taşır,
// build alır, hesap verisini yedekleyip kurar (bkz. scripts/update-mods.ps1).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import config from 'config';
import { app, BrowserWindow, ipcMain, net } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import { drop } from '../../util/drop.std.ts';
import type { Mod } from '../runner.std.ts';
import { isNewerVersion, parseLatestYmlVersion } from './version.std.ts';
import type { UpdateState } from './version.std.ts';

const log = createLogger('mods:update');

// Resmi Signal'in de sorguladığı manifest: yeni bir sunucuya veri gitmez.
const DEFAULT_FEED = 'https://updates.signal.org/desktop/latest.yml';
const FIRST_CHECK_DELAY = 30_000;
const CHECK_INTERVAL = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT = 20_000;
const MAX_MANIFEST_BYTES = 64 * 1024;

let latest: string | undefined;

function getRepoPath(): string | undefined {
  if (!app.isPackaged) {
    return app.getAppPath();
  }
  return config.has('modRepoPath')
    ? String(config.get('modRepoPath'))
    : undefined;
}

function getScriptPath(): string | undefined {
  const repo = getRepoPath();
  if (!repo) {
    return undefined;
  }
  const script = join(repo, 'scripts', 'update-mods.ps1');
  return existsSync(script) ? script : undefined;
}

function getState(): UpdateState {
  const current = app.getVersion();
  return {
    current,
    latest,
    available: latest !== undefined && isNewerVersion(latest, current),
    canRun: getScriptPath() !== undefined,
  };
}

function broadcast(): void {
  const state = getState();
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('mods:update:state', state);
  }
}

async function check(feed: string): Promise<void> {
  try {
    const response = await net.fetch(feed, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
      cache: 'no-store',
    });
    if (!response.ok) {
      log.info(`denetim atlandı: HTTP ${response.status}`);
      return;
    }
    const text = (await response.text()).slice(0, MAX_MANIFEST_BYTES);
    const version = parseLatestYmlVersion(text);
    if (version && version !== latest) {
      latest = version;
      log.info(`resmi Signal sürümü: ${version} (kurulu ${app.getVersion()})`);
      broadcast();
    }
  } catch (error) {
    log.info('denetim başarısız', error instanceof Error ? error.name : '');
  }
}

let lastRun = 0;

function runUpdateScript(): { ok: boolean; error?: string } {
  const script = getScriptPath();
  const repo = getRepoPath();
  if (!script || !repo) {
    return { ok: false, error: 'missing-script' };
  }
  // Çift tıklama iki build başlatmasın.
  if (Date.now() - lastRun < 60_000) {
    return { ok: true };
  }
  lastRun = Date.now();
  // Windows'ta detached = kendi konsol penceresi; kullanıcı ilerlemeyi görür.
  const child = spawn(
    'pwsh.exe',
    [
      '-NoExit',
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
      '-Build',
      '-Install',
    ],
    { cwd: repo, detached: true, stdio: 'ignore' }
  );
  child.on('error', error => {
    log.error('güncelleme betiği başlatılamadı', error.name);
  });
  child.unref();
  log.info('güncelleme betiği başlatıldı');
  return { ok: true };
}

export const updateMainMod: Mod = {
  id: 'update-notifier',
  start() {
    ipcMain.handle('mods:update:state', () => getState());
    ipcMain.handle('mods:update:run', () => runUpdateScript());

    const feed = process.env.MODS_UPDATE_FEED;
    // Geliştirme/test çalıştırmaları gerçek sunucuya gitmesin.
    if (!feed && !app.isPackaged) {
      return;
    }
    const target = feed || DEFAULT_FEED;
    setTimeout(() => drop(check(target)), feed ? 0 : FIRST_CHECK_DELAY);
    setInterval(() => drop(check(target)), CHECK_INTERVAL).unref();
  },
};
