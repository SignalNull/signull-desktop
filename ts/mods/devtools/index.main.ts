// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'devtools' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { devtoolsMainMod } from './devtools.main.ts';

export const devtoolsMainMods: ReadonlyArray<Mod> = [devtoolsMainMod];
