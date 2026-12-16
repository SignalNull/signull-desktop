// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'calls' grubu: ayar anahtarları ve bas-konuş (149) / sessizlik önerisi (158)
// için saf durum makineleri. DOM tarafı: ptt.sandbox.ts, gate.sandbox.ts.

export const CALLS_SETTINGS = {
  stats: 'calls.stats',
  ptt: 'calls.ptt',
  pttKey: 'calls.ptt-key',
  gate: 'calls.gate',
  gateThreshold: 'calls.gate-threshold',
} as const;

// --- 149: bas-konuş ---

export const DEFAULT_PTT_KEY = 'F8';

// Signal ve tarayıcı kısayollarıyla çakışanlar ve tek başına değiştirici tuşlar.
const RESERVED_KEYS = new Set([
  'Escape',
  'Tab',
  'Enter',
  'NumpadEnter',
  'Backspace',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

/** KeyboardEvent.code değeri, ör. "F8", "KeyV", "Backquote". */
export function isValidPttKey(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    /^[A-Za-z][A-Za-z0-9]{0,31}$/.test(code) &&
    !RESERVED_KEYS.has(code)
  );
}

export function pttKeyLabel(code: string): string {
  const match = /^(?:Key|Digit)([A-Z0-9])$/.exec(code);
  if (match?.[1]) {
    return match[1];
  }
  if (code === 'Space') {
    return 'Boşluk';
  }
  return code;
}

export type PttInput = Readonly<
  | { type: 'keydown'; code: string; editable: boolean }
  | { type: 'keyup'; code: string }
  | { type: 'blur' }
>;

export type PttStep = Readonly<{
  held: boolean;
  action: 'unmute' | 'mute' | null;
}>;

/**
 * Tuş basılıyken mikrofon açık, bırakınca/pencere odağı gidince kapalı.
 * Yazı alanındayken basılan tuş yok sayılır (metne karakter yazılır).
 */
export function stepPtt(held: boolean, input: PttInput, key: string): PttStep {
  if (input.type === 'blur') {
    return held ? { held: false, action: 'mute' } : { held, action: null };
  }
  if (input.code !== key) {
    return { held, action: null };
  }
  if (input.type === 'keydown') {
    if (held || input.editable) {
      return { held, action: null };
    }
    return { held: true, action: 'unmute' };
  }
  return held ? { held: false, action: 'mute' } : { held, action: null };
}

// --- 158: gürültü kapısı yerine sessizlik önerisi ---

/** Signal'in localAudioLevel değerleri 0, 0.25, 0.5, 0.75, 1'e yuvarlanır. */
export const GATE_THRESHOLDS = [0.25, 0.5, 0.75] as const;
export type GateThreshold = (typeof GATE_THRESHOLDS)[number];
export const DEFAULT_GATE_THRESHOLD: GateThreshold = 0.5;
export const GATE_HOLD_MS = 10_000;

export function isGateThreshold(value: unknown): value is GateThreshold {
  return GATE_THRESHOLDS.some(t => t === value);
}

export type GateState = Readonly<{
  quietSince: number | null;
  dismissed: boolean;
}>;

export const INITIAL_GATE: GateState = { quietSince: null, dismissed: false };

export type GateSample = Readonly<{
  now: number;
  level: number;
  micOn: boolean;
}>;

export function stepGate(
  state: GateState,
  sample: GateSample,
  threshold: number,
  holdMs = GATE_HOLD_MS
): GateState & { show: boolean } {
  if (!sample.micOn || sample.level >= threshold) {
    // Konuşma (veya eşiğin üstünde ses) öneriyi ve "kapat" kararını sıfırlar.
    return { ...INITIAL_GATE, show: false };
  }
  const quietSince = state.quietSince ?? sample.now;
  return {
    quietSince,
    dismissed: state.dismissed,
    show: !state.dismissed && sample.now - quietSince >= holdMs,
  };
}
