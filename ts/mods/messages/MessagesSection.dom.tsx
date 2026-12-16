// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Mesajlar" bölümü (27, 33, 34, 38, 61, 62, 246). Hepsi varsayılan kapalı.
import { useId } from 'react';
import type { JSX } from 'react';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  clampReadMoreLimit,
  MESSAGES_KEYS,
  READ_MORE_DEFAULT,
  READ_MORE_MAX,
  READ_MORE_MIN,
} from './prefs.std.ts';

function Toggle({
  settingKey,
  label,
  hint,
}: Readonly<{
  settingKey: string;
  label: string;
  hint?: string;
}>): JSX.Element {
  const [on, setOn] = useModSetting(settingKey, false);
  return (
    <div className="ModsMessages__Toggle">
      <label className="ModsMessages__ToggleRow">
        <span>{label}</span>
        <AxoSwitch.Root
          checked={on}
          onCheckedChange={async next => {
            await setOn(next);
          }}
        />
      </label>
      {hint && <span className="ModsMessages__Hint">{hint}</span>}
    </div>
  );
}

function ReadMoreLimit(): JSX.Element {
  const id = useId();
  const [raw, setRaw] = useModSetting<unknown>(
    MESSAGES_KEYS.readMoreLimit,
    READ_MORE_DEFAULT
  );
  const value = clampReadMoreLimit(raw);
  return (
    <div className="ModsMessages__Toggle">
      <label htmlFor={id}>{`Kısaltma eşiği: ${value} karakter`}</label>
      <input
        id={id}
        type="range"
        className="ModsMessages__Range"
        min={READ_MORE_MIN}
        max={5000}
        step={100}
        value={Math.min(value, 5000)}
        onChange={e => setRaw(clampReadMoreLimit(Number(e.target.value)))}
      />
      <span className="ModsMessages__Hint">
        {`Signal varsayılanı ${READ_MORE_DEFAULT}. Üst sınır ${READ_MORE_MAX}.`}
      </span>
    </div>
  );
}

function MessagesSection(): JSX.Element {
  const [readMore] = useModSetting(MESSAGES_KEYS.readMore, false);
  return (
    <div className="ModsMessages">
      <Toggle
        settingKey={MESSAGES_KEYS.readMore}
        label="Uzun mesaj eşiğini değiştir"
        hint="Bu uzunluğu aşan mesajlar “Devamını oku” ile kısaltılır."
      />
      {readMore && <ReadMoreLimit />}
      <Toggle
        settingKey={MESSAGES_KEYS.contacts}
        label="Telefon ve e-posta kopyalama"
        hint="Mesajdaki numara ve adreslerin yanına kopyala düğmesi koyar."
      />
      <Toggle
        settingKey={MESSAGES_KEYS.syntax}
        label="Kod renklendirme"
        hint="Kod bloklarını renklendirir (js/ts, json, python, bash). ``` blokları için Geliştirici bölümündeki “Kod blokları” da açık olmalı."
      />
      <Toggle
        settingKey={MESSAGES_KEYS.reactionNames}
        label="Tepki verenleri göster"
        hint="Tepkinin üstüne gelince kimlerin verdiğini gösterir."
      />
      <Toggle
        settingKey={MESSAGES_KEYS.counter}
        label="Karakter ve kelime sayacı"
      />
      <Toggle
        settingKey={MESSAGES_KEYS.capsWarning}
        label="Caps Lock uyarısı"
      />
      <Toggle
        settingKey={MESSAGES_KEYS.confetti}
        label="Gönderimde konfeti"
        hint="Sadece bu cihazda görünür. Azaltılmış hareket veya “Sıfır animasyon” açıksa çalışmaz."
      />
    </div>
  );
}

registerModSection({
  id: 'messages',
  title: 'Mesajlar',
  icon: 'message',
  order: 450,
  render: () => <MessagesSection />,
});
