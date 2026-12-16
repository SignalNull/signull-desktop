// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// @ts-check
import fs from 'node:fs';
import _ from 'lodash';

import packageJson from '../package.json' with { type: 'json' };

// Modlu build'i resmi Signal'den ayırır (prepare_beta_build.mjs kalıbı):
// ayrı uygulama adı/kimliği => ayrı kurulum. Görünen ad SigNull; veri klasörü
// ts/mods/profile.main.ts'de %APPDATA%\Signal Mod'a sabitlenir. Signal'in otomatik güncelleyicisini kapatır, yoksa
// resmi güncelleme modlu sürümün üstüne yazılır. Build zamanında çalışır,
// git'teki package.json'a dokunmaz => upstream rebase'inde çakışma yok.

const MOD = {
  name: 'signal-desktop-mod',
  productName: 'SigNull',
  'build.appId': 'org.whispersystems.signal-desktop-mod',
  'build.linux.desktop.entry.StartupWMClass': 'signull',
  desktopName: 'signull.desktop',
  'build.linux.executableName': 'signal-desktop-mod',
};

// 238: MOD HOOK listesini bundle'dan önce tazele (yan panel "Mod sağlığı").
await import('./list-mod-hooks.mjs');

if (packageJson.name === MOD.name) {
  console.log('prepare_mod_build: zaten hazır');
  process.exit();
}

for (const [key, value] of Object.entries(MOD)) {
  if (_.get(packageJson, key) === undefined) {
    // Upstream alan adını değiştirmişse sessizce yanlış build alma.
    throw new Error(`prepare_mod_build: package.json alanı yok: ${key}`);
  }
  _.set(packageJson, key, value);
}

// Kaldırma/yeniden kurulum hesap verisini (%APPDATA%\Signal Mod) asla silmesin.
if (_.get(packageJson, 'build.nsis.deleteAppDataOnUninstall') === undefined) {
  throw new Error('prepare_mod_build: build.nsis.deleteAppDataOnUninstall yok');
}
_.set(packageJson, 'build.nsis.deleteAppDataOnUninstall', false);
_.set(packageJson, 'build.nsis.shortcutName', 'SigNull');

// Signal'in sertifikası bizde yok; CI'daki gibi imzalamayı kapat.
_.unset(packageJson, 'build.win.signtoolOptions.certificateSha1');
_.unset(packageJson, 'build.win.signtoolOptions.certificateSubjectName');

fs.writeFileSync('./package.json', JSON.stringify(packageJson, null, '  '));

// node-config: local-production.json, production.json'u ezer ve paketlenir
// (package.json build.files). config/local-* zaten .gitignore'da.
fs.writeFileSync(
  './config/local-production.json',
  `${JSON.stringify({ updatesEnabled: false }, null, 2)}\n`
);

console.log('prepare_mod_build: package.json ve config hazırlandı');
