// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Açılış backlog'u sırasında Signal'in kancalardan sorduğu kararlar. Durum
// sync.sandbox.ts tarafından doldurulur (ayarlar + Redux), burada IPC yok.
//
// Ölçüm (ts/test-mock/mods/sync/backlog_bench.node.ts): MessageReceiver
// zarfları çözüp 'empty' yayınladıktan sonra uygulama tarafı olay kuyruğu
// saniyelerce daha sürüyor. Signal sohbet listesi Redux güncellemelerini
// sadece 'empty'ye kadar 250 ms'de birleştiriyor; sonrasında her değişiklik
// ayrı render (bench: ~530 conversationsUpdated, renderer CPU'nun ~%27'si).

export const BACKLOG_REDUX_DELAY_MS = 250;

export type SyncFlags = Readonly<{
  coalesceUi: boolean;
  batchLogs: boolean;
  batchTaskRemoval: boolean;
}>;

// Ayarlar yüklenmeden önceki varsayılanlar (SyncSection ile aynı).
let flags: SyncFlags = {
  coalesceUi: true,
  batchLogs: false,
  batchTaskRemoval: false,
};
let backlogProbe: () => boolean = () => false;

export function setSyncFlags(next: SyncFlags): void {
  flags = next;
}

export function getSyncFlags(): SyncFlags {
  return flags;
}

/** sync.sandbox.ts bağlar: Redux app.hasInitialLoadCompleted === false. */
export function registerBacklogProbe(probe: () => boolean): void {
  backlogProbe = probe;
}

export function isBacklogActive(): boolean {
  return backlogProbe();
}

/**
 * ConversationController'ın Redux gecikmesi (background.preload.ts kancası).
 * Signal'in değeri 250 ms'den küçükse (MessageReceiver boşaldı) backlog
 * bitene kadar 250 ms'de birleştirmeyi sürdürür. Sadece sohbet listesinin
 * görüntülenme zamanı değişir; veri, sıra ve kalıcı kayıt aynı.
 */
export function modBacklogReduxDelay(signalDelay: number): number {
  if (
    signalDelay < BACKLOG_REDUX_DELAY_MS &&
    flags.coalesceUi &&
    isBacklogActive()
  ) {
    return BACKLOG_REDUX_DELAY_MS;
  }
  return signalDelay;
}

export function shouldBufferLogs(): boolean {
  return flags.batchLogs && isBacklogActive();
}

let activeDownloads = 0;
let onCount: ((count: number) => void) | undefined;
export function observeDownloads(fn: (count: number) => void): void {
  onCount = fn;
  fn(activeDownloads);
}
export async function countDownload<T>(run: () => Promise<T>): Promise<T> {
  activeDownloads += 1;
  queueMicrotask(() => onCount?.(activeDownloads));
  try {
    return await run();
  } finally {
    activeDownloads -= 1;
    queueMicrotask(() => onCount?.(activeDownloads));
  }
}
