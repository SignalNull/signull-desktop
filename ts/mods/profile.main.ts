// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Çoklu hesap: `Signal Mod.exe --profile=is` ayrı bir veri klasörüyle açılır
// (%APPDATA%\Signal Mod-is). Her profil ayrı hesap, ayrı tek-örnek kilidi =>
// aynı anda yan yana çalışır. Bu dosya Signal'in user_config.main.ts'inden
// ÖNCE değerlendirilmeli; kanca satırı app/main.main.ts'in ilk importu.
import { join } from 'node:path';
import { app } from 'electron';

export const PROFILE_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;

// Veri klasörü görünen addan bağımsız: ürün adı (SigNull) değişse de hesap
// verisi, oturum ve profil kaydı ilk kurulumdaki klasörde kalır. Değiştirme.
export const dataName = app.isPackaged ? 'Signal Mod' : app.getName();

const arg = process.argv.find(a => a.startsWith('--profile='));
const profile = arg?.slice('--profile='.length);

if (profile !== undefined && profile !== 'default') {
  if (!PROFILE_NAME_PATTERN.test(profile)) {
    // Yol enjeksiyonunu (../) engelle; yanlış profile sessizce düşme.
    throw new Error(`Geçersiz profil adı: ${profile}`);
  }
  app.setPath(
    'userData',
    join(app.getPath('appData'), `${dataName}-${profile}`)
  );
} else if (app.isPackaged) {
  app.setPath('userData', join(app.getPath('appData'), dataName));
}

export const currentProfile = profile === 'default' ? undefined : profile;

// Hesaplar arası davet aktarımı (42) paketli sürümde açık. Geliştirme
// derlemesinde yalnız mock testleri (MOCK_TEST, Bootstrap'in geçici klasörü)
// açar; elle çalıştırılan geliştirme süreci ortamdaki daveti yok sayar.
export const inviteForwarding =
  app.isPackaged || process.env.MOCK_TEST === 'true';
export const forwardedInvite = inviteForwarding
  ? process.env.SIGNULL_GROUP_INVITE
  : undefined;
delete process.env.SIGNULL_GROUP_INVITE;
// Alt süreçlere (başka profil açarken) bu ortam verilir; profil proxy'si
// (218, core.main.ts) diğer profile sızmasın.
export const inheritedEnv: Readonly<NodeJS.ProcessEnv> = { ...process.env };
