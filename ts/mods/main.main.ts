// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Main process modları. Yeni mod: dosyasını ts/mods/ altına koy, buraya ekle.
// profile.main.ts ilk import kalmalı (userData'yı Signal okumadan ayarlar).
import './profile.main.ts';
// Açılış izi profile.main.ts'den hemen sonra: veri klasörü ayarlanmış olur.
import './core/startup.main.ts';
import { app } from 'electron';

import { withPermissionGate, permissionKey } from './core/permissions.std.ts';
import { createLogger } from '../logging/log.std.ts';
import { profilesMod } from './profiles.main.ts';
import { runMods } from './runner.std.ts';
import type { Mod } from './runner.std.ts';
import { settingsMod, getModSetting } from './settings.main.ts';
import { themesMod } from './themes.main.ts';
import {
  coreMainMod,
  setMainModResults,
  getStartupDisabledMods,
  getStartupQuarantined,
} from './core/core.main.ts';
import { appearanceMainMods } from './appearance/index.main.ts';
import { notificationsMainMods } from './notifications/index.main.ts';
import { chatlistMainMods } from './chatlist/index.main.ts';
import { organizeMainMods } from './organize/index.main.ts';
import { searchMainMods } from './search/index.main.ts';
import { mediaMainMods } from './media/index.main.ts';
import { securityMainMods } from './security/index.main.ts';
import { devtoolsMainMods } from './devtools/index.main.ts';
import { privacyMainMods } from './privacy/index.main.ts';
import { messagesMainMods } from './messages/index.main.ts';
import { callsMainMods } from './calls/index.main.ts';
import { groupsMainMods } from './groups/index.main.ts';
import { syncMainMods } from './sync/index.main.ts';
import { updateMainMod } from './update/update.main.ts';

const MAIN_MODS: ReadonlyArray<Mod> = [
  settingsMod,
  coreMainMod,
  themesMod,
  profilesMod,
  ...appearanceMainMods,
  ...notificationsMainMods,
  ...chatlistMainMods,
  ...organizeMainMods,
  ...searchMainMods,
  ...mediaMainMods,
  ...securityMainMods,
  ...devtoolsMainMods,
  ...privacyMainMods,
  ...messagesMainMods,
  ...callsMainMods,
  ...groupsMainMods,
  ...syncMainMods,
  updateMainMod,
];

const log = createLogger('mods:main');

async function startMainMods(): Promise<void> {
  await app.whenReady();
  // 233: kapalı modlar hiç başlamaz; sonuçlar sağlık ekranına (234) gider.
  setMainModResults(
    await runMods(MAIN_MODS, log, {
      disabled: withPermissionGate(
        MAIN_MODS,
        // 65: karantinadaki modlar da başlamaz.
        new Set([...getStartupDisabledMods(), ...getStartupQuarantined()]),
        getModSetting(permissionKey, [])
      ),
    })
  );
}

void startMainMods();
