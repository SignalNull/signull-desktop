// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

import { useMemo, useState, useSyncExternalStore } from 'react';
import type { JSX } from 'react';
import { DurationMs } from '@signalapp/types';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { getMutedUntilText } from '../../util/getMutedUntilText.std.ts';
import type { MuteExpirationOption } from '../../util/getMuteOptions.std.ts';
import { getMuteExpiration } from '../../util/getMuteOptions.std.ts';
import { isConversationMuted } from '../../util/isConversationMuted.std.ts';
import { isMe } from '../../util/whatTypeOfConversation.dom.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { invokeMod } from '../settings.sandbox.ts';
import { playModNotificationSound } from './hooks.dom.ts';
import type { PickSoundResult } from './logic.std.ts';
import {
  BUILTIN_SOUNDS,
  CUSTOM_SOUND,
  DEFAULT_SOUND,
  PREVIEW_LENGTHS,
  SETTING_HIDE_AVATAR,
  SETTING_MENTION_ONLY,
  SETTING_PREVIEW_LENGTH,
  SETTING_SOUND,
  SETTING_VIP,
  parseVipList,
  toggleVip,
} from './logic.std.ts';

const QUICK_MUTES: ReadonlyArray<{
  label: string;
  value: MuteExpirationOption['value'];
}> = [
  { label: '1 saat', value: { type: 'duration', durationMs: DurationMs.HOUR } },
  { label: '1 gün', value: { type: 'duration', durationMs: DurationMs.DAY } },
  { label: 'Süresiz', value: { type: 'always' } },
  { label: 'Sesi aç', value: { type: 'unmute' } },
];

function useSelectedConversation() {
  return useSyncExternalStore(window.reduxStore.subscribe, () => {
    const state = window.reduxStore.getState();
    const id = getSelectedConversationId(state);
    return id ? state.conversations.conversationLookup[id] : undefined;
  });
}

