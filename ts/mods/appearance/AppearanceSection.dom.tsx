// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan paneldeki "Görünüm" bölümü. Her özellik bir anahtarla açılır, varsayılan kapalı.
import { useEffect, useId, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { getConversationSelector } from '../../state/selectors/conversations.dom.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { invokeMod } from '../settings.sandbox.ts';
import {
  AVATAR_SIZE_LIST,
  AVATAR_SIZE_TIMELINE,
  DEFAULTS,
  FONT_FAMILIES,
  KEY,
  MAX_SHOULDER_IDS,
  ZOOM_PRESETS,
  isSafeConversationId,
  isSafeFontName,
  readPrefs,
} from './prefs.std.ts';

function Toggle({
  label,
  settingKey,
  disabled,
}: {
  label: string;
  settingKey: string;
  disabled?: boolean;
}): JSX.Element {
  const [on, setOn] = useModSetting<unknown>(settingKey, false);
  return (
    <div className="ModsAppearance__Row">
      <span className="ModsAppearance__RowLabel">{label}</span>
      <AxoSwitch.Root
        label={label}
        checked={on === true}
        disabled={disabled}
        onCheckedChange={next => setOn(next)}
      />
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: (id: string) => ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <div className="ModsAppearance__Field">
      <label className="ModsAppearance__RowLabel" htmlFor={id}>
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function Range({
  label,
  settingKey,
  min,
  max,
  step,
  fallback,
  unit,
}: {
  label: string;
  settingKey: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
  unit: string;
}): JSX.Element {
  const [value, setValue] = useModSetting(settingKey, fallback);
  const shown = typeof value === 'number' ? value : fallback;
  return (
    <Field label={`${label}: ${shown}${unit}`}>
      {id => (
        <input
          id={id}
          type="range"
          className="ModsAppearance__Range"
          min={min}
          max={max}
          step={step}
          value={shown}
          onChange={e => setValue(Number(e.target.value))}
        />
      )}
    </Field>
  );
}

function Select<T extends string>({
  label,
  settingKey,
  fallback,
  options,
}: {
  label: string;
  settingKey: string;
  fallback: T;
  options: ReadonlyArray<{ id: T; label: string }>;
}): JSX.Element {
  const [value, setValue] = useModSetting<string>(settingKey, fallback);
  return (
    <Field label={label}>
      {id => (
        <select
          id={id}
          className="ModsDrawer__Input"
          value={value}
          onChange={e => setValue(e.target.value)}
        >
          {options.map(o => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <fieldset className="ModsAppearance__Group">
      <legend className="ModsSection__Label">{title}</legend>
      {children}
    </fieldset>
  );
}

function FontGroup(): JSX.Element {
  const [family] = useModSetting<string>(KEY.fontFamily, DEFAULTS.fontFamily);
  const [custom, setCustom] = useModSetting(KEY.fontCustom, '');
  const [draft, setDraft] = useState(custom);
  const [error, setError] = useState('');
  return (
    <Group title="Yazı tipi">
      <Toggle label="Özel yazı tipi" settingKey={KEY.font} />
      <Select
        label="Aile"
        settingKey={KEY.fontFamily}
        fallback={DEFAULTS.fontFamily}
        options={FONT_FAMILIES}
      />
      {family === 'custom' && (
        <Field label="Sistem fontu adı">
          {id => (
            <input
              id={id}
              className="ModsDrawer__Input"
              value={draft}
              maxLength={64}
              placeholder="ör. Calibri"
              onChange={e => setDraft(e.target.value)}
              onBlur={async () => {
                const name = draft.trim();
                if (name && !isSafeFontName(name)) {
                  setError('Sadece harf, rakam, boşluk, - ve _.');
                  return;
                }
                setError('');
                await setCustom(name);
              }}
            />
          )}
        </Field>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
      <Range
        label="Mesaj boyutu"
        settingKey={KEY.fontSize}
        min={11}
        max={24}
        step={1}
        fallback={DEFAULTS.fontSize}
        unit="px"
      />
      <Range
        label="Satır aralığı"
        settingKey={KEY.lineHeight}
        min={1}
        max={2.2}
        step={0.1}
        fallback={DEFAULTS.lineHeight}
        unit=""
      />
    </Group>
  );
}

function BackgroundGroup(): JSX.Element {
  const [file] = useModSetting<unknown>(KEY.backgroundFile, null);
  const [error, setError] = useState('');
  return (
    <Group title="Sohbet arka planı">
      <Toggle
        label="Arka plan resmi"
        settingKey={KEY.background}
        disabled={!file}
      />
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={async () => {
            const result = await invokeMod<
              { ok: true } | { ok: false; error: string }
            >('mods:appearance:pick-background');
            setError(result.ok ? '' : result.error);
          }}
        >
          Resim seç…
        </button>
        {file != null && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() => invokeMod('mods:appearance:clear-background')}
          >
            Kaldır
          </button>
        )}
      </div>
      {error && <p className="ModsDrawer__Error">{error}</p>}
      <Range
        label="Blur"
        settingKey={KEY.backgroundBlur}
        min={0}
        max={40}
        step={1}
        fallback={0}
        unit="px"
      />
      <Range
        label="Karartma"
        settingKey={KEY.backgroundDim}
        min={0}
        max={90}
        step={5}
        fallback={0}
        unit="%"
      />
    </Group>
  );
}

function TicksGroup(): JSX.Element {
  const [color, setColor] = useModSetting<unknown>(
    KEY.tickColor,
    DEFAULTS.tickColor
  );
  const hex =
    typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
      ? color
      : DEFAULTS.tickColor;
  return (
    <Group title="Okundu tiki">
      <Toggle label="Özel okundu tiki" settingKey={KEY.ticks} />
      <Field label="Renk">
        {id => (
          <input
            id={id}
            type="color"
            className="ModsAppearance__Color"
            value={hex}
            onChange={e => setColor(e.target.value)}
          />
        )}
      </Field>
      <Select
        label="Şekil"
        settingKey={KEY.tickShape}
        fallback="signal"
        options={[
          { id: 'signal', label: 'Signal (tik)' },
          { id: 'dots', label: 'Noktalar' },
        ]}
      />
    </Group>
  );
}

function ColorField({
  settingKey,
  fallback,
}: {
  settingKey: string;
  fallback: string;
}): JSX.Element {
  const [color, setColor] = useModSetting<unknown>(settingKey, fallback);
  const hex =
    typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
      ? color
      : fallback;
  return (
    <Field label="Renk">
      {id => (
        <input
          id={id}
          type="color"
          className="ModsAppearance__Color"
          value={hex}
          onChange={e => setColor(e.target.value)}
        />
      )}
    </Field>
  );
}

function AvatarGroup(): JSX.Element {
  return (
    <Group title="Avatarlar">
      <Select
        label="Avatar şekli"
        settingKey={KEY.avatarShape}
        fallback="circle"
        options={[
          { id: 'circle', label: 'Daire (Signal)' },
          { id: 'rounded', label: 'Yuvarlak kare' },
          { id: 'square', label: 'Kare' },
        ]}
      />
      <Range
        label="Sohbet listesinde boyut"
        settingKey={KEY.avatarSizeList}
        min={AVATAR_SIZE_LIST.min}
        max={AVATAR_SIZE_LIST.max}
        step={5}
        fallback={100}
        unit="%"
      />
      <Range
        label="Sohbet içinde boyut"
        settingKey={KEY.avatarSizeTimeline}
        min={AVATAR_SIZE_TIMELINE.min}
        max={AVATAR_SIZE_TIMELINE.max}
        step={10}
        fallback={100}
        unit="%"
      />
      <Toggle
        label="Sohbet listesinde avatarları gizle (minimal)"
        settingKey={KEY.listNoAvatar}
      />
      <Toggle
        label="Gruplarda kişiye sabit isim rengi"
        settingKey={KEY.nameColors}
      />
      <p className="ModsDrawer__Hint">
        Renk kişinin kimliğinden türetilir, her grupta aynıdır. Açık sohbet
        yeniden açılınca güncellenir.
      </p>
    </Group>
  );
}

function ZoomField(): JSX.Element {
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const value = await window.Events.getZoomFactor();
      if (alive) {
        setZoom(value);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="ModsAppearance__Field">
      <span className="ModsAppearance__RowLabel">Uygulama yakınlaştırma</span>
      <div
        className="ModsDrawer__AddFormRow"
        role="group"
        aria-label="Uygulama yakınlaştırma"
      >
        {ZOOM_PRESETS.map(value => (
          <button
            key={value}
            type="button"
            aria-pressed={zoom != null && Math.abs(zoom - value) < 0.001}
            className={
              zoom != null && Math.abs(zoom - value) < 0.001
                ? 'ModsDrawer__Button'
                : 'ModsDrawer__Button ModsDrawer__Button--secondary'
            }
            onClick={async () => {
              // Signal'in ZoomFactorService'i saklar; Ctrl +/- ve Ayarlar ile uyumlu.
              await window.Events.setZoomFactor(value);
              setZoom(value);
            }}
          >
            {`%${Math.round(value * 100)}`}
          </button>
        ))}
      </div>
    </div>
  );
}

function BadgeGroup(): JSX.Element {
  return (
    <Group title="Okunmamış rozeti">
      <Toggle label="Özel okunmamış rozeti" settingKey={KEY.badge} />
      <ColorField settingKey={KEY.badgeColor} fallback={DEFAULTS.badgeColor} />
      <Select
        label="Rozet şekli"
        settingKey={KEY.badgeShape}
        fallback="signal"
        options={[
          { id: 'signal', label: 'Hap (Signal)' },
          { id: 'square', label: 'Kare' },
          { id: 'dot', label: 'Nokta (sayısız)' },
        ]}
      />
    </Group>
  );
}

function IconRow({
  kind,
  label,
}: {
  kind: 'app' | 'tray';
  label: string;
}): JSX.Element {
  const [file] = useModSetting<unknown>(
    kind === 'app' ? KEY.appIconFile : KEY.trayIconFile,
    null
  );
  const [error, setError] = useState('');
  return (
    <>
      <Toggle
        label={label}
        settingKey={kind === 'app' ? KEY.appIcon : KEY.trayIcon}
        disabled={!file}
      />
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={async () => {
            const result = await invokeMod<
              { ok: true } | { ok: false; error: string }
            >('mods:appearance:pick-icon', kind);
            setError(result.ok ? '' : result.error);
          }}
        >
          {`${label}: dosya seç…`}
        </button>
        {file != null && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() => invokeMod('mods:appearance:clear-icon', kind)}
          >
            Kaldır
          </button>
        )}
      </div>
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </>
  );
}

function ShoulderGroup(): JSX.Element {
  const [ids, setIds] = useModSetting<unknown>(KEY.shoulderIds, []);
  const list = readPrefs(key =>
    key === KEY.shoulderIds ? ids : undefined
  ).shoulderIds;
  const selectedId = useSelector(getSelectedConversationId);
  const getConversation = useSelector(getConversationSelector);
  const included = selectedId != null && list.includes(selectedId);

  return (
    <Group title="Omuz sörfü modu">
      <Toggle
        label="Seçili sohbetleri bulanıklaştır"
        settingKey={KEY.shoulder}
      />
      <p className="ModsDrawer__Hint">
        Listedeki sohbetlerin önizlemesi ve mesajları bulanık görünür, üstüne
        gelince açılır.
      </p>
      {selectedId != null && isSafeConversationId(selectedId) && (
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={!included && list.length >= MAX_SHOULDER_IDS}
          onClick={() =>
            setIds(
              included
                ? list.filter(id => id !== selectedId)
                : [...list, selectedId]
            )
          }
        >
          {included ? 'Açık sohbeti listeden çıkar' : 'Açık sohbeti ekle'}
        </button>
      )}
      <ul className="ModsAppearance__List" aria-label="Bulanık sohbetler">
        {list.map(id => (
          <li key={id} className="ModsAppearance__Row">
            <span className="ModsAppearance__RowLabel">
              {getConversation(id).title}
            </span>
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              onClick={() => setIds(list.filter(x => x !== id))}
            >
              Çıkar
            </button>
          </li>
        ))}
      </ul>
    </Group>
  );
}

function AppearanceSection(): JSX.Element {
  return (
    <div className="ModsSection ModsAppearance">
      <FontGroup />
      <Group title="Zaman damgası">
        <Select
          label="Saat biçimi"
          settingKey={KEY.hourCycle}
          fallback="system"
          options={[
            { id: 'system', label: 'Signal varsayılanı' },
            { id: '12', label: '12 saat (ÖÖ/ÖS)' },
            { id: '24', label: '24 saat' },
          ]}
        />
        <Toggle
          label="Göreli zaman (son 24 saat: “3 sa önce”)"
          settingKey={KEY.relativeTime}
        />
        <p className="ModsDrawer__Hint">
          Açık mesajlarda değişiklik en geç bir dakika içinde görünür.
        </p>
      </Group>
      <AvatarGroup />
      <Group title="Ölçek ve kaydırma">
        <ZoomField />
        <Select
          label="Kaydırma çubuğu"
          settingKey={KEY.scrollbar}
          fallback="signal"
          options={[
            { id: 'signal', label: 'Signal varsayılanı' },
            { id: 'thin', label: 'İnce' },
            { id: 'hidden', label: 'Gizli' },
            { id: 'classic', label: 'Klasik (her zaman görünür)' },
          ]}
        />
      </Group>
      <BackgroundGroup />
      <TicksGroup />
      <BadgeGroup />
      <Group title="Bağlantı önizlemesi">
        <Select
          label="Önizleme kartı"
          settingKey={KEY.linkPreview}
          fallback="signal"
          options={[
            { id: 'signal', label: 'Signal varsayılanı' },
            { id: 'compact', label: 'Kompakt' },
            { id: 'large', label: 'Büyük' },
            { id: 'title', label: 'Sadece başlık' },
          ]}
        />
      </Group>
      <Group title="Uygulama ve tepsi ikonu">
        <IconRow kind="app" label="Uygulama ikonu" />
        <IconRow kind="tray" label="Tepsi ikonu" />
        <p className="ModsDrawer__Hint">
          PNG veya ICO, 16-1024 piksel, en fazla 1 MB. Okunmamış mesaj varken
          tepsi Signal’in sayılı ikonunu gösterir.
        </p>
      </Group>
      <Group title="Animasyon ve hover">
        <Select
          label="“Yazıyor…” animasyonu"
          settingKey={KEY.typing}
          fallback="signal"
          options={[
            { id: 'signal', label: 'Signal varsayılanı' },
            { id: 'wave', label: 'Dalga' },
            { id: 'pulse', label: 'Nabız' },
            { id: 'static', label: 'Sabit' },
          ]}
        />
        <Toggle
          label="Sıfır animasyon (GIF ve sticker otomatik oynatma da kapalı)"
          settingKey={KEY.noAnim}
        />
        <Toggle
          label="Mesaj hover efektlerini kapat"
          settingKey={KEY.noHover}
        />
      </Group>
      <ShoulderGroup />
    </div>
  );
}

registerModSection({
  id: 'appearance',
  title: 'Görünüm',
  icon: 'appearance',
  order: 100,
  render: () => <AppearanceSection />,
});
