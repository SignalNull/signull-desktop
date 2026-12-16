// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Resmi Signal'in güncelleme manifestinden (latest.yml) kararlı sürümü okur.

const VERSION_LINE = /^version:\s*['"]?(\d+)\.(\d+)\.(\d+)['"]?\s*$/m;
const PLAIN_VERSION = /^(\d+)\.(\d+)\.(\d+)/;

type Triple = readonly [number, number, number];

function toTriple(match: RegExpMatchArray | null): Triple | undefined {
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** latest.yml'deki `version: 8.39.0` satırı; beta/alpha ve bozuk metin => undefined. */
export function parseLatestYmlVersion(text: string): string | undefined {
  const triple = toTriple(text.match(VERSION_LINE));
  return triple ? triple.join('.') : undefined;
}

/** `candidate`, `current`'tan yeni mi? (`8.38.0-beta.1` gibi ekler yok sayılır) */
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = toTriple(candidate.match(PLAIN_VERSION));
  const b = toTriple(current.match(PLAIN_VERSION));
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) {
      return (a[i] ?? 0) > (b[i] ?? 0);
    }
  }
  return false;
}

export type UpdateState = Readonly<{
  current: string;
  latest?: string;
  available: boolean;
  canRun: boolean;
}>;
