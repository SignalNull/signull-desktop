// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer tarafı ayar deposu (main: settings.main.ts). Açılışta bir kez
// yüklenir, sonra main'den gelen değişikliklerle güncel tutulur.
import { ipcRenderer } from 'electron';

import { isPortableSettingKey, recordSettingChange } from './core/core.std.ts';
import type { SettingChange } from './core/core.std.ts';

let values: Record<string, unknown> = {};
const listeners = new Set<() => void>();

// Ayarlar sayfası açıkken gelen değişikliklerin oturum içi geçmişi (geri al).
// Kaynağı fark etmez (renderer, main IPC'si, başka pencere). Taşınamaz
// anahtarlar (sürüm işareti, yol, parola türevi, proxy) geri alınmaz.
// shortcut: sayfa açıkken bir modun arka planda yazdığı taşınabilir ayar da
// geçmişe girer; sorun olursa ModSection'a "geri alınmaz" deseni eklenmeli.
let history: ReadonlyArray<SettingChange> = [];
let recording = 0;
const undoing = new Set<string>();
const historyListeners = new Set<() => void>();

function setHistory(next: ReadonlyArray<SettingChange>): void {
  history = next;
  historyListeners.forEach(fn => fn());
}

const ready: Promise<void> = (async () => {
  values = await ipcRenderer.invoke('mods:settings:get-all');
  listeners.forEach(fn => fn());
})();

ipcRenderer.on(
  'mods:settings:changed',
  (_event, key: string, value: unknown) => {
    const previous = values[key];
    if (recording > 0 && !undoing.has(key) && isPortableSettingKey(key)) {
      setHistory(
        recordSettingChange(history, {
          key,
          previous,
          next: value ?? undefined,
        })
      );
    }
    values = { ...values, [key]: value ?? undefined };
    if (value == null) {
      delete values[key];
    }
    listeners.forEach(fn => fn());
  }
);

export function whenModSettingsReady(): Promise<void> {
  return ready;
}

export function getModSetting<T>(key: string, fallback: T): T {
  const value = values[key];
  return value === undefined ? fallback : (value as T);
}

export async function setModSetting(
  key: string,
  value: unknown
): Promise<void> {
  await ipcRenderer.invoke('mods:settings:set', key, value);
}

/** Ayarlar sayfası açılınca çağırır; dönen fonksiyon kaydı bitirir. */
export function startSettingsRecording(): () => void {
  recording += 1;
  return () => {
    recording -= 1;
  };
}

export function getSettingsHistory(): ReadonlyArray<SettingChange> {
  return history;
}

export function subscribeSettingsHistory(fn: () => void): () => void {
  historyListeners.add(fn);
  return () => historyListeners.delete(fn);
}

async function restoreSetting(key: string, value: unknown): Promise<void> {
  // Tema main'de doğrulanıp yayınlanarak uygulanır (themes.main.ts); düz
  // ayar yazımı CSS'i yenilemez.
  if (key === 'theme') {
    await ipcRenderer.invoke(
      'mods:themes:set',
      typeof value === 'string' ? value : 'none'
    );
    return;
  }
  await ipcRenderer.invoke('mods:settings:set', key, value);
}

/** Son `count` değişikliği tersten geri alır (geri alma geçmişe yazılmaz). */
export async function undoSettingChanges(count = 1): Promise<void> {
  const steps = history.slice(-count).reverse();
  for (const step of steps) {
    undoing.add(step.key);
    try {
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await restoreSetting(step.key, step.previous);
    } finally {
      undoing.delete(step.key);
    }
    setHistory(history.filter(entry => entry !== step));
  }
}

export function subscribeModSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Main process'e mod IPC'si (sadece mods: kanalları). */
export function invokeMod<T>(
  channel: `mods:${string}`,
  ...args: Array<unknown>
): Promise<T> {
  return ipcRenderer.invoke(channel, ...args);
}

export function onMod(
  channel: `mods:${string}`,
  fn: (...args: Array<unknown>) => void
): () => void {
  const listener = (_event: unknown, ...args: Array<unknown>) => fn(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.off(channel, listener);
}

export function sendMod(
  channel: `mods:${string}`,
  ...args: Array<unknown>
): void {
  ipcRenderer.send(channel, ...args);
}
