// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- yan panel bölümü (dom) bu girişten kaydedilir

// 'organize' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { organizeMods } from './mods.dom.tsx';
import './OrganizeSection.dom.tsx';

export const organizeRendererMods: ReadonlyArray<Mod> = organizeMods;
