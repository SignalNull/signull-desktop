// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'calls' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import './CallsSection.dom.tsx';
import { gateMod } from './gate.sandbox.ts';
import { pttMod } from './ptt.sandbox.ts';

export const callsRendererMods: ReadonlyArray<Mod> = [pttMod, gateMod];
