// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Ortak mod ayar deposu: %APPDATA%\<uygulama>[-profil]\mods.json
// Her mod kendi anahtarını kullanır ("<modId>.<ayar>"). Renderer tarafı:
// settings.sandbox.ts (getModSetting/setModSetting) ve useModSetting.dom.ts.
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';

import type { Mod } from './runner.std.ts';
import {
  MAX_SETTING_VALUE_BYTES,
  SETTING_KEY_PATTERN,
} from './core/core.std.ts';

export { SETTING_KEY_PATTERN };

const settingsPath = () => join(app.getPath('userData'), 'mods.json');

let cache: Record<string, unknown> | undefined;
let cachePath: string | undefined;

function load(): Record<string, unknown> {
  // Signal userData'yı açılışta (user_config) değiştirebilir; erken bir okuma
  // yanlış dosyayı önbelleğe almasın.
  if (cachePath !== settingsPath()) {
    cache = undefined;
    cachePath = settingsPath();
  }
  if (!cache) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(settingsPath(), 'utf8'));
      cache =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? { ...(parsed as Record<string, unknown>) }
          : {};
    } catch {
      cache = {};
    }
  }
  return cache;
}

export function getModSetting<T>(key: string, fallback: T): T {
  const value = load()[key];
  return value === undefined ? fallback : (value as T);
}

const listeners = new Set<(key: string, value: unknown) => void>();
export function onModSettingChange(
  fn: (key: string, value: unknown) => void
): void {
  listeners.add(fn);
}

let writing: Promise<void> = Promise.resolve();

/** Tüm ayarların kopyası (dışa aktarma için). */
export function getAllModSettings(): Readonly<Record<string, unknown>> {
  return { ...load() };
}

function normalize(key: string, value: unknown): unknown {
  if (!SETTING_KEY_PATTERN.test(key)) {
    throw new Error(`Geçersiz ayar anahtarı: ${key}`);
  }
  const serialized = JSON.stringify(value ?? null);
  if (serialized.length > MAX_SETTING_VALUE_BYTES) {
    throw new Error(`Ayar çok büyük: ${key}`);
  }
  return JSON.parse(serialized);
}

/** Birden çok ayarı tek dosya yazımıyla değiştirir (içe aktarma). */
export async function setModSettings(
  changes: Readonly<Record<string, unknown>>
): Promise<void> {
  const normalized = Object.entries(changes).map(
    ([key, value]) => [key, normalize(key, value)] as const
  );
  const all = load();
  for (const [key, value] of normalized) {
    if (value == null) {
      delete all[key];
    } else {
      all[key] = value;
    }
  }
  // Yazmaları sırala: eşzamanlı iki set birbirinin dosyasını ezmesin.
  const snapshot = `${JSON.stringify(all, null, 2)}\n`;
  const previous = writing;
  writing = (async () => {
    await previous;
    await writeFile(settingsPath(), snapshot);
  })();
  await writing;

  for (const [key, value] of normalized) {
    for (const fn of listeners) {
      fn(key, value ?? undefined);
    }
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('mods:settings:changed', key, value ?? null);
    }
  }
}

export async function setModSetting(
  key: string,
  value: unknown
): Promise<void> {
  await setModSettings({ [key]: value });
}

export const settingsMod: Mod = {
  id: 'settings',
  start() {
    ipcMain.handle('mods:settings:get-all', () => load());
    ipcMain.handle(
      'mods:settings:set',
      (_event, key: unknown, value: unknown) => {
        if (typeof key !== 'string') {
          throw new Error('Geçersiz ayar anahtarı');
        }
        return setModSetting(key, value);
      }
    );
  },
};
