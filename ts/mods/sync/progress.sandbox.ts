// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Backlog sürerken küçük bir ilerleme göstergesi. Signal eskiden gelen
// kutusunda "mesajlar yükleniyor" gösteriyordu; o arayüz kaldırılmış ama
// durum hâlâ tutuluyor: inbox.envelopeTimestamp (işlenen en son zarfın sunucu
// zamanı) ve app.hasInitialLoadCompleted. Sadece okur, hiçbir şeyi değiştirmez.
import { observeDownloads } from './backlog.std.ts';
import { SocketStatus } from '../../types/SocketStatus.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import { SYNC_PROGRESS_KEY } from './keys.std.ts';
import { formatBacklogAge } from './stats.std.ts';
import { waitForReduxStore } from './sync.sandbox.ts';

type ProgressState = Readonly<{
  network?: { isOnline: boolean; socketStatus: SocketStatus };
  app: { hasInitialLoadCompleted: boolean };
  inbox: { envelopeTimestamp: number | undefined };
}>;

export const backlogProgressMod: Mod = {
  id: 'sync-backlog-progress',
  async start() {
    const store = await waitForReduxStore();
    const read = () => store.getState() as unknown as ProgressState;

    const pill = document.createElement('div');
    pill.className = 'SyncMods__Progress';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');
    const spinner = document.createElement('span');
    spinner.className = 'SyncMods__Spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    pill.append(spinner, label);

    let lastText = '';
    let downloads = 0;
    const render = () => {
      const state = read();
      const done = state.app.hasInitialLoadCompleted;
      if ((done && !downloads) || !getModSetting(SYNC_PROGRESS_KEY, true)) {
        pill.remove();
        return;
      }
      let phase = '';
      if (!done) {
        if (state.network?.isOnline === false) phase = 'Bağlantı bekleniyor';
        else if (state.network?.socketStatus !== SocketStatus.OPEN)
          phase = 'Bağlanıyor';
        else
          phase =
            'İşleniyor · ' +
            formatBacklogAge(state.inbox?.envelopeTimestamp, Date.now());
      }
      const text = [phase, downloads ? 'Ek indiriliyor · ' + downloads : '']
        .filter(Boolean)
        .join('  /  ');
      if (text !== lastText) {
        lastText = text;
        label.textContent = text;
      }
      if (!pill.isConnected) {
        document.body.append(pill);
      }
    };
    store.subscribe(() => {
      if (!read().app.hasInitialLoadCompleted || pill.isConnected) render();
    });
    subscribeModSettings(render);
    observeDownloads(count => {
      downloads = count;
      render();
    });
  },
};
