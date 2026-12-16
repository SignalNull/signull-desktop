// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'chatlist' grubu: renderer modları + yan panel bölümleri (import ederek kaydet).
// Bkz. ts/mods/AGENTS.md
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import './ChatlistSection.dom.tsx';
import { historyMod } from './history.dom.ts';
import { SETTING, parseTagMap, parseTags, tagStripeCss } from './model.std.ts';

// 7: kenar çubuğunu otomatik gizleme sadece body sınıfı; davranış _chatlist.scss'te.
// 13: etiket şeritleri, sohbet id'sine göre üretilen bir <style>.
const appearanceMod: Mod = {
  id: 'chatlist-appearance',
  start() {
    const style = document.createElement('style');
    style.id = 'signal-mods-chatlist-tags';
    document.head.append(style);
    const apply = () => {
      document.body.classList.toggle(
        'mods-chatlist-autohide',
        getModSetting<boolean>(SETTING.autohide, false)
      );
      const tags = getModSetting<boolean>(SETTING.tagsEnabled, false)
        ? parseTags(getModSetting<unknown>(SETTING.tags, []))
        : [];
      const css = tagStripeCss(
        tags,
        parseTagMap(getModSetting<unknown>(SETTING.tagMap, {}), tags)
      );
      if (style.textContent !== css) {
        style.textContent = css;
      }
    };
    subscribeModSettings(apply);
    apply();
  },
};

export const chatlistRendererMods: ReadonlyArray<Mod> = [
  appearanceMod,
  historyMod,
];
