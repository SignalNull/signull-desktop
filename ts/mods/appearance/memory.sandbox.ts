// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 187: bütçe aşılınca güvenli temizlik. Gizli pencerede ve görünür pencerede
// Chromium kaynak önbelleği boşaltılır; görünür pencerede ayrıca ekrandan iki
// ekran boyu uzaktaki mesaj görsellerinin çizimi atlanır (boyutları sabit,
// yerleşim kaymaz; yaklaşınca geri çizilir). Kesin üst sınır değildir.
import { webFrame } from 'electron';

import type { LoggerType } from '../../types/Logging.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import { computeImageBudget, setMemoryProbe } from './memory.std.ts';

const HIDDEN_GAP = 120000;
const VISIBLE_GAP = 300000;
const OFFSCREEN = 'data-studio-offscreen';

export function startMemoryTrim(log: LoggerType): void {
  let lastTrim: number | undefined;
  let trims = 0;
  const enabled = () => getModSetting<unknown>('studio.cache', false) === true;
  const wake = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.removeAttribute(OFFSCREEN);
          wake.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '200% 0px' }
  );
  function release(): void {
    wake.disconnect();
    for (const el of document.querySelectorAll(`[${OFFSCREEN}]`)) {
      el.removeAttribute(OFFSCREEN);
    }
  }
  function parkOffscreen(): void {
    const margin = innerHeight * 2;
    for (const el of document.querySelectorAll(
      `.ConversationView__timeline .module-image:not([${OFFSCREEN}])`
    )) {
      const box = el.getBoundingClientRect();
      if (box.bottom < -margin || box.top > innerHeight + margin) {
        el.setAttribute(OFFSCREEN, '');
        wake.observe(el);
      }
    }
  }
  function budget(): number {
    const mem = process.getSystemMemoryInfo();
    return computeImageBudget(mem.available ?? mem.free);
  }
  function trim(): void {
    const gap = document.hidden ? HIDDEN_GAP : VISIBLE_GAP;
    if (!enabled() || (lastTrim != null && Date.now() - lastTrim < gap)) {
      return;
    }
    try {
      if (webFrame.getResourceUsage().images.size <= budget()) return;
      if (!document.hidden) parkOffscreen();
      webFrame.clearCache();
      lastTrim = Date.now();
      trims += 1;
    } catch {
      log.warn('Görsel önbellek ölçülemedi');
    }
  }
  setMemoryProbe(async () => {
    const info = await process.getProcessMemoryInfo();
    return {
      privateKiB: info.private,
      imageBytes: webFrame.getResourceUsage().images.size,
      budgetBytes: budget(),
      trims,
      lastTrimAt: lastTrim,
    };
  });
  subscribeModSettings(() => {
    if (!enabled()) release();
  });
  document.addEventListener('visibilitychange', trim);
  setInterval(trim, 60000);
}
