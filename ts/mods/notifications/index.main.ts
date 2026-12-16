// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'notifications' grubu: main process modları. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { notificationSoundMod } from './sound.main.ts';

export const notificationsMainMods: ReadonlyArray<Mod> = [notificationSoundMod];
