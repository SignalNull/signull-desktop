// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Çekirdek main modu: mod yöneticisi (233), sağlık (234), sürüm sonrası rapor
// (235), ayar dışa/içe aktarma (236), MOD HOOK listesi (238), performans (239).
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { openSettings, sealSettings } from './backup.node.ts';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';

import type { ModResult } from '../runner.std.ts';
import type { Mod } from '../runner.std.ts';
import { createLogger } from '../../logging/log.std.ts';
import { currentProfile, dataName } from '../profile.main.ts';
import {
  getAllModSettings,
  getModSetting,
  setModSetting,
  setModSettings,
} from '../settings.main.ts';
import type { CompatReport, CrashRecord, ModHealth } from './core.std.ts';
import {
  COMPAT_REPORT_FILE,
  CORE_KEY,
  MAX_COMPAT_REPORT_BYTES,
  parseCompatReport,
  MAX_IMPORT_BYTES,
  parseDisabledMods,
  parseProxyUrl,
  parseQuarantined,
  parseCrashRecord,
  pickPortableSettings,
  QUARANTINE_KEY,
  applyStartResults,
  attributeCrash,
  recordCrash,
  validateSettingsImport,
} from './core.std.ts';

// Not: ayarlar modül yüklenirken değil app ready sonrası okunur; Signal
// userData yolunu (storagePath) açılışta değiştirir.

const log = createLogger('mods:core');

let startupDisabledMods: ReadonlySet<string> | undefined;

/** Bu açılışta geçerli olan kapalı mod listesi (değişiklik yeniden başlatma ister). */
export function getStartupDisabledMods(): ReadonlySet<string> {
  startupDisabledMods ??= parseDisabledMods(
    getModSetting<unknown>(CORE_KEY.disabledMods, [])
  );
  return startupDisabledMods;
}

// 218: profil başına proxy. Signal proxy'yi HTTPS_PROXY ortam değişkeninden
// okur (app/main.main.ts proxyUrl, pencere oluşturulurken); profilin
// mods.json'ındaki değer onu bu süreç için ezer.
let profileProxyUrl: string | undefined;

function applyProfileProxy(): void {
  profileProxyUrl = parseProxyUrl(
    getModSetting<unknown>(CORE_KEY.proxyUrl, undefined)
  );
  if (profileProxyUrl) {
    process.env.HTTPS_PROXY = profileProxyUrl;
    delete process.env.https_proxy;
  }
}

// 65: arızalı mod karantinası. Main ve renderer sonuçları ayrı gelir; yazmalar
// sıraya alınır ki iki rapor birbirinin sayaçlarını ezmesin.
let startupQuarantined: ReadonlySet<string> | undefined;

/** Bu açılışta karantinada olan modlar (çıkarma yeniden başlatma ister). */
export function getStartupQuarantined(): ReadonlySet<string> {
  startupQuarantined ??= parseQuarantined(
    getModSetting<unknown>(QUARANTINE_KEY.quarantined, [])
  );
  return startupQuarantined;
}

let writeQueue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  const previous = writeQueue;
  writeQueue = (async () => {
    await previous;
    try {
      await task();
    } catch {
      log.warn('karantina sayaçları yazılamadı');
    }
  })();
  return writeQueue;
}

function recordStartResults(
  results: ReadonlyArray<Pick<ModResult, 'id' | 'status'>>
): Promise<void> {
  return enqueue(async () => {
    const counts = getModSetting<unknown>(QUARANTINE_KEY.startErrors, {});
    const list = getModSetting<unknown>(QUARANTINE_KEY.quarantined, []);
    const next = applyStartResults(counts, list, results);
    if (
      JSON.stringify([next.counts, next.quarantined]) ===
      JSON.stringify([counts, list])
    ) {
      return;
    }
    if (next.added.length) {
      log.warn(`karantinaya alınan mod sayısı: ${next.added.length}`);
    }
    await setModSettings({
      [QUARANTINE_KEY.startErrors]: next.counts,
      [QUARANTINE_KEY.quarantined]: next.quarantined,
    });
  });
}

