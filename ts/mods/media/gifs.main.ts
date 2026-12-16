// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 61: yerel GIF kitaplığı (main). Dosyalar %APPDATA%\<uygulama>\mods-gifs\
// altında rastgele UUID adlarıyla durur; renderer sadece bayt gönderir, yol
// asla renderer'dan gelmez.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, ipcMain } from 'electron';

import { getModSetting } from '../settings.main.ts';
import type { Mod } from '../runner.std.ts';
import {
  GIF_ID_PATTERN,
  GIF_MAX_BYTES,
  GIF_MAX_COUNT,
  SETTINGS,
  isGif,
} from './media.std.ts';

export type GifEntry = Readonly<{ id: string; bytes: Uint8Array<ArrayBuffer> }>;

const gifsDir = () => join(app.getPath('userData'), 'mods-gifs');

function assertEnabled(): void {
  if (!getModSetting(SETTINGS.gifLibrary, false)) {
    throw new Error('GIF kitaplığı kapalı');
  }
}

async function listIds(): Promise<Array<string>> {
  const files = await readdir(gifsDir()).catch(() => []);
  return files.filter(f => GIF_ID_PATTERN.test(f)).sort();
}

async function listGifs(): Promise<Array<GifEntry>> {
  const ids = (await listIds()).slice(0, GIF_MAX_COUNT);
  return Promise.all(
    ids.map(async id => ({
      id,
      bytes: new Uint8Array(await readFile(join(gifsDir(), id))),
    }))
  );
}

async function addGif(input: unknown): Promise<string> {
  if (!(input instanceof Uint8Array)) {
    throw new Error('Geçersiz GIF verisi');
  }
  if (input.byteLength > GIF_MAX_BYTES) {
    throw new Error('GIF çok büyük (en fazla 8 MB)');
  }
  const bytes = new Uint8Array(input);
  if (!isGif(bytes)) {
    throw new Error('Dosya GIF değil');
  }
  if ((await listIds()).length >= GIF_MAX_COUNT) {
    throw new Error(`Kitaplık dolu (en fazla ${GIF_MAX_COUNT} GIF)`);
  }
  await mkdir(gifsDir(), { recursive: true });
  const id = `${randomUUID()}.gif`;
  await writeFile(join(gifsDir(), id), bytes);
  return id;
}

async function removeGif(id: unknown): Promise<void> {
  if (typeof id !== 'string' || !GIF_ID_PATTERN.test(id)) {
    throw new Error('Geçersiz GIF kimliği');
  }
  await unlink(join(gifsDir(), id));
}

export const gifsMod: Mod = {
  id: 'media.gifs',
  start() {
    ipcMain.handle('mods:media:gif-list', () => {
      assertEnabled();
      return listGifs();
    });
    ipcMain.handle('mods:media:gif-add', (_event, bytes: unknown) => {
      assertEnabled();
      return addGif(bytes);
    });
    ipcMain.handle('mods:media:gif-remove', (_event, id: unknown) => {
      assertEnabled();
      return removeGif(id);
    });
  },
};
