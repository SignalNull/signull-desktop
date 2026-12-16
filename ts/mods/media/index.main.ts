// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'media' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { captureMod } from './capture.main.ts';
import { folderMod } from './folder.main.ts';
import { gifsMod } from './gifs.main.ts';

export const mediaMainMods: ReadonlyArray<Mod> = [
  captureMod,
  folderMod,
  gifsMod,
];
