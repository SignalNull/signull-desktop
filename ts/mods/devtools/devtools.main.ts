// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Geliştirici modları (main): DevTools, log görüntüleyici, ağ logu (84),
// IPC monitörü (85), React DevTools (86), custom.css izleyici (98).
// Hepsi varsayılan kapalı; ağ/IPC/React DevTools ayrıca geliştirici modu ister.
import { watch } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  shell,
  webContents,
} from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';

import { fetchLogs } from '../../logging/main_process_logging.main.ts';
import { getLogLevelString } from '../../logging/shared.std.ts';
import { redactAll } from '../../util/privacy.node.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  onModSettingChange,
  setModSetting,
} from '../settings.main.ts';
import {
  checkCustomCss,
  estimateIpcSize,
  hostOf,
  MAX_CUSTOM_CSS_BYTES,
  MONITOR_LIMIT,
  pushBounded,
} from './devtools.std.ts';

const KEY = {
  enabled: 'devtools.enabled',
  network: 'devtools.network',
  ipc: 'devtools.ipc',
  reactPath: 'devtools.react-path',
} as const;

const isDevMode = () => getModSetting(KEY.enabled, false);

// --- DevTools izni (MOD HOOK: app/main.main.ts defaultWebPrefs) --------------

let devToolsAtStartup: boolean | undefined;

/** Signal pencereleri açılmadan önce bir kez okunur; değişiklik yeniden başlatma ister. */
export function isModDevToolsAllowed(): boolean {
  devToolsAtStartup ??= isDevMode();
  return devToolsAtStartup;
}

// --- 100: log görüntüleyici ----------------------------------------------------

const LOG_LIMIT = 500;

async function readRecentLogs(minLevel: unknown): Promise<Array<string>> {
  const level = typeof minLevel === 'number' ? minLevel : 0;
  const entries = await fetchLogs(join(app.getPath('userData'), 'logs'));
  return entries
    .filter(entry => entry.level >= level)
    .slice(-LOG_LIMIT)
    .map(
      // Signal logları yazarken zaten redakte ediyor; ikinci kez geçmek ucuz ve
      // eski/elle eklenmiş satırlara karşı güvence.
      entry =>
        `${getLogLevelString(entry.level).toUpperCase()} ${entry.time} ${redactAll(entry.msg)}`
    );
}

// --- 84: ağ logu ----------------------------------------------------------------

type NetworkEntry = Readonly<{
  time: number;
  method: string;
  host: string;
  status: number | string;
  ms: number | null;
}>;

const networkLog: Array<NetworkEntry> = [];
const requestStarts = new Map<number, number>();
let networkOn = false;

function setNetworkMonitor(on: boolean): void {
  if (on === networkOn) {
    return;
  }
  networkOn = on;
  const { webRequest } = session.defaultSession;
  if (!on) {
    webRequest.onSendHeaders(null);
    webRequest.onCompleted(null);
    webRequest.onErrorOccurred(null);
    requestStarts.clear();
    return;
  }
  const finish = (
    details: { id: number; url: string; method: string; timestamp: number },
    status: number | string
  ) => {
    const start = requestStarts.get(details.id);
    requestStarts.delete(details.id);
    // Sadece host + durum + süre: yol, sorgu, header ve gövde asla tutulmaz.
    pushBounded(
      networkLog,
      {
        time: Date.now(),
        method: details.method,
        host: hostOf(details.url),
        status,
        ms: start == null ? null : Math.round(details.timestamp - start),
      },
      MONITOR_LIMIT
    );
  };
  webRequest.onSendHeaders(details => {
    if (requestStarts.size < 1000) {
      requestStarts.set(details.id, details.timestamp);
    }
  });
  webRequest.onCompleted(details => finish(details, details.statusCode));
  webRequest.onErrorOccurred(details => finish(details, details.error));
}

// --- 85: IPC monitörü ------------------------------------------------------------

type IpcEntry = Readonly<{
  time: number;
  kind: 'invoke' | 'send' | 'sendSync';
  channel: string;
  size: number;
}>;

const ipcLog: Array<IpcEntry> = [];
let ipcOn = false;
let ipcHooked = false;

function recordIpc(
  kind: IpcEntry['kind'],
  channel: string,
  args: ReadonlyArray<unknown>
): void {
  // Monitörün kendi yoklaması listeyi doldurmasın.
  if (!ipcOn || channel.startsWith('mods:devtools:')) {
    return;
  }
  pushBounded(
    ipcLog,
    {
      time: Date.now(),
      kind,
      channel: channel.slice(0, 120),
      size: estimateIpcSize(args),
    },
    MONITOR_LIMIT
  );
}

type InvokeHandler = (
  event: IpcMainInvokeEvent,
  ...args: Array<unknown>
) => unknown;

