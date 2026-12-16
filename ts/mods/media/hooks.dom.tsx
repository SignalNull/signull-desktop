// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Signal dosyalarındaki "MOD HOOK" satırlarının çağırdığı fonksiyonlar.
// Ayar kapalıyken hepsi Signal'in kendi değerini aynen döndürür.
import type { JSX } from 'react';

import { AxoMenuBuilder } from '../../axo/menus/AxoMenuBuilder.dom.tsx';
import { useModSetting } from '../registry.dom.ts';
import { getModSetting } from '../settings.sandbox.ts';
import {
  EXTENDED_PLAYBACK_RATES,
  SETTINGS,
  applyImageTarget,
  formatPlaybackRate,
  nextPlaybackRate,
  recordingConstraints,
} from './media.std.ts';
import { speakLastMessage } from './tts.dom.ts';

/** 63: PlaybackRateButton.nextPlaybackRate */
export function modNextPlaybackRate(
  current: number,
  signalRates: ReadonlyArray<number>
): number {
  const extended = getModSetting(SETTINGS.playbackRates, false);
  return nextPlaybackRate(
    extended ? EXTENDED_PLAYBACK_RATES : signalRates,
    current
  );
}

/** 63: Signal'in çevirisi olmayan hızlar (1.25x vb.) için etiket. */
export { formatPlaybackRate as modPlaybackRateLabel };

/** 62: AudioRecorder getUserMedia ses kısıtları. */
export function modRecordingConstraints(): MediaTrackConstraints {
  return recordingConstraints(getModSetting(SETTINGS.noise, 'default'));
}

/** 66: scaleImageToLevel kalite seviyesi. */
export function modImageLevel<
  T extends Readonly<{ size: number; thresholdSize: number }>,
>(level: T): T {
  return applyImageTarget(level, getModSetting(SETTINGS.imageTargetKb, null));
}

/** 95: mesaj bağlam menüsüne "Sesli oku". */
export function ModSpeakMenuItem(): JSX.Element | null {
  const [enabled] = useModSetting(SETTINGS.tts, false);
  if (!enabled || !('speechSynthesis' in window)) {
    return null;
  }
  return (
    <AxoMenuBuilder.Item symbol="speaker" onSelect={speakLastMessage}>
      Sesli oku
    </AxoMenuBuilder.Item>
  );
}