// Süreç çökmeleri: renderer başlangıcında tek bir mod bekliyorsa ona yazılır
// (başarısız başlangıç sayılır); aksi halde ve GPU/yardımcı süreçlerde sadece
// sayaç tutulur. Başarılı açılışta (renderer raporu) sayaç sıfırlanır.
let previousCrashes: CrashRecord | null = null;
let crashes: CrashRecord | null = null;
let rendererOpened = false;
let rendererPending: { senderId: number; ids: ReadonlyArray<string> } | null =
  null;

function onProcessGone(kind: string, reason: string, attributed?: string) {
  if (reason === 'clean-exit') {
    return;
  }
  crashes = recordCrash(
    crashes,
    { kind, reason, at: new Date().toISOString() },
    attributed
  );
  const snapshot = crashes;
  void enqueue(() => setModSetting(QUARANTINE_KEY.crashes, snapshot));
  if (attributed) {
    void recordStartResults([{ id: attributed, status: 'failed' }]);
  }
}

function sanitizeIds(raw: unknown): ReadonlyArray<string> {
  return Array.isArray(raw)
    ? raw
        .slice(0, 500)
        .filter((id): id is string => typeof id === 'string' && id.length <= 64)
    : [];
}

let mainResults: ReadonlyArray<ModResult> = [];
let rendererResults: ReadonlyArray<ModResult> = [];

export function setMainModResults(results: ReadonlyArray<ModResult>): void {
  mainResults = results;
  void recordStartResults(results);
}

const RESULT_STATUSES = new Set(['ok', 'failed', 'disabled']);

/** Renderer'dan gelen rapor: sadece beklenen alanlar, sınırlı boyut. */
function sanitizeResults(raw: unknown): ReadonlyArray<ModResult> {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.slice(0, 500).flatMap((item: unknown): Array<ModResult> => {
    const { id, status, error, ms } = (item ?? {}) as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      id.length > 64 ||
      typeof status !== 'string' ||
      !RESULT_STATUSES.has(status)
    ) {
      return [];
    }
    return [
      {
        id,
        ok: status === 'ok',
        status: status as ModResult['status'],
        error: typeof error === 'string' ? error.slice(0, 200) : undefined,
        ms: typeof ms === 'number' ? ms : undefined,
      },
    ];
  });
}

// 235: sürüm değişimi. İlk kurulumda (önceki sürüm yok) rapor gösterilmez.
const currentVersion = app.getVersion();
let previousVersion: string | null = null;
let showUpgradeReport = false;

function getHealth(): ModHealth {
  return {
    version: currentVersion,
    previousVersion,
    showUpgradeReport,
    main: mainResults,
    renderer: rendererResults,
    disabledAtStartup: [...getStartupDisabledMods()],
    quarantinedAtStartup: [...getStartupQuarantined()],
    previousCrashes,
    crashes: rendererOpened ? crashes : null,
  };
}

// 239: main süreç olay döngüsü gecikmesi.
const loopDelay = monitorEventLoopDelay({ resolution: 20 });

const toMb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;

function getPerf() {
  const memory = process.memoryUsage();
  const result = {
    main: {
      rssMb: toMb(memory.rss),
      heapUsedMb: toMb(memory.heapUsed),
      heapTotalMb: toMb(memory.heapTotal),
      externalMb: toMb(memory.external),
      loopDelayMeanMs: Math.round(loopDelay.mean / 1e5) / 10,
      loopDelayMaxMs: Math.round(loopDelay.max / 1e5) / 10,
    },
    processes: app.getAppMetrics().map(metric => ({
      pid: metric.pid,
      type: metric.type,
      name: metric.name ?? metric.serviceName ?? null,
      // workingSetSize KB cinsinden
      memoryMb: Math.round((metric.memory.workingSetSize / 1024) * 10) / 10,
      cpuPercent: Math.round(metric.cpu.percentCPUUsage * 10) / 10,
    })),
  };
  loopDelay.reset();
  return result;
}