function hookIpc(): void {
  if (ipcHooked) {
    return;
  }
  // invoke için belgelenmiş bir olay yok; Electron 45 handler'ları
  // ipcMain._invokeHandlers (Map) içinde tutuyor. Yoksa açıkça başarısız ol.
  const handlers: unknown = Reflect.get(ipcMain, '_invokeHandlers');
  if (!(handlers instanceof Map)) {
    throw new Error(
      'ipcMain._invokeHandlers bulunamadı; bu Electron sürümünde IPC monitörü çalışmaz'
    );
  }
  const invokeMap = handlers as Map<string, InvokeHandler>;
  const wrap =
    (channel: string, handler: InvokeHandler): InvokeHandler =>
    (event, ...args) => {
      recordIpc('invoke', channel, args);
      return handler(event, ...args);
    };
  for (const [channel, handler] of invokeMap) {
    invokeMap.set(channel, wrap(channel, handler));
  }
  const originalSet = invokeMap.set.bind(invokeMap);
  invokeMap.set = (channel, handler) =>
    originalSet(channel, wrap(channel, handler));

  // send / sendSync: belgelenmiş webContents olayları.
  const watchContents = (contents: WebContents) => {
    contents.on('ipc-message', (_event: IpcMainEvent, channel, ...args) =>
      recordIpc('send', channel, args)
    );
    contents.on('ipc-message-sync', (_event: IpcMainEvent, channel, ...args) =>
      recordIpc('sendSync', channel, args)
    );
  };
  webContents.getAllWebContents().forEach(watchContents);
  app.on('web-contents-created', (_event, contents) => watchContents(contents));
  ipcHooked = true;
}

function setIpcMonitor(on: boolean): void {
  if (on) {
    hookIpc();
  }
  ipcOn = on;
}

// --- 86: React DevTools (sadece yerel klasör) ------------------------------------

let reactStatus: { loaded: boolean; error?: string } = { loaded: false };

async function loadReactDevTools(): Promise<void> {
  const dir = getModSetting<unknown>(KEY.reactPath, null);
  if (!isDevMode() || typeof dir !== 'string' || reactStatus.loaded) {
    return;
  }
  try {
    const manifest: unknown = JSON.parse(
      await readFile(join(dir, 'manifest.json'), 'utf8')
    );
    if (
      !manifest ||
      typeof manifest !== 'object' ||
      !('manifest_version' in manifest)
    ) {
      throw new Error('manifest.json geçersiz');
    }
    await session.defaultSession.extensions.loadExtension(dir);
    reactStatus = { loaded: true };
  } catch (error) {
    reactStatus = {
      loaded: false,
      error: `Eklenti yüklenemedi: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

// --- 98: custom.css ------------------------------------------------------------------

const customCssPath = () => join(app.getPath('userData'), 'custom.css');

async function readCustomCss(): Promise<{ css: string; error?: string }> {
  try {
    const info = await stat(customCssPath());
    if (info.size > MAX_CUSTOM_CSS_BYTES) {
      return { css: '', error: 'custom.css çok büyük (en fazla 256 KB).' };
    }
    const css = await readFile(customCssPath(), 'utf8');
    const error = checkCustomCss(css);
    return error ? { css: '', error } : { css };
  } catch {
    return { css: '' };
  }
}

function broadcast(channel: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel);
  }
}

// --- mod -----------------------------------------------------------------------------

function applySettings(): void {
  const dev = isDevMode();
  setNetworkMonitor(dev && getModSetting(KEY.network, false));
  setIpcMonitor(dev && getModSetting(KEY.ipc, false));
  void loadReactDevTools();
}

export const devtoolsMainMod: Mod = {
  id: 'devtools',
  start() {
    ipcMain.handle('mods:devtools:status', () => ({
      devMode: isDevMode(),
      restartNeeded: isDevMode() !== isModDevToolsAllowed(),
      network: networkOn,
      ipc: ipcOn,
      reactPath: getModSetting<unknown>(KEY.reactPath, null),
      react: reactStatus,
      customCssPath: customCssPath(),
    }));
    ipcMain.handle('mods:devtools:toggle-devtools', event => {
      if (!isDevMode()) {
        throw new Error('Geliştirici modu kapalı');
      }
      event.sender.toggleDevTools();
    });
    ipcMain.handle('mods:devtools:logs', (_event, minLevel: unknown) =>
      readRecentLogs(minLevel)
    );
    ipcMain.handle('mods:devtools:network', () => networkLog.slice());
    ipcMain.handle('mods:devtools:ipc', () => ipcLog.slice());
    ipcMain.handle('mods:devtools:clear', (_event, which: unknown) => {
      if (which === 'network') {
        networkLog.length = 0;
      } else if (which === 'ipc') {
        ipcLog.length = 0;
      } else {
        throw new Error('Geçersiz liste');
      }
    });
    ipcMain.handle('mods:devtools:pick-react', async event => {
      if (!isDevMode()) {
        throw new Error('Geliştirici modu kapalı');
      }
      const win = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: 'React DevTools eklenti klasörünü seç (manifest.json içeren)',
        properties: ['openDirectory' as const],
      };
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      const [dir] = result.filePaths;
      if (result.canceled || !dir) {
        return;
      }
      reactStatus = { loaded: false };
      await setModSetting(KEY.reactPath, dir);
    });
    ipcMain.handle('mods:devtools:custom-css', () => readCustomCss());
    ipcMain.handle('mods:devtools:open-custom-css', async () => {
      try {
        await writeFile(
          customCssPath(),
          '/* Signal Mod: kendi CSS kuralların. url() ve @import reddedilir. */\n',
          { flag: 'wx' }
        );
      } catch {
        // Dosya zaten var.
      }
      shell.showItemInFolder(customCssPath());
    });

    onModSettingChange(key => {
      if (key.startsWith('devtools.')) {
        applySettings();
      }
    });
    applySettings();

    let timer: NodeJS.Timeout | undefined;
    watch(app.getPath('userData'), (_event, file) => {
      if (file !== 'custom.css') {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(
        () => broadcast('mods:devtools:custom-css-changed'),
        200
      );
    });
  },
};
