// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'privacy' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { privacyVaultMod } from './vault.main.ts';

export const privacyMainMods: ReadonlyArray<Mod> = [privacyVaultMod];