async function exportSettings(
  win: BrowserWindow | null,
  pass?: unknown
): Promise<boolean> {
  const options = {
    title: 'Mod ayarlarını dışa aktar',
    defaultPath:
      pass !== undefined
        ? 'SigNull.snb'
        : `signal-mod-ayarlar-${currentProfile ?? 'default'}.json`,
    filters:
      pass !== undefined
        ? [{ name: 'SigNull', extensions: ['snb'] }]
        : [{ name: 'JSON', extensions: ['json'] }],
  };
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (canceled || !filePath) {
    return false;
  }
  const portable = pickPortableSettings(getAllModSettings());
  const text = JSON.stringify(portable, null, 2);
  if (Buffer.byteLength(text) > MAX_IMPORT_BYTES)
    throw new Error('Ayarlar çok büyük');
  await writeFile(
    filePath,
    pass === undefined ? text : await sealSettings(text, pass),
    { mode: 0o600 }
  );
  return true;
}

/**
 * update-mods.ps1 -Check'in son raporu: önce bu profilin veri klasörü, sonra
 * varsayılan profilinki (%APPDATA%\<uygulama>). Yoksa veya bozuksa null.
 */
async function readCompatReport(): Promise<CompatReport | null> {
  const candidates = [
    join(app.getPath('userData'), COMPAT_REPORT_FILE),
    join(app.getPath('appData'), dataName, COMPAT_REPORT_FILE),
  ];
  for (const file of candidates) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- sırayla dene
      if ((await stat(file)).size > MAX_COMPAT_REPORT_BYTES) {
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop -- sırayla dene
      const report = parseCompatReport(await readFile(file, 'utf8'));
      if (report) {
        return report;
      }
    } catch {
      // Dosya yok: sıradakine bak.
    }
  }
  return null;
}

export type ImportResult = Readonly<{
  imported: number;
  skipped: ReadonlyArray<string>;
}>;

async function importSettings(
  win: BrowserWindow | null,
  pass?: unknown
): Promise<ImportResult | null> {
  const options = {
    title: 'Mod ayarlarını içe aktar',
    properties: ['openFile' as const],
    filters:
      pass !== undefined
        ? [{ name: 'SigNull', extensions: ['snb'] }]
        : [{ name: 'JSON', extensions: ['json'] }],
  };
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const [filePath] = filePaths;
  if (canceled || !filePath) {
    return null;
  }
  if (
    (await stat(filePath)).size >
    MAX_IMPORT_BYTES + (pass === undefined ? 0 : 52)
  ) {
    throw new Error('Dosya çok büyük (en fazla 1 MB).');
  }
  const { values, skipped } = validateSettingsImport(
    pass === undefined
      ? await readFile(filePath, 'utf8')
      : await openSettings(await readFile(filePath), pass)
  );
  const count = Object.keys(values).length;
  const confirmOptions = {
    type: 'question' as const,
    buttons: ['İçe aktar', 'Vazgeç'],
    defaultId: 1,
    cancelId: 1,
    title: 'Mod ayarlarını içe aktar',
    message: `${basename(filePath)} dosyasından ${count} ayar içe aktarılsın mı?`,
    detail:
      'Aynı adlı mevcut ayarların üzerine yazılır; diğerleri korunur. ' +
      'Dosya yolları, parola türevleri ve proxy gibi taşınamaz ayarlar atlanır' +
      (skipped.length ? ` (${skipped.length} ayar atlandı).` : '.') +
      ' Bazı modlar yeniden başlatma gerektirebilir.',
  };
  const { response } = win
    ? await dialog.showMessageBox(win, confirmOptions)
    : await dialog.showMessageBox(confirmOptions);
  if (response !== 0) {
    return null;
  }
  await setModSettings(values);
  return { imported: count, skipped };
}

