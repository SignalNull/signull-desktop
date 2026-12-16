// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal dosyalarındaki "MOD HOOK" satırlarının okuduğu durum. Renderer modu
// (index.sandbox.ts) ayar değişince günceller. Electron/DOM'a bağlı değil.
import { ContactNameColors } from '../../types/ContactNameColor.std.ts';
import type { ContactNameColorType } from '../../types/ContactNameColor.std.ts';

// --- 227. Otomatik oynatma yok (ts/hooks/useReducedMotion.dom.ts) ------------
// Signal'in GIF, GIF/sticker seçici ve yay animasyonları "prefers-reduced-motion"
// ile duruyor; bu bayrak aynı akışı sistem ayarından bağımsız açar.
let reducedMotion = false;
let savingPower = false;
export function setPowerSaving(next: boolean): void {
  if (next === savingPower) return;
  savingPower = next;
  motionListeners.forEach(fn => fn());
}
const motionListeners = new Set<() => void>();

export function setModReducedMotion(next: boolean): void {
  if (next === reducedMotion) {
    return;
  }
  reducedMotion = next;
  motionListeners.forEach(fn => fn());
}

// 118. Sade hareket profili Signal'in kendi animasyonlarını da susturur.
let calm = false;
export function setStudioCalm(next: boolean): void {
  if (next === calm) return;
  calm = next;
  motionListeners.forEach(fn => fn());
}

export function getModReducedMotion(): boolean {
  return reducedMotion || savingPower || calm;
}

export function subscribeModReducedMotion(fn: () => void): () => void {
  motionListeners.add(fn);
  return () => motionListeners.delete(fn);
}

// --- 10. Kişiye sabit isim rengi (ts/state/selectors/conversations.dom.ts) ----
let nameColors = false;

export function setModNameColors(next: boolean): void {
  nameColors = next;
}

/**
 * Açıksa renk, Signal'in grup içi sırasına değil kişinin ACI'sine bağlıdır:
 * aynı kişi her grupta aynı renkte. Palet Signal'in kendisi (açık/koyu tema
 * kontrastı AxoTokens.Contact'ta ayarlı). Kapalıysa undefined: Signal davranışı.
 */
export function getModContactNameColor(
  aci: string | undefined
): ContactNameColorType | undefined {
  if (!nameColors || !aci) {
    return undefined;
  }
  return ContactNameColors[hashString(aci) % ContactNameColors.length];
}

/** Basit 31 tabanlı polinom hash (32 bit): kararlı, cihazdan bağımsız. */
export function hashString(value: string): number {
  let hash = 7;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 2 ** 32;
  }
  return hash;
}

let holdSend = false;
export function shouldHoldSend(): boolean {
  return holdSend;
}
export function setHoldSend(value: boolean): void {
  holdSend = value;
}
