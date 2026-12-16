// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'sync' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { backlogStatsMod } from './stats.main.ts';

export const syncMainMods: ReadonlyArray<Mod> = [backlogStatsMod];