export const coreMainMod: Mod = {
  id: 'core-main',
  start() {
    applyProfileProxy();
    previousVersion = getModSetting<string | null>(CORE_KEY.lastVersion, null);
    showUpgradeReport =
      previousVersion != null && previousVersion !== currentVersion;

    ipcMain.handle('mods:core:health', () => getHealth());
    previousCrashes = parseCrashRecord(
      getModSetting<unknown>(QUARANTINE_KEY.crashes, null)
    );
    crashes = previousCrashes;
    ipcMain.on('mods:core:renderer-pending', (event, raw: unknown) => {
      if (!rendererOpened) {
        rendererPending = { senderId: event.sender.id, ids: sanitizeIds(raw) };
      }
    });
    ipcMain.on('mods:core:renderer-results', (_event, raw: unknown) => {
      rendererResults = sanitizeResults(raw);
      rendererPending = null;
      // Pencere yeniden yüklenirse aynı açılışı iki kez sayma.
      if (rendererOpened) {
        return;
      }
      rendererOpened = true;
      crashes = null;
      void recordStartResults(rendererResults);
      if (getModSetting<unknown>(QUARANTINE_KEY.crashes, null) != null) {
        void enqueue(() => setModSetting(QUARANTINE_KEY.crashes, null));
      }
    });
    app.on('render-process-gone', (_event, webContents, details) => {
      const pending =
        rendererPending?.senderId === webContents.id
          ? rendererPending.ids
          : null;
      onProcessGone('renderer', details.reason, attributeCrash(pending));
    });
    app.on('child-process-gone', (_event, details) => {
      onProcessGone(details.type, details.reason);
    });
    ipcMain.handle('mods:core:unquarantine', (_event, id: unknown) => {
      if (typeof id !== 'string' || id.length > 64) {
        throw new Error('Geçersiz mod');
      }
      return enqueue(async () => {
        const list = parseQuarantined(
          getModSetting<unknown>(QUARANTINE_KEY.quarantined, [])
        );
        const counts = {
          ...getModSetting<Record<string, unknown>>(
            QUARANTINE_KEY.startErrors,
            {}
          ),
        };
        delete counts[id];
        await setModSettings({
          [QUARANTINE_KEY.quarantined]: [...list].filter(x => x !== id),
          [QUARANTINE_KEY.startErrors]: counts,
        });
      });
    });
    ipcMain.handle('mods:core:ack-upgrade-report', async () => {
      showUpgradeReport = false;
      await setModSetting(CORE_KEY.lastVersion, currentVersion);
    });
    ipcMain.handle('mods:core:perf', () => getPerf());
    ipcMain.handle('mods:core:compat-report', () => readCompatReport());
    ipcMain.handle('mods:core:profile-info', () => ({
      profile: currentProfile ?? 'default',
      dataFolder: basename(app.getPath('userData')),
      activeProxy: profileProxyUrl != null,
      savedProxyValid:
        parseProxyUrl(getModSetting<unknown>(CORE_KEY.proxyUrl, null)) != null,
      theme: getModSetting('theme', 'none'),
    }));
    ipcMain.handle('mods:core:set-proxy', async (_event, value: unknown) => {
      if (value === '' || value == null) {
        await setModSetting(CORE_KEY.proxyUrl, null);
        return;
      }
      const url = parseProxyUrl(value);
      if (!url) {
        throw new Error('Geçersiz proxy adresi');
      }
      await setModSetting(CORE_KEY.proxyUrl, url);
    });
    ipcMain.handle('mods:core:export-settings', (event, pass: unknown) =>
      exportSettings(BrowserWindow.fromWebContents(event.sender), pass)
    );
    ipcMain.handle('mods:core:import-settings', (event, pass: unknown) =>
      importSettings(BrowserWindow.fromWebContents(event.sender), pass)
    );
    ipcMain.handle('mods:core:restart', () => {
      // argv (ör. --profile=is) korunur.
      app.relaunch();
      app.quit();
    });

    loopDelay.enable();

    // İlk kurulum: sürümü kaydet ki bir sonraki güncellemede rapor çıksın.
    if (previousVersion == null) {
      void setModSetting(CORE_KEY.lastVersion, currentVersion);
    }
  },
};
