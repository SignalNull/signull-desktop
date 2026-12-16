// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- Signal ana penceresi, settings.sandbox köprüsü

// 11/12 (renderer): gerçek ölçüm. Olay döngüsü gecikmesi (zamanlayıcı kayması),
// uzun görevler (PerformanceObserver 'longtask'), kare düşüşü (kısa rAF
// örneklemesi), JS yığını (performance.memory) ve main'den pil durumu.
// Ölçüm sadece "Uyarlanabilir" modda veya panel açıkken çalışır.
import { useSyncExternalStore } from 'react';

import { invokeMod, onMod } from '../../settings.sandbox.ts';
import { isStrained, percentile } from './model.std.ts';
import type { PowerSample } from './model.std.ts';

export type PowerState = Readonly<{
  onBattery: boolean;
  strained: boolean;
  sample: PowerSample | undefined;
  measuring: boolean;
}>;

const WINDOW_MS = 10_000;
const TICK_MS = 200;

let state: PowerState = {
  onBattery: false,
  strained: false,
  sample: undefined,
  measuring: false,
};
const listeners = new Set<() => void>();
function set(patch: Partial<PowerState>): void {
  state = { ...state, ...patch };
  listeners.forEach(fn => fn());
}
export function getPowerState(): PowerState {
  return state;
}
export function subscribePower(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function usePowerState(): PowerState {
  return useSyncExternalStore(subscribePower, getPowerState);
}

let batteryStarted = false;
export function watchBattery(): void {
  if (batteryStarted) return;
  batteryStarted = true;
  onMod('mods:appearance:power', onBattery => {
    set({ onBattery: onBattery === true });
  });
  void (async () => {
    try {
      set({
        onBattery: await invokeMod<boolean>('mods:appearance:power-state'),
      });
    } catch {
      // Pil bilgisi yoksa prizde varsay.
    }
  })();
}

type Memory = { usedJSHeapSize: number; jsHeapSizeLimit: number };

function heapRatio(): number {
  const memory = (performance as unknown as { memory?: Memory }).memory;
  return memory && memory.jsHeapSizeLimit > 0
    ? memory.usedJSHeapSize / memory.jsHeapSizeLimit
    : 0;
}

/** ~1 sn rAF örneklemesi: 25 ms'den uzun kare oranı. Gizli pencerede 0. */
function sampleFrames(): Promise<number> {
  if (document.hidden) return Promise.resolve(0);
  return new Promise(resolve => {
    let last = performance.now();
    let frames = 0;
    let slow = 0;
    const end = last + 1000;
    const step = (now: number) => {
      frames += 1;
      if (now - last > 25) slow += 1;
      last = now;
      if (now < end) requestAnimationFrame(step);
      else resolve(frames ? slow / frames : 0);
    };
    requestAnimationFrame(step);
  });
}

let users = 0;
let stop: (() => void) | undefined;

function startMonitor(): () => void {
  let lags: Array<number> = [];
  let longTaskMs = 0;
  let expected = performance.now() + TICK_MS;
  let strainedRuns = 0;
  let calmRuns = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    lags.push(Math.max(0, now - expected));
    expected = now + TICK_MS;
  }, TICK_MS);
  let observer: PerformanceObserver | undefined;
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) longTaskMs += entry.duration;
    });
    observer.observe({ type: 'longtask' });
  }
  const evaluate = setInterval(async () => {
    const sample: PowerSample = {
      lagP95: Math.round(percentile(lags, 0.95)),
      longTaskMs: Math.round(longTaskMs),
      dropRatio: Math.round((await sampleFrames()) * 100) / 100,
      heapRatio: Math.round(heapRatio() * 100) / 100,
    };
    lags = [];
    longTaskMs = 0;
    // Tek sıçrama modu değiştirmesin: 2 zorlu pencere girer, 3 sakin çıkar.
    if (isStrained(sample, state.strained)) {
      strainedRuns += 1;
      calmRuns = 0;
    } else {
      calmRuns += 1;
      strainedRuns = 0;
    }
    const strained = state.strained ? calmRuns < 3 : strainedRuns >= 2;
    set({ sample, strained });
  }, WINDOW_MS);
  set({ measuring: true });
  return () => {
    clearInterval(tick);
    clearInterval(evaluate);
    observer?.disconnect();
    set({ measuring: false, strained: false });
  };
}

/** Ölçümü başlatır; son kullanan bırakınca durur. */
export function acquireMonitor(): () => void {
  users += 1;
  if (users === 1) stop = startMonitor();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users -= 1;
    if (users === 0) {
      stop?.();
      stop = undefined;
    }
  };
}

export type Benchmark = Readonly<{
  rendererCpu: number;
  gpuCpu: number;
  animations: number;
  lagP95: number;
  longTaskMs: number;
}>;

/** "Ölç" düğmesi: 3 sn boyunca gerçek CPU (main) + çalışan animasyon sayısı. */
export async function benchmark(ms = 3000): Promise<Benchmark> {
  const lags: Array<number> = [];
  let longTaskMs = 0;
  let expected = performance.now() + 100;
  const tick = setInterval(() => {
    const now = performance.now();
    lags.push(Math.max(0, now - expected));
    expected = now + 100;
  }, 100);
  const observer = PerformanceObserver.supportedEntryTypes.includes('longtask')
    ? new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longTaskMs += entry.duration;
      })
    : undefined;
  observer?.observe({ type: 'longtask' });
  try {
    const cpu = await invokeMod<{ renderer: number; gpu: number }>(
      'mods:appearance:cpu',
      ms
    );
    return {
      rendererCpu: cpu.renderer,
      gpuCpu: cpu.gpu,
      animations: document
        .getAnimations()
        .filter(a => a.playState === 'running').length,
      lagP95: Math.round(percentile(lags, 0.95)),
      longTaskMs: Math.round(longTaskMs),
    };
  } finally {
    clearInterval(tick);
    observer?.disconnect();
  }
}
