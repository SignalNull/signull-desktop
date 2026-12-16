// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer (ana pencere) modları.
// - DOM/IPC modları: RENDERER_MODS listesine ekle (DOM hazır olunca başlar).
// - Yan panel ayar bölümleri: sections/ altına <Ad>Section.dom.tsx yaz,
//   içinde registerModSection çağır ve aşağıya import et.
import { ipcRenderer } from 'electron';

import { withPermissionGate, permissionKey } from './core/permissions.std.ts';
import { createLogger } from '../logging/log.std.ts';
import { runMods } from './runner.std.ts';
import type { Mod } from './runner.std.ts';
import {
  getModSetting,
  sendMod,
  whenModSettingsReady,
} from './settings.sandbox.ts';
import {
  CORE_KEY,
  parseDisabledMods,
  parseQuarantined,
  QUARANTINE_KEY,
} from './core/core.std.ts';
import { reportRendererResults } from './core/index.sandbox.ts';
import './sections/ThemeSection.dom.tsx';
import { appearanceRendererMods } from './appearance/index.sandbox.ts';
import { notificationsRendererMods } from './notifications/index.sandbox.ts';
import { chatlistRendererMods } from './chatlist/index.sandbox.ts';
import { organizeRendererMods } from './organize/index.sandbox.ts';
import { searchRendererMods } from './search/index.sandbox.ts';
import { mediaRendererMods } from './media/index.sandbox.ts';
import { securityRendererMods } from './security/index.sandbox.ts';
import { devtoolsRendererMods } from './devtools/index.sandbox.ts';
import { privacyRendererMods } from './privacy/index.sandbox.ts';
import { messagesRendererMods } from './messages/index.sandbox.ts';
import { callsRendererMods } from './calls/index.sandbox.ts';
import { groupsRendererMods } from './groups/index.sandbox.ts';
import { syncRendererMods } from './sync/index.sandbox.ts';
import { paintTheme, startStudio } from './appearance/studio.dom.tsx';
import { startMemoryTrim } from './appearance/memory.sandbox.ts';
import { updateBannerMod } from './update/banner.sandbox.ts';

const log = createLogger('mods:renderer');

const themeMod: Mod = {
  id: 'theme-applier',
  async start() {
    const style = document.createElement('style');
    style.id = 'signal-mods-theme';
    const apply = async () => {
      const css: string = await ipcRenderer.invoke('mods:themes:css');
      paintTheme(() => {
        style.textContent = css;
      });
      // Her zaman en sonda: eşit özgüllükte Signal'in stillerini ezer.
      document.head.append(style);
    };
    ipcRenderer.on('mods:themes:changed', async () => {
      try {
        await apply();
      } catch (error) {
        log.error('tema yüklenemedi', error);
      }
    });
    await apply();
  },
};

const RENDERER_MODS: ReadonlyArray<Mod> = [
  themeMod,
  {
    id: 'studio',
    async start() {
      await startStudio();
      startMemoryTrim(log);
    },
  },
  ...appearanceRendererMods,
  ...notificationsRendererMods,
  ...chatlistRendererMods,
  ...organizeRendererMods,
  ...searchRendererMods,
  ...mediaRendererMods,
  ...securityRendererMods,
  ...devtoolsRendererMods,
  ...privacyRendererMods,
  ...messagesRendererMods,
  ...callsRendererMods,
  ...groupsRendererMods,
  ...syncRendererMods,
  updateBannerMod,
];

async function startRendererMods(): Promise<void> {
  let disabled = withPermissionGate(RENDERER_MODS, new Set(), []);
  try {
    await whenModSettingsReady();
    disabled = withPermissionGate(
      RENDERER_MODS,
      new Set([
        ...parseDisabledMods(getModSetting(CORE_KEY.disabledMods, [])),
        // 65: karantinadaki modlar da başlamaz.
        ...parseQuarantined(getModSetting(QUARANTINE_KEY.quarantined, [])),
      ]),
      getModSetting(permissionKey, [])
    );
  } catch (error) {
    log.error('mod ayarları okunamadı, tüm modlar açık başlıyor', error);
  }
  // 233: kapalı modlar başlamaz; 234: sonuçlar sağlık ekranına gider.
  // 65: başlangıçta bekleyen modları main'e bildir; pencere çökerse tek
  // bekleyen mod varsa çökme ona yazılır.
  const pending = new Set<string>();
  const report = () => sendMod('mods:core:renderer-pending', [...pending]);
  const results = await runMods(RENDERER_MODS, log, {
    disabled,
    onStart: id => {
      pending.add(id);
      report();
    },
    onSettled: id => {
      pending.delete(id);
      report();
    },
  });
  try {
    await reportRendererResults(results);
  } catch (error) {
    log.error('mod sağlık raporu gönderilemedi', error);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  void startRendererMods();
});
