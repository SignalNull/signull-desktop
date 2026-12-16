// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 187: görsel bellek bütçesi. Ölçüm ve temizlik memory.sandbox.ts'de (Electron
// API'leri); burada yalnız saf hesap ve ayarlar ekranının okuduğu köprü var.

const MIB = 1024 * 1024;
export const MIN_BUDGET = 32 * MIB;
export const MAX_BUDGET = 256 * MIB;

/** Boş belleğin 1/16'sı, 32-256 MiB arası (bayt). */
export function computeImageBudget(availableKiB: number): number {
  const bytes = Number.isFinite(availableKiB) ? availableKiB * 64 : 0;
  return Math.max(MIN_BUDGET, Math.min(MAX_BUDGET, bytes));
}

export type MemoryReading = Readonly<{
  /** Renderer sürecinin özel belleği, KiB. */
  privateKiB: number;
  /** Chromium görsel önbelleği, bayt. */
  imageBytes: number;
  budgetBytes: number;
  trims: number;
  lastTrimAt: number | undefined;
}>;

let probe: (() => Promise<MemoryReading>) | undefined;

export function setMemoryProbe(fn: () => Promise<MemoryReading>): void {
  probe = fn;
}

export async function readMemory(): Promise<MemoryReading | undefined> {
  return probe?.();
}

export function formatMiB(bytes: number): string {
  return (bytes / MIB).toFixed(bytes < 10 * MIB ? 1 : 0) + ' MiB';
}
