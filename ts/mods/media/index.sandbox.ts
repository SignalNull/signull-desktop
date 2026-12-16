// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- renderer.sandbox.ts bu dosyayı bekliyor; bölüm Redux/DataReader kullanıyor

// 'media' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import './MediaSection.dom.tsx';
import { exifMod } from './exif.dom.ts';
import { lightboxMod } from './lightbox.dom.ts';
import { screenshotMod } from './screenshot.dom.ts';
import { ttsMod } from './tts.dom.ts';

export const mediaRendererMods: ReadonlyArray<Mod> = [
  screenshotMod,
  ttsMod,
  lightboxMod,
  exifMod,
];
