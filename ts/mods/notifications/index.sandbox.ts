// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'notifications' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { getModSetting, invokeMod } from '../settings.sandbox.ts';
import { connectNotificationHooks } from './hooks.dom.ts';
import './NotificationsSection.dom.tsx';

const notificationHooksMod: Mod = {
  id: 'notifications.hooks',
  start() {
    connectNotificationHooks({
      getSetting: getModSetting,
      getSoundBytes: () =>
        invokeMod<Uint8Array<ArrayBuffer> | null>(
          'mods:notifications:sound-bytes'
        ),
    });
  },
};

export const notificationsRendererMods: ReadonlyArray<Mod> = [
  notificationHooksMod,
];
