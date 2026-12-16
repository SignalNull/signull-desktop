// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'sync' grubu: renderer modları + yan panel bölümü. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { backlogProgressMod } from './progress.sandbox.ts';
import { syncFlagsMod } from './sync.sandbox.ts';
import { syncTaskRemovalMod } from './syncTaskRemoval.dom.ts';
import './SyncSection.dom.tsx';

export const syncRendererMods: ReadonlyArray<Mod> = [
  syncFlagsMod,
  backlogProgressMod,
  syncTaskRemovalMod,
];
