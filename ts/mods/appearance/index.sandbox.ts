// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'appearance' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Store } from 'redux';

import { createLogger } from '../../logging/log.std.ts';
import type { StateType } from '../../state/reducer.preload.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  invokeMod,
  subscribeModSettings,
  whenModSettingsReady,
} from '../settings.sandbox.ts';
import './AppearanceSection.dom.tsx';
import './layout.dom.tsx';
import { layoutMod } from './layout/apply.dom.ts';
import { setModNameColors, setModReducedMotion } from './hooks.std.ts';
import {
  buildAttributes,
  buildCss,
  isShoulderActive,
  readPrefs,
} from './prefs.std.ts';
import type { AppearancePrefs } from './prefs.std.ts';
import { setModTimeFormat } from './timeFormat.std.ts';

const log = createLogger('mods:appearance');

const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const appearanceMod: Mod = {
  id: 'appearance',
  async start() {
    await whenModSettingsReady();
    const root = document.documentElement;
    const style = document.createElement('style');
    style.id = 'signal-mods-appearance';

    let prefs: AppearancePrefs = readPrefs(key =>
      getModSetting(key, undefined)
    );
    let backgroundFile: string | null = null;
    let backgroundUrl: string | null = null;

    const loadBackground = async () => {
      if (prefs.backgroundFile === backgroundFile) {
        return;
      }
      backgroundFile = prefs.backgroundFile;
      if (backgroundUrl) {
        URL.revokeObjectURL(backgroundUrl);
        backgroundUrl = null;
      }
      if (!backgroundFile) {
        return;
      }
      const result = await invokeMod<{
        mime: string;
        bytes: Uint8Array<ArrayBuffer>;
      } | null>('mods:appearance:read-background');
      if (result && ALLOWED_MIMES.has(result.mime)) {
        backgroundUrl = URL.createObjectURL(
          new Blob([result.bytes], { type: result.mime })
        );
      }
    };

    const updateShoulder = () => {
      const store = window.reduxStore as Store<StateType> | undefined;
      const selected = store
        ? getSelectedConversationId(store.getState())
        : undefined;
      root.toggleAttribute(
        'data-mods-shoulder-open',
        isShoulderActive(prefs, selected)
      );
    };

    const apply = async () => {
      prefs = readPrefs(key => getModSetting(key, undefined));
      setModTimeFormat(prefs);
      // 227: sıfır animasyon, GIF/sticker otomatik oynatmayı da durdurur.
      setModReducedMotion(prefs.noAnim);
      setModNameColors(prefs.nameColors);
      await loadBackground();
      for (const [name, value] of Object.entries(buildAttributes(prefs))) {
        if (value == null) {
          root.removeAttribute(name);
        } else {
          root.setAttribute(name, value);
        }
      }
      style.textContent = buildCss(prefs, backgroundUrl);
      // Tema stilinden sonra kalsın.
      document.head.append(style);
      updateShoulder();
    };

    subscribeModSettings(async () => {
      try {
        await apply();
      } catch (error) {
        log.error('görünüm uygulanamadı', error);
      }
    });

    // Redux mağazası modlardan sonra kurulur; hazır olunca seçili sohbeti izle.
    const waitForStore = setInterval(() => {
      const store = window.reduxStore as Store<StateType> | undefined;
      if (store) {
        clearInterval(waitForStore);
        store.subscribe(updateShoulder);
        updateShoulder();
      }
    }, 500);

    await apply();
  },
};

export const appearanceRendererMods: ReadonlyArray<Mod> = [
  appearanceMod,
  layoutMod,
];
