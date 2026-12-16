// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 11/12 (main): pil durumu (powerMonitor on-battery/on-ac) ve gerçek CPU
// ölçümü (app.getAppMetrics). 5 (main): loading.html penceresini son bilinen
// tema renkleri ve seçilen stille boyar (app/main.main.ts MOD HOOK).
import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';

import { createLogger } from '../../../logging/log.std.ts';
import type { Mod } from '../../runner.std.ts';
import { getModSetting } from '../../settings.main.ts';
import { isSafeCssColor } from '../../theme.std.ts';
import {
  LAYOUT_KEY,
  LOADING_COLORS_KEY,
  loadingCss,
  parseLayout,
} from './model.std.ts';
import type { LoadingColors } from './model.std.ts';

const log = createLogger('mods:appearance:power');

export type CpuSample = Readonly<{ renderer: number; gpu: number }>;

function cpuOf(pid: number): CpuSample {
  const metrics = app.getAppMetrics();
  const find = (match: (m: Electron.ProcessMetric) => boolean) =>
    Math.round((metrics.find(match)?.cpu.percentCPUUsage ?? 0) * 10) / 10;
  return {
    renderer: find(m => m.pid === pid),
    gpu: find(m => m.type === 'GPU'),
  };
}

/** Son bilinen tema renkleri; her değer doğrulanır (url() vb. reddedilir). */
function cachedColors(): LoadingColors | undefined {
  const raw = getModSetting<unknown>(LOADING_COLORS_KEY, null);
  if (raw == null || typeof raw !== 'object') return undefined;
  const { background, text, accent } = raw as Record<string, unknown>;
  const ok = (v: unknown): v is string =>
    typeof v === 'string' && v.length < 64 && isSafeCssColor(v);
  return ok(background) && ok(text) && ok(accent)
    ? { background, text, accent }
    : undefined;
}

/** MOD HOOK'tan çağrılır: loading.html yüklenince stil ve arka plan. */
export function modStyleLoadingWindow(win: BrowserWindow): void {
  try {
    const { loading } = parseLayout(getModSetting(LAYOUT_KEY, null));
    const colors = cachedColors();
    if (loading === 'Signal' || !colors) return;
    win.setBackgroundColor(colors.background);
    win.webContents.once('dom-ready', async () => {
      try {
        await win.webContents.insertCSS(loadingCss(loading, colors));
      } catch (error) {
        log.warn('yükleme penceresi stili eklenemedi', error);
      }
    });
  } catch (error) {
    log.warn('yükleme penceresi stili okunamadı', error);
  }
}

export const powerMod: Mod = {
  id: 'appearance-power',
  start() {
    const broadcast = () => {
      const onBattery = powerMonitor.isOnBatteryPower();
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('mods:appearance:power', onBattery);
      }
    };
    powerMonitor.on('on-battery', broadcast);
    powerMonitor.on('on-ac', broadcast);
    ipcMain.handle('mods:appearance:power-state', () =>
      powerMonitor.isOnBatteryPower()
    );
    ipcMain.handle(
      'mods:appearance:cpu',
      async (event, ms: unknown): Promise<CpuSample> => {
        // Renderer'a güvenme: süre sınırlı tam sayı.
        if (
          typeof ms !== 'number' ||
          !Number.isInteger(ms) ||
          ms < 500 ||
          ms > 10_000
        ) {
          throw new Error('Geçersiz ölçüm süresi');
        }
        const pid = event.sender.getOSProcessId();
        // percentCPUUsage bir önceki çağrıdan bu yana: ilk çağrı pencereyi açar.
        cpuOf(pid);
        await new Promise(resolve => setTimeout(resolve, ms));
        return cpuOf(pid);
      }
    );
  },
};
