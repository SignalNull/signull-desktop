// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Redux durumunu izleyen renderer modları:
// - 68: korumalı sohbet açıkken pencereye içerik koruması iste.
// - 78: ekran paylaşımı seçicisi açılınca varsayılan kaynağı otomatik seç.
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import type { PresentableSource } from '../../types/Calling.std.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  sendMod,
  subscribeModSettings,
} from '../settings.sandbox.ts';
import {
  PROTECTED_CHATS_KEY,
  SCREENSHARE_MODE_KEY,
  SCREENSHARE_NAME_KEY,
  parseProtectedChats,
  pickPresentingSource,
} from './types.std.ts';

const REDUX_WAIT_MS = 250;

/** Signal'in Redux store'u açılışta geç kuruluyor; hazır olana kadar bekle. */
export async function whenReduxReady(): Promise<void> {
  while (window.reduxStore == null || window.reduxActions == null) {
    // oxlint-disable-next-line no-await-in-loop
    await new Promise(resolve => setTimeout(resolve, REDUX_WAIT_MS));
  }
}

export const chatProtectionMod: Mod = {
  id: 'security-chat-protection-watch',
  async start() {
    await whenReduxReady();
    let current = false;
    const update = () => {
      const selected = getSelectedConversationId(window.reduxStore.getState());
      const protectedIds = parseProtectedChats(
        getModSetting<unknown>(PROTECTED_CHATS_KEY, [])
      );
      const next = selected != null && protectedIds.includes(selected);
      if (next !== current) {
        current = next;
        sendMod('mods:security:content-protection', next);
      }
    };
    window.reduxStore.subscribe(update);
    subscribeModSettings(update);
    update();
  },
};

export const screenShareMod: Mod = {
  id: 'security-screenshare-default',
  async start() {
    await whenReduxReady();
    let handled: ReadonlyArray<PresentableSource> | undefined;
    window.reduxStore.subscribe(() => {
      const active = window.reduxStore.getState().calling.activeCallState;
      const sources =
        active != null && 'presentingSourcesAvailable' in active
          ? active.presentingSourcesAvailable
          : undefined;
      if (sources == null || sources === handled) {
        return;
      }
      handled = sources;
      const pick = pickPresentingSource(
        sources,
        getModSetting<unknown>(SCREENSHARE_MODE_KEY, 'off'),
        getModSetting<unknown>(SCREENSHARE_NAME_KEY, '')
      );
      if (pick) {
        // Seçici açıkken aynı tick'te dispatch etme; reducer'ın bitmesini bekle.
        setTimeout(
          () => window.reduxActions.calling.selectPresentingSource(pick.id),
          0
        );
      }
    });
  },
};
