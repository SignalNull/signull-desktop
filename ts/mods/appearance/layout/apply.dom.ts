// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- Signal ana penceresi, settings.sandbox köprüsü

// Düzen ayarlarını belgeye uygular: <html data-layout="..."> belirteçleri,
// CSS değişkenleri ve üretilen stil (gizleme, duvar kâğıdı, yükleme ekranı).
// Ayrıca güç kararını (11/12) ve dar görünümde sohbet açık mı bilgisini (6).
import type { Store } from 'redux';

import { createLogger } from '../../../logging/log.std.ts';
import type { StateType } from '../../../state/reducer.preload.ts';
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import type { Mod } from '../../runner.std.ts';
import {
  getModSetting,
  setModSetting,
  subscribeModSettings,
  whenModSettingsReady,
} from '../../settings.sandbox.ts';
import { setPowerSaving } from '../hooks.std.ts';
import {
  LOADING_COLORS_KEY,
  hideCss,
  iconPack,
  loadingCss,
  shouldSavePower,
  wallpaperCssUrl,
} from './model.std.ts';
import type { Layout, LoadingColors } from './model.std.ts';
import {
  acquireMonitor,
  getPowerState,
  subscribePower,
  watchBattery,
} from './power.dom.ts';
import { currentLayout } from './state.dom.ts';

const log = createLogger('mods:appearance:layout');

export function isLowPower(layout: Layout): boolean {
  const power = getPowerState();
  return shouldSavePower({
    mode: layout.power,
    batterySaver: layout.batterySaver,
    onBattery: power.onBattery,
    strained: power.strained,
  });
}

function tokens(layout: Layout, theme: string, low: boolean): string {
  return [
    layout.side,
    iconPack(layout, theme),
    layout.wall !== 'Kapalı' ? 'wall' : '',
    layout.wall !== 'Kapalı' && layout.wallMotion && !low ? 'wall-motion' : '',
    layout.narrow === 'Otomatik' ? 'narrow-auto' : '',
    layout.narrow === 'Her zaman' ? 'narrow-on' : '',
    layout.wide ? 'wide' : '',
    layout.width ? 'width' : '',
    layout.shadow || layout.border || layout.opacity < 100 ? 'bubbles' : '',
    layout.motion && !low ? 'motion' : '',
    low ? 'low' : '',
    layout.labels ? 'labels' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Tema değişkenlerini gerçek renge çözer (loading.html için main'e saklanır). */
function resolvedColors(): LoadingColors | undefined {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;visibility:hidden;background-color:var(--axo-color-surface-primary);color:var(--axo-color-label-primary);border:1px solid var(--axo-color-fill-accent)';
  document.body.append(probe);
  try {
    const style = getComputedStyle(probe);
    const colors = {
      background: style.backgroundColor,
      text: style.color,
      accent: style.borderTopColor,
    };
    return Object.values(colors).every(c => /^rgba?\([\d.,\s]+\)$/.test(c))
      ? colors
      : undefined;
  } finally {
    probe.remove();
  }
}

export const layoutMod: Mod = {
  id: 'appearance-layout',
  async start() {
    await whenModSettingsReady();
    const root = document.documentElement;
    const style = document.createElement('style');
    style.id = 'signal-mods-layout';
    let releaseMonitor: (() => void) | undefined;
    let colorTimer: ReturnType<typeof setTimeout> | undefined;
    watchBattery();

    const apply = () => {
      const layout = currentLayout();
      const theme = getModSetting<string>('theme', 'none');
      const low = isLowPower(layout);
      if (layout.power === 'Uyarlanabilir') releaseMonitor ??= acquireMonitor();
      else {
        releaseMonitor?.();
        releaseMonitor = undefined;
      }
      setPowerSaving(low);
      root.dataset.layout = tokens(layout, theme, low);
      root.dataset.loading = layout.loading;
      const s = root.style;
      s.setProperty(
        '--layout-width',
        layout.width ? layout.width + 'px' : '100%'
      );
      s.setProperty('--layout-shadow', layout.shadow + 'px');
      s.setProperty('--layout-border', layout.border + 'px');
      s.setProperty('--layout-opacity', String(layout.opacity / 100));
      s.setProperty(
        '--layout-wall-size',
        (240 * layout.wallScale) / 100 + 'px'
      );
      s.setProperty('--layout-wall-opacity', String(layout.wallOpacity / 100));
      style.textContent = [
        `:root{--layout-wall:${wallpaperCssUrl(layout.wall)}}`,
        hideCss(layout.hide),
        loadingCss(layout.loading),
      ].join('\n');
      document.head.append(style);

      clearTimeout(colorTimer);
      if (layout.loading !== 'Signal') {
        // Tema stili async yüklenir; renkler oturunca bir kez sakla.
        colorTimer = setTimeout(async () => {
          const colors = resolvedColors();
          const saved = getModSetting<unknown>(LOADING_COLORS_KEY, null);
          if (colors && JSON.stringify(saved) !== JSON.stringify(colors)) {
            try {
              await setModSetting(LOADING_COLORS_KEY, colors);
            } catch (error) {
              log.warn('yükleme renkleri saklanamadı', error);
            }
          }
        }, 1500);
      }
    };
    const safeApply = () => {
      try {
        apply();
      } catch (error) {
        log.error('düzen uygulanamadı', error);
      }
    };
    subscribeModSettings(safeApply);
    subscribePower(safeApply);

    // 6: dar görünümde liste ↔ sohbet. Redux mağazası modlardan sonra kurulur.
    const updateChat = (store: Store<StateType>) => {
      root.toggleAttribute(
        'data-layout-chat',
        getSelectedConversationId(store.getState()) != null
      );
    };
    const waitForStore = setInterval(() => {
      const store = window.reduxStore as Store<StateType> | undefined;
      if (store) {
        clearInterval(waitForStore);
        store.subscribe(() => updateChat(store));
        updateChat(store);
      }
    }, 300);

    apply();
  },
};
