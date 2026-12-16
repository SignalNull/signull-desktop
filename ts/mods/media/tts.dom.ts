// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 95: yerel TTS. Bağlam menüsü (sağ tık veya "..." düğmesi) hangi mesajdan
// açıldıysa onun metnini window.speechSynthesis ile okur; ağ kullanmaz.
import type { Mod } from '../runner.std.ts';

const MESSAGE_SELECTOR = '.module-message';
const TEXT_SELECTOR = '.module-message__text';

let lastMessage: WeakRef<Element> | undefined;

function remember(event: Event): void {
  const target = event.target instanceof Element ? event.target : null;
  const message = target?.closest(MESSAGE_SELECTOR);
  if (message) {
    lastMessage = new WeakRef(message);
  }
}

export function speakLastMessage(): void {
  const text = lastMessage
    ?.deref()
    ?.querySelector(TEXT_SELECTOR)
    ?.textContent?.trim();
  if (!text) {
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = document.documentElement.lang || navigator.language;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export const ttsMod: Mod = {
  id: 'media.tts',
  start() {
    if (!('speechSynthesis' in window)) {
      throw new Error('speechSynthesis yok');
    }
    document.addEventListener('contextmenu', remember, true);
    document.addEventListener('pointerdown', remember, true);
    document.addEventListener('keydown', remember, true);
  },
};
