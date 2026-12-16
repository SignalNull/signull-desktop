// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panel "Gizlilik" bölümü: 74 (son etkinlik) ve 83 (silinen mesaj kopyası).
import { useState } from 'react';
import type { JSX } from 'react';

import { AxoButton } from '../../axo/AxoButton.dom.tsx';
import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { clearPrivacyData } from './privacy.sandbox.ts';
import { useNow } from './PrivacyUi.dom.tsx';
import { getPrivacyVault, usePrivacyStore } from './store.std.ts';
import {
  DELETED_COPIES_KEY,
  LAST_ACTIVITY_KEY,
  describeActivity,
} from './vault.std.ts';

const MAX_LISTED_CONTACTS = 30;

function contactTitle(conversationId: string): string {
  return (
    window.ConversationController?.get(conversationId)?.getTitle() ??
    'Bilinmeyen kişi'
  );
}

function ActivityHistory(): JSX.Element {
  const activity = usePrivacyStore(() => getPrivacyVault().activity);
  const now = useNow(30 * 1000);
  const contacts = Object.entries(activity)
    .filter(([, events]) => events.length > 0)
    .sort(([, a], [, b]) => (b[0]?.at ?? 0) - (a[0]?.at ?? 0))
    .slice(0, MAX_LISTED_CONTACTS);
  if (contacts.length === 0) {
    return <p className="ModsDrawer__Hint">Henüz kayıt yok.</p>;
  }
  return (
    <ul className="ModsPrivacy__List" aria-label="Son etkinlik geçmişi">
      {contacts.map(([id, events]) => (
        <li key={id} className="ModsPrivacy__Contact">
          <span className="ModsSection__Label">{contactTitle(id)}</span>
          <ul className="ModsPrivacy__Events">
            {events.slice(0, 5).map(event => (
              <li key={`${event.kind}-${event.at}`}>
                {describeActivity(event, now)}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function PrivacySection(): JSX.Element {
  const [activityOn, setActivityOn] = useModSetting(LAST_ACTIVITY_KEY, false);
  const [deletedOn, setDeletedOn] = useModSetting(DELETED_COPIES_KEY, false);
  const deletedCount = usePrivacyStore(
    () => Object.keys(getPrivacyVault().deleted).length
  );
  const [error, setError] = useState<string>();

  const clear = async (what: 'activity' | 'deleted') => {
    setError(undefined);
    try {
      await clearPrivacyData(what);
    } catch {
      setError('Silinemedi. Şifreli depo kullanılamıyor olabilir.');
    }
  };

  return (
    <div className="ModsSection">
      <div className="ModsPrivacy__Row">
        <label className="ModsSection__Label" htmlFor="ModsPrivacy__Activity">
          Son etkinlik (bu cihazın gördüğü)
        </label>
        <AxoSwitch.Root
          id="ModsPrivacy__Activity"
          checked={activityOn}
          onCheckedChange={next => setActivityOn(next)}
        />
      </div>
      <p className="ModsDrawer__Hint">
        Signal çevrimiçi veya son görülme bilgisi paylaşmaz. Bu kayıt sadece bu
        cihaza gelen mesaj, yazıyor göstergesi ve okundu/teslim bilgilerinden
        tutulur; kişi başına son 20 olay, şifreli olarak saklanır.
      </p>
      {activityOn && <ActivityHistory />}
      <AxoButton.Root
        variant="subtle-destructive"
        size="md"
        onClick={() => clear('activity')}
      >
        Etkinlik geçmişini sil
      </AxoButton.Root>

      <hr className="ModsDrawer__Divider" />

      <div className="ModsPrivacy__Row">
        <label className="ModsSection__Label" htmlFor="ModsPrivacy__Deleted">
          Herkesten silinen mesajların kopyası
        </label>
        <AxoSwitch.Root
          id="ModsPrivacy__Deleted"
          checked={deletedOn}
          onCheckedChange={next => setDeletedOn(next)}
        />
      </div>
      <p className="ModsDrawer__Hint">
        Açıkken, karşı taraf bir mesajı herkesten sildiğinde metni ve ek
        bilgileri (dosyanın kendisi değil) şifreli olarak saklanır ve mesajın
        yerinde gösterilir. Saklanan kopya: {deletedCount}
      </p>
      <AxoButton.Root
        variant="subtle-destructive"
        size="md"
        disabled={deletedCount === 0}
        onClick={() => clear('deleted')}
      >
        Saklanan kopyaların tümünü sil
      </AxoButton.Root>
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </div>
  );
}

registerModSection({
  id: 'privacy',
  title: 'Gizlilik',
  icon: 'lock',
  order: 800,
  render: () => <PrivacySection />,
});
