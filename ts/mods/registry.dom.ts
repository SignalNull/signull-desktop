// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panele (ModsDrawer) ayar bölümü ekleme noktası. Her mod renderer
// tarafında bir kez registerModSection çağırır; panel onu satır olarak listeler,
// tıklanınca render() içeriğini Signal'in AxoDialog'unda açar.
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import type { AxoSymbol } from '../axo/AxoSymbol.dom.tsx';
import type { SettingChange } from './core/core.std.ts';
import {
  getModSetting,
  getSettingsHistory,
  setModSetting,
  subscribeModSettings,
  subscribeSettingsHistory,
} from './settings.sandbox.ts';

/** "Deneysel özellikler" bölümünde toplanan aç/kapat ayarı (boolean). */
export type ExperimentalSetting = Readonly<{
  /** Ayar anahtarı, ör. `media.waveform`. Varsayılan kapalı (false). */
  key: string;
  label: string;
  hint?: string;
}>;

export type ModSection = Readonly<{
  id: string;
  title: string;
  icon: AxoSymbol.Name;
  /** Küçük olan üstte. Çekirdek bölümler 0-99, modlar 100+. */
  order: number;
  render: () => ReactNode;
  /** İsteğe bağlı: bu bölümün deneysel ayarları (243), tek yerde de listelenir. */
  experimental?: ReadonlyArray<ExperimentalSetting>;
  /**
   * İsteğe bağlı: canlı uygulanamayan, yeniden başlatınca geçerli olan ayar
   * anahtarları. Tam anahtar ya da `*` ile biten önek (ör. `privacy.lock-*`).
   * Ayarlar sayfası bunları "yeniden başlatma gerekir" diye işaretler.
   */
  requiresRestart?: ReadonlyArray<string>;
}>;

let sections: ReadonlyArray<ModSection> = [];
const listeners = new Set<() => void>();

export function registerModSection(section: ModSection): void {
  sections = [...sections.filter(s => s.id !== section.id), section].sort(
    (a, b) => a.order - b.order
  );
  listeners.forEach(fn => fn());
}

export function useModSections(): ReadonlyArray<ModSection> {
  return useSyncExternalStore(
    fn => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => sections
  );
}

let closeSection: (() => void) | undefined;

/** ModsDrawer kendini bağlar; bölümler işi bitince paneli kapatmak için çağırır. */
export function setModSectionCloser(fn: (() => void) | undefined): void {
  closeSection = fn;
}

export function closeModSection(): void {
  closeSection?.();
}

let openSection: ((id: string) => void) | undefined;
let pendingOpen: string | undefined;

/** ModsDrawer kendini bağlar; bağlanınca bekleyen açma isteğini işler. */
export function setModSectionOpener(
  fn: ((id: string) => void) | undefined
): void {
  openSection = fn;
  if (fn && pendingOpen) {
    fn(pendingOpen);
    pendingOpen = undefined;
  }
}

/** Bir bölümü programla aç (ör. güncelleme sonrası sağlık raporu). */
export function openModSection(id: string): void {
  if (openSection) {
    openSection(id);
  } else {
    pendingOpen = id;
  }
}

/** Mod ayarını oku + değiştir; tüm pencerelerde senkron kalır. */
export function useModSetting<T>(
  key: string,
  fallback: T
): [T, (value: T) => Promise<void>] {
  const value = useSyncExternalStore(subscribeModSettings, () =>
    getModSetting(key, fallback)
  );
  return [value, next => setModSetting(key, next)];
}

/** Ayarlar sayfasında yapılan, geri alınabilir değişiklikler (oturum içi). */
export function useModSettingsHistory(): ReadonlyArray<SettingChange> {
  return useSyncExternalStore(subscribeSettingsHistory, getSettingsHistory);
}
