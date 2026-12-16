// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Mod altyapısı: her mod izole çalışır. Bir mod upstream değişikliği yüzünden
// patlarsa uygulama açılmaya devam eder, sadece o mod kapanır ve loglanır.

export type Mod = {
  readonly id: string;
  start(): void | Promise<void>;
};

export type ModLogger = {
  info(...args: ReadonlyArray<unknown>): void;
  error(...args: ReadonlyArray<unknown>): void;
};

export type ModStatus = 'ok' | 'failed' | 'disabled';

export type ModResult = {
  readonly id: string;
  readonly ok: boolean;
  readonly status: ModStatus;
  /** Sadece 'failed' için: PII'siz kısa hata özeti (bkz. summarizeModError). */
  readonly error?: string;
  readonly ms?: number;
};

export type RunModsOptions = Readonly<{
  /** Kullanıcının kapattığı modlar (ayar `core.disabled-mods`): hiç başlamaz. */
  disabled?: ReadonlySet<string>;
  /** Mod başlamadan hemen önce ve bitince (başarılı/başarısız) çağrılır. */
  onStart?: (id: string) => void;
  onSettled?: (id: string) => void;
}>;

const MAX_ERROR_SUMMARY = 160;

/**
 * Sağlık ekranı için hata özeti: sadece ilk satır, kullanıcı klasörü yolları,
 * e-posta ve uzun rakam dizileri (telefon numarası) maskelenir.
 */
export function summarizeModError(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : String(error);
  const firstLine = (message.split('\n')[0] ?? '')
    .replace(/[A-Za-z]:[\\/][^\s'"]*/g, '<yol>')
    .replace(/\/(?:home|Users)\/[^\s'"]*/g, '<yol>')
    .replace(/[^\s@'"]+@[^\s@'"]+/g, '<e-posta>')
    .replace(/\+?\d[\d\s-]{5,}\d/g, '<sayı>');
  const summary = `${name}: ${firstLine}`;
  return summary.length > MAX_ERROR_SUMMARY
    ? `${summary.slice(0, MAX_ERROR_SUMMARY - 1)}…`
    : summary;
}

export async function runMods(
  mods: ReadonlyArray<Mod>,
  log: ModLogger,
  options: RunModsOptions = {}
): Promise<ReadonlyArray<ModResult>> {
  return Promise.all(
    mods.map(async (mod): Promise<ModResult> => {
      if (options.disabled?.has(mod.id)) {
        log.info(`mod "${mod.id}" kullanıcı tarafından kapalı`);
        return { id: mod.id, ok: false, status: 'disabled' };
      }
      const startedAt = Date.now();
      options.onStart?.(mod.id);
      try {
        await mod.start();
        log.info(`mod "${mod.id}" yüklendi`);
        return {
          id: mod.id,
          ok: true,
          status: 'ok',
          ms: Date.now() - startedAt,
        };
      } catch (error) {
        log.error(
          `mod "${mod.id}" bu Signal sürümüyle uyumsuz, devre dışı:`,
          error
        );
        return {
          id: mod.id,
          ok: false,
          status: 'failed',
          error: summarizeModError(error),
          ms: Date.now() - startedAt,
        };
      } finally {
        options.onSettled?.(mod.id);
      }
    })
  );
}
