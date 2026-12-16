// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'groups' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import { connectGroupsHooks } from './hooks.dom.tsx';
import './GroupsSection.dom.tsx';

const groupsHooksMod: Mod = {
  id: 'groups.hooks',
  start() {
    connectGroupsHooks({
      getSetting: getModSetting,
      subscribe: subscribeModSettings,
    });
  },
};

export const groupsRendererMods: ReadonlyArray<Mod> = [groupsHooksMod];
