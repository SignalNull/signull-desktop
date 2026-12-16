// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// storage.preload.ts, Signal'in SQL istemcisine bağlı olduğu için mod
// dosyalarıyla birlikte (preload'ın en başında) yüklenemiyor; start.preload.ts'teki
// MOD HOOK onu sonra yükler ve fonksiyonlarını buraya kaydeder.
import type { StorageApi } from './storage.preload.ts';

let api: StorageApi | undefined;

export function setStorageApi(value: StorageApi): void {
  api = value;
}

export function getStorageApi(): StorageApi {
  if (!api) {
    throw new Error('Depolama araçları yüklenmedi');
  }
  return api;
}
