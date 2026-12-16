// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 74 ve 83'ün kalıcı deposu: userData/mods-privacy.bin, Electron safeStorage
// (Windows DPAPI, macOS Keychain, Linux libsecret/kwallet) ile şifreli.
// Düz metin yedek yok: şifreleme yoksa mod başlamaz.
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { app, ipcMain, safeStorage } from 'electron';

import { createLogger } from '../../logging/log.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting } from '../settings.main.ts';
import {
  DELETED_COPIES_KEY,
  EMPTY_VAULT,
  LAST_ACTIVITY_KEY,
  activityInputSchema,
  addActivity,
  addDeleted,
  clearInputSchema,
  deletedInputSchema,
  purgeExpired,
  vaultSchema,
} from './vault.std.ts';
import type { Vault } from './vault.std.ts';

const log = createLogger('mods:privacy');
const WRITE_DELAY_MS = 2000;

const vaultPath = () => join(app.getPath('userData'), 'mods-privacy.bin');

let vault: Vault = EMPTY_VAULT;
let timer: NodeJS.Timeout | undefined;
let dirty = false;

function load(): Vault {
  let encrypted: Buffer<ArrayBuffer>;
  try {
    encrypted = readFileSync(vaultPath());
  } catch {
    return EMPTY_VAULT;
  }
  try {
    const parsed = vaultSchema.parse(
      JSON.parse(safeStorage.decryptString(encrypted))
    );
    return purgeExpired(parsed, Date.now());
  } catch (error) {
    // Bozuk veya başka bir anahtarla şifrelenmiş: içeriği loglamadan sıfırla.
    log.error('privacy deposu okunamadı, sıfırlanıyor', String(error));
    return EMPTY_VAULT;
  }
}

function flush(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!dirty) {
    return;
  }
  dirty = false;
  const path = vaultPath();
  const isEmpty =
    Object.keys(vault.activity).length === 0 &&
    Object.keys(vault.deleted).length === 0;
  if (isEmpty) {
    rmSync(path, { force: true });
    return;
  }
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(vault)));
  renameSync(tmp, path);
}

function update(next: Vault, immediate: boolean): void {
  if (next === vault) {
    return;
  }
  vault = next;
  dirty = true;
  if (immediate) {
    flush();
  } else {
    timer ??= setTimeout(flush, WRITE_DELAY_MS);
  }
}

export const privacyVaultMod: Mod = {
  id: 'privacy-vault',
  start() {
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' &&
        safeStorage.getSelectedStorageBackend() === 'basic_text')
    ) {
      throw new Error('safeStorage şifrelemesi yok; privacy deposu kapalı');
    }
    vault = load();
    app.on('will-quit', flush);

    ipcMain.handle('mods:privacy:load', () => {
      vault = purgeExpired(vault, Date.now());
      return vault;
    });

    ipcMain.handle(
      'mods:privacy:activity',
      (_event, ...args: Array<unknown>) => {
        if (!getModSetting(LAST_ACTIVITY_KEY, false)) {
          return;
        }
        const [conversationId, kind, at] = activityInputSchema.parse(args);
        update(addActivity(vault, conversationId, { kind, at }), false);
      }
    );

    ipcMain.handle(
      'mods:privacy:deleted',
      (_event, ...args: Array<unknown>) => {
        if (!getModSetting(DELETED_COPIES_KEY, false)) {
          return;
        }
        const [messageId, copy] = deletedInputSchema.parse(args);
        update(addDeleted(vault, messageId, copy), true);
      }
    );

    ipcMain.handle('mods:privacy:clear', (_event, what: unknown) => {
      const target = clearInputSchema.parse(what);
      update({ ...vault, [target]: {} }, true);
    });
  },
};
