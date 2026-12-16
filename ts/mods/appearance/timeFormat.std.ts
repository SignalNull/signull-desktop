// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Zaman damgası biçimi: Signal'in formatTimestamp.dom.ts dosyasındaki iki MOD HOOK
// buradaki fonksiyonları çağırır. Durum renderer modundan (index.sandbox.ts)
// ayarla güncellenir; bu dosya electron'a bağlı değil, Signal testlerini etkilemez.
import { HourCyclePreference } from '../../types/I18N.std.ts';
import { DAY } from '../../util/durations/index.std.ts';
import type { HourCycle } from './prefs.std.ts';

let hourCycle: HourCycle = 'system';
let relative = false;

export function setModTimeFormat(next: {
  hourCycle: HourCycle;
  relativeTime: boolean;
}): void {
  hourCycle = next.hourCycle;
  relative = next.relativeTime;
}

/** undefined: Signal'in kendi tercihi (sistem/dil ayarı) geçerli. */
export function getModHourCyclePreference(): HourCyclePreference | undefined {
  if (hourCycle === '12') {
    return HourCyclePreference.Prefer12;
  }
  if (hourCycle === '24') {
    return HourCyclePreference.Prefer24;
  }
  return undefined;
}

/**
 * Göreli mod açıksa son 24 saatteki mesajlar "x saat önce" gösterilir
 * (1 saatten yenisini Signal zaten "x dk önce" gösteriyor). Daha eskiler saat.
 */
export function isModRelativeTime(diff: number): boolean {
  return relative && diff < DAY;
}
