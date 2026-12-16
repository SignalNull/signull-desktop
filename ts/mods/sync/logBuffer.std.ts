// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer log satırlarını backlog sırasında toplu yazar. Ölçüm: Signal'in
// renderer log hedefi senkron (pino.destination sync: true); backlog'da zarf
// başına ~17 satır = her satır için ayrı writeSync, bench profilinde renderer
// CPU'nun ~%14'ü. Sadece log dosyasına yazma zamanlaması değişir: satırlar
// aynı sırayla, en geç FLUSH_MS sonra yazılır. Bedeli: renderer çökerse son
// FLUSH_MS'lik log satırları kaybolabilir (mesajlar değil). Varsayılan kapalı.
import { shouldBufferLogs } from './backlog.std.ts';

export const FLUSH_MS = 250;
export const MAX_BUFFER_CHARS = 64 * 1024;

export type LogStream = { write(msg: string): unknown };

export function createBufferedLogStream(
  stream: LogStream,
  shouldBuffer: () => boolean,
  schedule: (fn: () => void, ms: number) => unknown = setTimeout
): { write(msg: string): void; flush(): void } {
  let pending = new Array<string>();
  let pendingChars = 0;
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    if (pending.length === 0) {
      return;
    }
    const chunk = pending.join('');
    pending = [];
    pendingChars = 0;
    stream.write(chunk);
  };

  return {
    write(msg: string) {
      if (!shouldBuffer()) {
        flush();
        stream.write(msg);
        return;
      }
      pending.push(msg);
      pendingChars += msg.length;
      if (pendingChars >= MAX_BUFFER_CHARS) {
        flush();
      } else if (!scheduled) {
        scheduled = true;
        schedule(flush, FLUSH_MS);
      }
    },
    flush,
  };
}

let current: { flush(): void } | undefined;

/** set_up_renderer_logging.preload.ts kancası. */
export function modWrapLogStream(stream: LogStream): {
  write(msg: string): void;
} {
  const buffered = createBufferedLogStream(stream, shouldBufferLogs);
  current = buffered;
  return buffered;
}

/** Pencere kapanırken (sync.sandbox.ts) bekleyen satırları yaz. */
export function flushModLogBuffer(): void {
  current?.flush();
}