function QuickMute(): JSX.Element {
  const conversation = useSelectedConversation();
  if (!conversation) {
    return <p className="ModsDrawer__Hint">Önce bir sohbet aç.</p>;
  }
  const { muteExpiresAt } = conversation;
  const status =
    muteExpiresAt != null && isConversationMuted({ muteExpiresAt })
      ? getMutedUntilText(muteExpiresAt, window.SignalContext.i18n)
      : 'Bildirimler açık';
  return (
    <>
      <p className="ModsDrawer__Hint">
        {conversation.title}: {status}
      </p>
      <div className="ModsDrawer__AddFormRow" role="group" aria-label="Sustur">
        {QUICK_MUTES.map(({ label, value }) => (
          <button
            key={label}
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() =>
              window.reduxActions.conversations.setMuteExpiration(
                conversation.id,
                getMuteExpiration(value)
              )
            }
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

const NO_VIP: ReadonlyArray<string> = [];

function VipList(): JSX.Element {
  const [raw, setRaw] = useModSetting<unknown>(SETTING_VIP, NO_VIP);
  const vip = useMemo(() => parseVipList(raw), [raw]);
  const [query, setQuery] = useState('');
  const contacts = useMemo(
    () =>
      window.ConversationController.getAll()
        .filter(c => c.get('type') === 'private' && !isMe(c.attributes))
        .map(c => ({ id: c.id, title: c.getTitle() })),
    []
  );
  const needle = query.trim().toLocaleLowerCase('tr');
  const matches = needle
    ? contacts
        .filter(
          c =>
            !vip.includes(c.id) &&
            c.title.toLocaleLowerCase('tr').includes(needle)
        )
        .slice(0, 8)
    : [];
  const titleOf = (id: string) =>
    contacts.find(c => c.id === id)?.title ?? 'Bilinmeyen kişi';

  return (
    <>
      <label className="ModsSection__Label" htmlFor="ModsNotifications__Vip">
        VIP kişiler
      </label>
      <p className="ModsDrawer__Hint">
        VIP kişilerden gelen mesajlar susturulmuş sohbetlerde, bildirim
        profillerinde (sessiz saatler) ve sadece mention modunda da bildirilir;
        gruplardaki mesajları da dahil. Signal&apos;in &quot;izin verilen
        kişiler&quot; ayarı sadece seçili profilde ve birebir sohbette geçerli.
      </p>
      <input
        id="ModsNotifications__Vip"
        className="ModsDrawer__Input"
        placeholder="Kişi ara"
        value={query}
        maxLength={100}
        onChange={e => setQuery(e.target.value)}
      />
      <ul className="ModsNotifications__VipList" aria-label="VIP adayları">
        {matches.map(c => (
          <li key={c.id}>
            <span>{c.title}</span>
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              onClick={() => setRaw(toggleVip(vip, c.id, true))}
            >
              VIP yap
            </button>
          </li>
        ))}
      </ul>
      <ul className="ModsNotifications__VipList" aria-label="VIP listesi">
        {vip.map(id => (
          <li key={id}>
            <span>{titleOf(id)}</span>
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              aria-label={`${titleOf(id)} VIP listesinden çıkar`}
              onClick={() => setRaw(toggleVip(vip, id, false))}
            >
              Çıkar
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function SwitchRow(props: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <div className="ModsNotifications__SwitchRow">
      <label id={props.id} htmlFor={`${props.id}-switch`}>
        {props.label}
      </label>
      <AxoSwitch.Root
        id={`${props.id}-switch`}
        labelledby={props.id}
        checked={props.checked}
        onCheckedChange={props.onChange}
      />
    </div>
  );
}

function NotificationsSection(): JSX.Element {
  const [mentionOnly, setMentionOnly] = useModSetting(
    SETTING_MENTION_ONLY,
    false
  );
  const [sound, setSound] = useModSetting<string>(SETTING_SOUND, DEFAULT_SOUND);
  const [previewLength, setPreviewLength] = useModSetting(
    SETTING_PREVIEW_LENGTH,
    0
  );
  const [hideAvatar, setHideAvatar] = useModSetting(SETTING_HIDE_AVATAR, false);
  const [soundError, setSoundError] = useState<string>();

  return (
    <div className="ModsSection">
      <span className="ModsSection__Label">Açık sohbeti sustur</span>
      <QuickMute />

      <SwitchRow
        id="ModsNotifications__MentionOnly"
        label="Gruplarda sadece bahsedilince veya yanıtlanınca bildir"
        checked={mentionOnly}
        onChange={setMentionOnly}
      />

      <label className="ModsSection__Label" htmlFor="ModsNotifications__Sound">
        Bildirim sesi
      </label>
      <div className="ModsDrawer__AddFormRow">
        <select
          id="ModsNotifications__Sound"
          className="ModsDrawer__Input"
          value={sound}
          onChange={e => setSound(e.target.value)}
        >
          <option value={DEFAULT_SOUND}>Signal varsayılanı</option>
          {BUILTIN_SOUNDS.map(s => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
          {sound === CUSTOM_SOUND && (
            <option value={CUSTOM_SOUND}>Kendi dosyam</option>
          )}
        </select>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={sound === DEFAULT_SOUND}
          onClick={() => playModNotificationSound()}
        >
          Dinle
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            const result = await invokeMod<PickSoundResult>(
              'mods:notifications:pick-sound'
            );
            setSoundError(result.error);
          }}
        >
          Dosya seç
        </button>
      </div>
      {soundError && <p className="ModsDrawer__Error">{soundError}</p>}
      <p className="ModsDrawer__Hint">
        OGG, MP3 veya WAV, en fazla 1 MB. Ses, Signal ayarlarında bildirim sesi
        açıksa çalar.
      </p>

      <label
        className="ModsSection__Label"
        htmlFor="ModsNotifications__Preview"
      >
        Önizleme uzunluğu
      </label>
      <select
        id="ModsNotifications__Preview"
        className="ModsDrawer__Input"
        value={previewLength}
        onChange={e => setPreviewLength(Number(e.target.value))}
      >
        {PREVIEW_LENGTHS.map(n => (
          <option key={n} value={n}>
            {n === 0 ? 'Tam mesaj' : `İlk ${n} karakter`}
          </option>
        ))}
      </select>
      <SwitchRow
        id="ModsNotifications__HideAvatar"
        label="Bildirimde profil fotoğrafını gösterme"
        checked={hideAvatar}
        onChange={setHideAvatar}
      />

      <VipList />

      <p className="ModsDrawer__Hint">
        Sessiz saatler: Signal Ayarlar &gt; Bildirimler &gt; Bildirim Profilleri
        (zamanlama). Gönderen adını veya mesajı gizleme: Ayarlar &gt;
        Bildirimler &gt; Göster (Yalnızca isim / İsim veya içerik yok).
      </p>
    </div>
  );
}

registerModSection({
  id: 'notifications',
  title: 'Bildirimler',
  icon: 'bell',
  order: 200,
  render: () => <NotificationsSection />,
});
