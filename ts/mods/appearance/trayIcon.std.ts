// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 14. Özel tepsi ikonu: app/SystemTrayService.main.ts içindeki MOD HOOK'lar
// buradan okur. Ağır bağımlılık yok (Signal'in tepsi testleri de bunu yükler).
import type { NativeImage } from 'electron';

let customIcon: NativeImage | null = null;
const renderers = new Set<() => void>();

/** Okunmamış varken Signal'in sayılı ikonu kalır: rozet bozulmasın diye. */
export function getModTrayIcon(unreadCount: number): NativeImage | undefined {
  return unreadCount === 0 && customIcon ? customIcon : undefined;
}

export function onModTrayIconChange(render: () => void): void {
  renderers.add(render);
}

export function setModTrayIcon(icon: NativeImage | null): void {
  customIcon = icon;
  renderers.forEach(render => render());
}
