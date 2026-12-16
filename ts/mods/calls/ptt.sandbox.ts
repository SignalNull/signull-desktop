// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 149: bas-konuş. Açıkken arama başlarken mikrofon kapatılır; ayarlı tuş
// basılıyken açılır, bırakınca kapanır. Sadece Signal penceresi odaktayken
// çalışır: pencere odağı kaybedince (tuş basılı olsa bile) mikrofon kapanır.
// Electron globalShortcut sadece basmayı bildirir, bırakmayı bildirmez; bu
// yüzden arka planda bas-konuş için yerel bir klavye kancası gerekir (eklenmedi).
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import {
  CALLS_SETTINGS,
  DEFAULT_PTT_KEY,
  isValidPttKey,
  stepPtt,
} from './calls.std.ts';
import type { PttInput } from './calls.std.ts';
import { getActiveCall, setMicrophone, waitForStore } from './store.dom.ts';

let held = false;
let mutedFor: string | undefined;

function enabled(): boolean {
  return getModSetting(CALLS_SETTINGS.ptt, false);
}

function currentKey(): string {
  const key = getModSetting<unknown>(CALLS_SETTINGS.pttKey, DEFAULT_PTT_KEY);
  return isValidPttKey(key) ? key : DEFAULT_PTT_KEY;
}

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement)
  );
}

function handle(input: PttInput, event?: Event): void {
  if (!enabled() || !getActiveCall()) {
    held = false;
    return;
  }
  const step = stepPtt(held, input, currentKey());
  held = step.held;
  if (step.action) {
    event?.preventDefault();
    setMicrophone(step.action === 'unmute');
  } else if (held && input.type !== 'blur') {
    // Basılı tutarken gelen tekrar olayları da başka yere gitmesin.
    event?.preventDefault();
  }
}

/** Yeni aramada (veya ayar açıldığında) mikrofonu bir kez kapat. */
function syncCall(): void {
  const call = getActiveCall();
  if (!call || !enabled()) {
    mutedFor = undefined;
    held = false;
    return;
  }
  if (mutedFor !== call.conversationId) {
    mutedFor = call.conversationId;
    if (!held) {
      setMicrophone(false);
    }
  }
}

export const pttMod: Mod = {
  id: 'calls.ptt',
  async start() {
    const store = await waitForStore();
    window.addEventListener(
      'keydown',
      event =>
        handle(
          {
            type: 'keydown',
            code: event.code,
            editable: isEditable(event.target),
          },
          event
        ),
      true
    );
    window.addEventListener(
      'keyup',
      event => handle({ type: 'keyup', code: event.code }, event),
      true
    );
    window.addEventListener('blur', () => handle({ type: 'blur' }));
    store.subscribe(syncCall);
    subscribeModSettings(syncCall);
  },
};
