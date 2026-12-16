// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// backlog.std.ts'i ayarlara ve Redux'a bağlar (kancalar oradan okur).
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import { registerBacklogProbe, setSyncFlags } from './backlog.std.ts';
import {
  SYNC_BATCH_LOGS_KEY,
  SYNC_BATCH_TASK_REMOVAL_KEY,
  SYNC_COALESCE_UI_KEY,
} from './keys.std.ts';
import { flushModLogBuffer } from './logBuffer.std.ts';

export async function waitForReduxStore(): Promise<
  NonNullable<typeof window.reduxStore>
> {
  while (window.reduxStore == null) {
    // oxlint-disable-next-line no-await-in-loop
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const store = window.reduxStore;
  if (typeof store.getState().app?.hasInitialLoadCompleted !== 'boolean') {
    throw new Error('sync: app.hasInitialLoadCompleted yok');
  }
  return store;
}

export const syncFlagsMod: Mod = {
  id: 'sync-flags',
  async start() {
    const apply = () =>
      setSyncFlags({
        coalesceUi: getModSetting(SYNC_COALESCE_UI_KEY, true),
        batchLogs: getModSetting(SYNC_BATCH_LOGS_KEY, false),
        batchTaskRemoval: getModSetting(SYNC_BATCH_TASK_REMOVAL_KEY, false),
      });
    subscribeModSettings(apply);
    apply();
    window.addEventListener('pagehide', flushModLogBuffer);
    window.addEventListener('beforeunload', flushModLogBuffer);

    const store = await waitForReduxStore();
    registerBacklogProbe(() => !store.getState().app.hasInitialLoadCompleted);
  },
};
