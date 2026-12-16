// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'devtools' grubu: renderer modları + yan panel bölümü. Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  invokeMod,
  onMod,
  subscribeModSettings,
  whenModSettingsReady,
} from '../settings.sandbox.ts';
import { setCodeBlocksEnabled, setModFlagOverrides } from './devtools.std.ts';
import './DevtoolsSection.dom.tsx';

const devtoolsRendererMod: Mod = {
  id: 'devtools-renderer',
  async start() {
    await whenModSettingsReady();

    // 98: custom.css, her zaman en sonda (tema stillerinden de sonra).
    const style = document.createElement('style');
    style.id = 'signal-mods-custom-css';
    const applyCss = async () => {
      if (!getModSetting('devtools.custom-css', false)) {
        style.remove();
        return;
      }
      const { css } = await invokeMod<{ css: string }>(
        'mods:devtools:custom-css'
      );
      style.textContent = css;
      document.head.append(style);
    };

    const sync = () => {
      const codeBlocks = getModSetting('devtools.code-blocks', false);
      setCodeBlocksEnabled(codeBlocks);
      document.body.classList.toggle('mods-code-blocks', codeBlocks);
      setModFlagOverrides(getModSetting('devtools.flag-overrides', {}));
      void applyCss();
    };
    subscribeModSettings(sync);
    onMod('mods:devtools:custom-css-changed', applyCss);
    sync();
  },
};

export const devtoolsRendererMods: ReadonlyArray<Mod> = [devtoolsRendererMod];
