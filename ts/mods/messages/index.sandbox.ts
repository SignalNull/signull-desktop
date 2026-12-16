// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'messages' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import { flyMessage } from '../appearance/studio.dom.tsx';
import type { Store } from 'redux';

import { createLogger } from '../../logging/log.std.ts';
import type { StateType } from '../../state/reducer.preload.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  subscribeModSettings,
  whenModSettingsReady,
} from '../settings.sandbox.ts';
import { launchConfetti } from './confetti.dom.ts';
import './MessagesSection.dom.tsx';
import {
  getMessagesPrefs,
  readMessagesPrefs,
  setMessagesPrefs,
} from './prefs.std.ts';

const log = createLogger('mods:messages');

const prefsMod: Mod = {
  id: 'messages-prefs',
  async start() {
    await whenModSettingsReady();
    const sync = () =>
      setMessagesPrefs(readMessagesPrefs(key => getModSetting(key, undefined)));
    subscribeModSettings(sync);
    sync();
  },
};

function motionAllowed(): boolean {
  return (
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !getModSetting('appearance.no-anim', false)
  );
}

// 246: Signal başarılı her gönderimde composer.sendCounter'ı artırır; ona
// bakarak Signal koduna kanca atmadan gönderimi yakalarız.

const confettiMod: Mod = {
  id: 'messages-confetti',
  async start() {
    await whenModSettingsReady();
    const seen = new Map<string, number>();
    const check = (store: Store<StateType>) => {
      const { conversations } = store.getState().composer;
      let sent = false;
      for (const [id, state] of Object.entries(conversations)) {
        const previous = seen.get(id);
        if (previous !== undefined && state.sendCounter > previous) {
          sent = true;
        }
        seen.set(id, state.sendCounter);
      }
      if (sent) flyMessage();
      if (sent && getMessagesPrefs().confetti && motionAllowed()) {
        launchConfetti();
      }
    };
    // Redux mağazası modlardan sonra kurulur; hazır olunca izle.
    const waitForStore = setInterval(() => {
      const store = window.reduxStore as Store<StateType> | undefined;
      if (store) {
        clearInterval(waitForStore);
        if (!store.getState().composer?.conversations) {
          // Redux aboneliğinde fırlatmak dispatch'i bozar; burada bırak.
          log.error('composer.conversations yok, konfeti devre dışı');
          return;
        }
        check(store);
        store.subscribe(() => check(store));
      }
    }, 500);
  },
};

export const messagesRendererMods: ReadonlyArray<Mod> = [prefsMod, confettiMod];
