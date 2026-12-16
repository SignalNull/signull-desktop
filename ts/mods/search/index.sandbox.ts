// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- giriş dosyası .dom bölümlerini kaydeder (renderer.sandbox.ts gibi)

// 'search' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import './AdvancedSearchSection.dom.tsx';
import { findInChatMod } from './FindInChat.dom.tsx';

export const searchRendererMods: ReadonlyArray<Mod> = [findInChatMod];
