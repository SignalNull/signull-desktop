// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'security' grubunun main ve renderer arasında paylaşılan tipleri, ayar
// anahtarları ve saf yardımcıları.
import type { PresentableSource } from '../../types/Calling.std.ts';
import type { LockExtraInfo } from './lock/model.std.ts';

export const AUTOLOCK_KEY = 'security.autolock-minutes';
export const AUTOLOCK_CHOICES: ReadonlyArray<number> = [0, 1, 5, 15, 30, 60];
export const PROTECTED_CHATS_KEY = 'security.protected-chats';
export const SCREENSHARE_MODE_KEY = 'security.screenshare-mode';
export const SCREENSHARE_NAME_KEY = 'security.screenshare-name';
export const PROXY_KEY = 'security.proxy-url';
export const MAX_CLEANUP_ROWS = 5000;

const MAX_PROTECTED_CHATS = 500;
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 100;

export type LockState = Readonly<{
  enabled: boolean;
  locked: boolean;
  osAuth: boolean;
  osAuthSupported: boolean;
  retryAfterMs: number;
  /** 2. tur ek bilgi (bkz. lock/model.std.ts); sır içermez. */
  extra?: LockExtraInfo;
}>;

export type UnlockResult = Readonly<{
  ok: boolean;
  error?: string;
  retryAfterMs: number;
}>;

export type ScreenShareMode = 'off' | 'screen' | 'name';

export function parseProtectedChats(value: unknown): ReadonlyArray<string> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (id): id is string =>
        typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH
    )
    .slice(0, MAX_PROTECTED_CHATS);
}

export function toggleProtectedChat(
  list: ReadonlyArray<string>,
  id: string,
  on: boolean
): ReadonlyArray<string> {
  const rest = list.filter(x => x !== id);
  return on ? [...rest, id].slice(-MAX_PROTECTED_CHATS) : rest;
}

/** 78: ayara göre ekran paylaşımı kaynağı seç; eşleşme yoksa seçici açık kalır. */
export function pickPresentingSource(
  sources: ReadonlyArray<PresentableSource>,
  mode: unknown,
  name: unknown
): PresentableSource | undefined {
  if (mode === 'screen') {
    return sources.find(source => source.isScreen);
  }
  if (mode === 'name' && typeof name === 'string') {
    const needle = name.trim().slice(0, MAX_NAME_LENGTH).toLocaleLowerCase();
    if (!needle) {
      return undefined;
    }
    return sources.find(
      source =>
        !source.isScreen && source.name.toLocaleLowerCase().includes(needle)
    );
  }
  return undefined;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString('tr-TR', {
    maximumFractionDigits: digits,
  })} ${units[unit]}`;
}
