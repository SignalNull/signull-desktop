// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer modu: şifreli depoyu (vault.main.ts) yükler ve store.std.ts'i
// IPC'ye bağlar.
import { createLogger } from '../../logging/log.std.ts';
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  invokeMod,
  subscribeModSettings,
  whenModSettingsReady,
} from '../settings.sandbox.ts';
import {
  connectPrivacyStore,
  notifyPrivacyChanged,
  replacePrivacyVault,
  getPrivacyVault,
} from './store.std.ts';
import { DELETED_COPIES_KEY, LAST_ACTIVITY_KEY } from './vault.std.ts';
import type { Vault } from './vault.std.ts';

const log = createLogger('mods:privacy');

export const privacyMod: Mod = {
  id: 'privacy',
  async start() {
    await whenModSettingsReady();
    // Main tarafı (safeStorage yoksa) kapalıysa bu reddedilir ve mod kapanır.
    const initial = await invokeMod<Vault>('mods:privacy:load');
    connectPrivacyStore(
      {
        isActivityEnabled: () => getModSetting(LAST_ACTIVITY_KEY, false),
        isDeletedEnabled: () => getModSetting(DELETED_COPIES_KEY, false),
        getOurConversationId: () =>
          window.ConversationController?.getOurConversationId(),
        persistActivity: (id, event) =>
          invokeMod('mods:privacy:activity', id, event.kind, event.at),
        persistDeleted: (id, copy) =>
          invokeMod('mods:privacy:deleted', id, copy),
        // İçerik değil, sadece hata türü loglanır.
        onError: error => log.error('privacy kaydı yazılamadı', String(error)),
      },
      initial
    );
    subscribeModSettings(notifyPrivacyChanged);
  },
};

export async function clearPrivacyData(
  what: 'activity' | 'deleted'
): Promise<void> {
  await invokeMod('mods:privacy:clear', what);
  replacePrivacyVault({ ...getPrivacyVault(), [what]: {} });
}
