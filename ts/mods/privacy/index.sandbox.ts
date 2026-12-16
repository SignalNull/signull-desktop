// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'privacy' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import './PrivacySection.dom.tsx';
import { privacyMod } from './privacy.sandbox.ts';

export const privacyRendererMods: ReadonlyArray<Mod> = [privacyMod];
