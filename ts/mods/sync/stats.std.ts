// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

export const SYNC_LAST_BACKLOG_KEY = 'sync.last-backlog';

export type BacklogStats = Readonly<{
  /** Açılışta işlenen zarf sayısı (MessageReceiver processedCount). */
  count: number;
  /** Uygulama başlangıcından "yüklendi"ye kadar geçen süre (ms). */
  totalMs: number;
  /** Bunun mesaj işleme kısmı: ön yükleme ve bağlanma hariç (ms). */
  processingMs: number;
  at: number;
}>;

function finiteNonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

/** Signal'in 'signal-app-loaded' yükünü doğrular (renderer'dan gelir). */
export function parseAppLoadedInfo(
  info: unknown,
  uptimeMs: number,
  now: number
): BacklogStats | undefined {
  if (info == null || typeof info !== 'object') {
    return undefined;
  }
  const record = info as Record<string, unknown>;
  const count = finiteNonNegative(record.processedCount);
  if (count === undefined) {
    return undefined;
  }
  const preload = finiteNonNegative(record.preloadTime) ?? 0;
  const connect = finiteNonNegative(record.connectTime) ?? 0;
  return {
    count: Math.round(count),
    totalMs: uptimeMs,
    processingMs: Math.max(0, Math.round(uptimeMs - preload - connect)),
    at: now,
  };
}

export function isBacklogStats(value: unknown): value is BacklogStats {
  if (value == null || typeof value !== 'object') {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    finiteNonNegative(v.count) !== undefined &&
    finiteNonNegative(v.totalMs) !== undefined &&
    finiteNonNegative(v.processingMs) !== undefined &&
    finiteNonNegative(v.at) !== undefined
  );
}

export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(1).replace('.', ',')} sn`;
  }
  const minutes = Math.floor(seconds / 60);
  return `${minutes} dk ${Math.round(seconds - minutes * 60)} sn`;
}

/** İlerleme göstergesi metni: işlenen en son zarfın yaşı. */
export function formatBacklogAge(
  envelopeTimestamp: number | undefined,
  now: number
): string {
  if (envelopeTimestamp == null) {
    return 'Mesajlar alınıyor…';
  }
  const minutes = Math.floor(Math.max(0, now - envelopeTimestamp) / 60_000);
  if (minutes < 1) {
    return 'Mesajlar işleniyor: son mesajlar';
  }
  if (minutes < 60) {
    return `Mesajlar işleniyor: ${minutes} dk önceki mesajlar`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Mesajlar işleniyor: ${hours} sa önceki mesajlar`;
  }
  return `Mesajlar işleniyor: ${Math.floor(hours / 24)} gün önceki mesajlar`;
}
