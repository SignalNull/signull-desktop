// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 158: gerçek gürültü kapısı yapılamıyor. Arama sesi RingRTC'nin yerel ses
// modülünde (WebRTC ADM) yakalanıp işleniyor; mikrofon cihazı
// RingRTC.setAudioInputById ile seçiliyor, renderer'da örneklere erişilen bir
// MediaStream yok. JS tarafının görebildiği tek şey Signal'in 200 ms'de bir
// gönderdiği, 5 basamağa yuvarlanmış localAudioLevel değeri.
// Güvenli alternatif: mikrofon açıkken seviye uzun süre eşiğin altında kalırsa
// "Sustur" önerisi gösterilir. Otomatik açma yapılmaz (sessizken seviye 0
// geldiği için konuşmaya başladığınızı algılamak mümkün değil).
import type { Mod } from '../runner.std.ts';
import { getModSetting } from '../settings.sandbox.ts';
import {
  CALLS_SETTINGS,
  DEFAULT_GATE_THRESHOLD,
  INITIAL_GATE,
  isGateThreshold,
  stepGate,
} from './calls.std.ts';
import type { GateState } from './calls.std.ts';
import { getActiveCall, setMicrophone, waitForStore } from './store.dom.ts';

const TICK_MS = 500;

let state: GateState = INITIAL_GATE;
let prompt: HTMLElement | undefined;

function threshold(): number {
  const value = getModSetting<unknown>(
    CALLS_SETTINGS.gateThreshold,
    DEFAULT_GATE_THRESHOLD
  );
  return isGateThreshold(value) ? value : DEFAULT_GATE_THRESHOLD;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ModsCallsGate__Button';
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}

function hidePrompt(): void {
  prompt?.remove();
  prompt = undefined;
}

function showPrompt(): void {
  if (prompt) {
    return;
  }
  const el = document.createElement('div');
  el.className = 'ModsCallsGate';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-label', 'Sessizlik önerisi');
  const text = document.createElement('p');
  text.className = 'ModsCallsGate__Text';
  text.textContent =
    'Bir süredir konuşmuyorsunuz; mikrofon sadece arka plan sesini iletiyor. Susturulsun mu?';
  el.append(
    text,
    button('Sustur', () => {
      setMicrophone(false);
      hidePrompt();
    }),
    button('Şimdi değil', () => {
      state = { ...state, dismissed: true };
      hidePrompt();
    })
  );
  document.body.append(el);
  prompt = el;
}

function tick(): void {
  const call = getActiveCall();
  if (!call || !getModSetting(CALLS_SETTINGS.gate, false)) {
    state = INITIAL_GATE;
    hidePrompt();
    return;
  }
  const next = stepGate(
    state,
    { now: Date.now(), level: call.level, micOn: call.micOn },
    threshold()
  );
  state = { quietSince: next.quietSince, dismissed: next.dismissed };
  if (next.show) {
    showPrompt();
  } else {
    hidePrompt();
  }
}

export const gateMod: Mod = {
  id: 'calls.gate',
  async start() {
    await waitForStore();
    setInterval(tick, TICK_MS);
  },
};
