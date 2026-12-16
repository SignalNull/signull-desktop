// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panel "Geliştirici" bölümü (100, 84, 85, 86, 97, 20, 98). Bütün metinler
// React ile düz metin olarak basılır; hiçbir yerde innerHTML yok.
import { useEffect, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { useSelector } from 'react-redux';

import { ExperimentalAxoSegmentedControl as AxoSegmentedControl } from '../../axo/AxoSegmentedControl.dom.tsx';
import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { getRemoteConfig } from '../../state/selectors/items.dom.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { invokeMod, onMod } from '../settings.sandbox.ts';
import {
  READONLY_MOD_CHANNELS,
  redactSecrets,
  SAFE_FLAG_OVERRIDES,
} from './devtools.std.ts';

type Status = Readonly<{
  devMode: boolean;
  restartNeeded: boolean;
  reactPath: unknown;
  react: { loaded: boolean; error?: string };
  customCssPath: string;
}>;

type NetworkEntry = Readonly<{
  time: number;
  method: string;
  host: string;
  status: number | string;
  ms: number | null;
}>;

type IpcEntry = Readonly<{
  time: number;
  kind: string;
  channel: string;
  size: number;
}>;

const timeOf = (time: number) => new Date(time).toLocaleTimeString('tr-TR');

/** Bölüm açıkken main'den periyodik okur. */
function usePoll<T>(channel: `mods:${string}`, ms: number): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const next = await invokeMod<T>(channel);
      if (alive) {
        setValue(next);
      }
    };
    void tick();
    const timer = setInterval(tick, ms);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [channel, ms]);
  return value;
}

function Toggle({
  settingKey,
  label,
  hint,
  disabled,
}: {
  settingKey: string;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}): JSX.Element {
  const [on, setOn] = useModSetting(settingKey, false);
  return (
    <div className="ModsDevtools__Toggle">
      <label className="ModsDevtools__ToggleRow">
        <span>{label}</span>
        <AxoSwitch.Root
          checked={on}
          disabled={disabled}
          onCheckedChange={async next => {
            await setOn(next);
          }}
        />
      </label>
      {hint && <p className="ModsDrawer__Hint">{hint}</p>}
    </div>
  );
}

function GeneralTab(): JSX.Element {
  const status = usePoll<Status>('mods:devtools:status', 1500);
  const [cssError, setCssError] = useState<string>();
  const [devMode] = useModSetting('devtools.enabled', false);
  const [cssOn] = useModSetting('devtools.custom-css', false);

  useEffect(() => {
    if (!cssOn) {
      return;
    }
    const check = async () => {
      const { error } = await invokeMod<{ error?: string }>(
        'mods:devtools:custom-css'
      );
      setCssError(error);
    };
    void check();
    return onMod('mods:devtools:custom-css-changed', check);
  }, [cssOn]);

  return (
    <div className="ModsSection">
      <Toggle
        settingKey="devtools.enabled"
        label="Geliştirici modu"
        hint="DevTools, ağ logu, IPC monitörü ve React DevTools için gerekir. DevTools izni yeniden başlatınca değişir."
      />
      {status?.restartNeeded && (
        <p className="ModsDrawer__Error" role="status">
          DevTools izninin değişmesi için Signal&apos;i yeniden başlat.
        </p>
      )}
      <button
        type="button"
        className="ModsDrawer__Button"
        disabled={!devMode}
        onClick={async () => {
          await invokeMod('mods:devtools:toggle-devtools');
        }}
      >
        DevTools aç/kapat
      </button>

      <Toggle
        settingKey="devtools.network"
        label="Ağ logu"
        disabled={!devMode}
        hint="Sadece host, durum ve süre tutulur; yol, header ve gövde asla."
      />
      <Toggle
        settingKey="devtools.ipc"
        label="IPC monitörü"
        disabled={!devMode}
        hint="Sadece kanal adı, zaman ve yaklaşık boyut; içerik tutulmaz."
      />

      <div className="ModsDevtools__Toggle">
        <span className="ModsSection__Label">React DevTools</span>
        <p className="ModsDrawer__Hint">
          İnternetten indirilmez. Bilgisayarındaki açılmış eklenti klasörünü
          (manifest.json içeren) seç; sadece geliştirici modunda yüklenir.
        </p>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={!devMode}
          onClick={async () => {
            await invokeMod('mods:devtools:pick-react');
          }}
        >
          Eklenti klasörü seç
        </button>
        {typeof status?.reactPath === 'string' && (
          <p className="ModsDrawer__Hint">
            {status.react.loaded ? 'Yüklendi: ' : 'Seçili: '}
            {status.reactPath}
          </p>
        )}
        {status?.react.error && (
          <p className="ModsDrawer__Error">{status.react.error}</p>
        )}
      </div>

      <Toggle
        settingKey="devtools.code-blocks"
        label="Kod blokları"
        hint="``` ile çevrili metni kod olarak gösterir. Sadece görüntüleme; gönderilen metin değişmez."
      />

      <Toggle
        settingKey="devtools.custom-css"
        label="custom.css"
        hint="Uyarı: kendi CSS dosyan Signal'in görünümünü bozabilir ve Signal güncellemelerinde kırılabilir. url() ve @import reddedilir. Kaydettiğin an uygulanır."
      />
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={async () => {
          await invokeMod('mods:devtools:open-custom-css');
        }}
      >
        custom.css dosyasını göster
      </button>
      {cssOn && cssError && (
        <p className="ModsDrawer__Error" role="alert">
          {cssError}
        </p>
      )}
    </div>
  );
}

const LOG_LEVELS = [
  { value: 0, label: 'Tümü' },
  { value: 40, label: 'Uyarı ve üstü' },
  { value: 50, label: 'Hata ve üstü' },
] as const;

function LogTab(): JSX.Element {
  const [level, setLevel] = useState(0);
  const [lines, setLines] = useState<ReadonlyArray<string>>();
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const next = await invokeMod<ReadonlyArray<string>>(
        'mods:devtools:logs',
        level
      );
      if (alive) {
        setLines(next);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [level]);

  return (
    <div className="ModsSection">
      <p className="ModsDrawer__Hint">
        Signal&apos;in kendi debug logu (son 500 satır). Telefon numarası,
        kimlik ve grup bilgileri Signal tarafından redakte edilmiş olarak gelir.
      </p>
      <div className="ModsDrawer__AddFormRow">
        <select
          aria-label="Log seviyesi"
          className="ModsDrawer__Input"
          value={level}
          onChange={e => setLevel(Number(e.target.value))}
        >
          {LOG_LEVELS.map(l => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={async () => {
            setLines(
              await invokeMod<ReadonlyArray<string>>(
                'mods:devtools:logs',
                level
              )
            );
          }}
        >
          Yenile
        </button>
      </div>
      <pre className="ModsDevtools__Pre" aria-label="Log satırları">
        {lines ? lines.join('\n') : 'Yükleniyor…'}
      </pre>
    </div>
  );
}

function NetworkTab(): JSX.Element {
  const entries = usePoll<ReadonlyArray<NetworkEntry>>(
    'mods:devtools:network',
    1000
  );
  const [on] = useModSetting('devtools.network', false);
  return (
    <div className="ModsSection">
      {!on && (
        <p className="ModsDrawer__Hint">
          Ağ logu kapalı (Genel sekmesinden aç). Not: mesajlaşma trafiği
          libsignal üzerinden gider ve burada görünmez.
        </p>
      )}
      <MonitorTable
        label="Ağ istekleri"
        headers={['Zaman', 'Yöntem', 'Host', 'Durum', 'ms']}
        rows={(entries ?? []).map(e => [
          timeOf(e.time),
          e.method,
          e.host,
          String(e.status),
          e.ms == null ? '-' : String(e.ms),
        ])}
        onClear={async () => {
          await invokeMod('mods:devtools:clear', 'network');
        }}
      />
    </div>
  );
}

function IpcTab(): JSX.Element {
  const entries = usePoll<ReadonlyArray<IpcEntry>>('mods:devtools:ipc', 1000);
  const [on] = useModSetting('devtools.ipc', false);
  const [channel, setChannel] = useState<string>(READONLY_MOD_CHANNELS[0]);
  const [result, setResult] = useState('');

  return (
    <div className="ModsSection">
      {!on && (
        <p className="ModsDrawer__Hint">
          IPC monitörü kapalı (Genel sekmesinden aç).
        </p>
      )}
      <MonitorTable
        label="IPC olayları"
        headers={['Zaman', 'Tür', 'Kanal', 'Boyut']}
        rows={(entries ?? []).map(e => [
          timeOf(e.time),
          e.kind,
          e.channel,
          String(e.size),
        ])}
        onClear={async () => {
          await invokeMod('mods:devtools:clear', 'ipc');
        }}
      />

      <span className="ModsSection__Label">IPC konsolu</span>
      <p className="ModsDrawer__Hint">
        Sadece okuyan mod kanalları çağrılabilir; Signal kanalları ve yazan
        kanallar bu listede yok.
      </p>
      <div className="ModsDrawer__AddFormRow">
        <select
          aria-label="IPC kanalı"
          className="ModsDrawer__Input"
          value={channel}
          onChange={e => setChannel(e.target.value)}
        >
          {READONLY_MOD_CHANNELS.map(c => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={async () => {
            const allowed = READONLY_MOD_CHANNELS.find(c => c === channel);
            if (!allowed) {
              return;
            }
            try {
              const value = await invokeMod<unknown>(allowed);
              setResult(JSON.stringify(redactSecrets(value), null, 2) ?? '');
            } catch {
              setResult('Çağrı başarısız.');
            }
          }}
        >
          Çağır
        </button>
      </div>
      {result && (
        <pre className="ModsDevtools__Pre" aria-label="IPC sonucu">
          {result}
        </pre>
      )}
    </div>
  );
}

function MonitorTable({
  label,
  headers,
  rows,
  onClear,
}: {
  label: string;
  headers: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string>>;
  onClear: () => void;
}): JSX.Element {
  return (
    <>
      <div className="ModsDevtools__TableWrap">
        <table className="ModsDevtools__Table" aria-label={label}>
          <thead>
            <tr>
              {headers.map(h => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .slice()
              .reverse()
              .map((cells, i) => (
                // Satırlar sadece eklenir/kırpılır; sıra anahtarı yeterli.
                // oxlint-disable-next-line react/no-array-index-key
                <tr key={i}>
                  {cells.map((cell, j) => (
                    // oxlint-disable-next-line react/no-array-index-key
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={onClear}
      >
        Temizle
      </button>
    </>
  );
}

function FlagsTab(): JSX.Element {
  const remoteConfig = useSelector(getRemoteConfig);
  const [overrides, setOverrides] = useModSetting<Record<string, boolean>>(
    'devtools.flag-overrides',
    {}
  );
  const [filter, setFilter] = useState('');
  const flags = Object.values(remoteConfig)
    .filter(flag => flag != null && flag.name.includes(filter.trim()))
    .sort((a, b) => (a?.name ?? '').localeCompare(b?.name ?? ''));

  return (
    <div className="ModsSection">
      <p className="ModsDrawer__Error" role="note">
        Uyarı: bayraklar Signal sunucusundan gelir. Sunucu tarafını etkileyen
        bayraklar değiştirilemez; yerel override sadece bu cihazda tanı amaçlı
        uyarı gösteren bayraklarda var ve Signal bunları sadece test
        sürümlerinde kullanır.
      </p>
      <input
        aria-label="Bayrak ara"
        className="ModsDrawer__Input"
        placeholder="Bayrak ara"
        value={filter}
        onChange={e => setFilter(e.target.value)}
      />
      <div className="ModsDevtools__TableWrap">
        <table className="ModsDevtools__Table" aria-label="Özellik bayrakları">
          <thead>
            <tr>
              <th>Bayrak</th>
              <th>Sunucu</th>
              <th>Yerel</th>
            </tr>
          </thead>
          <tbody>
            {flags.map(flag => {
              if (!flag) {
                return null;
              }
              const local = overrides[flag.name];
              return (
                <tr key={flag.name}>
                  <td>{flag.name}</td>
                  <td>
                    {flag.enabled
                      ? (flag.value ?? 'açık').slice(0, 40)
                      : 'kapalı'}
                  </td>
                  <td>
                    {SAFE_FLAG_OVERRIDES.includes(flag.name) ? (
                      <select
                        aria-label={`${flag.name} yerel değer`}
                        className="ModsDrawer__Input"
                        value={local == null ? 'server' : String(local)}
                        onChange={e => {
                          const next = { ...overrides };
                          if (e.target.value === 'server') {
                            delete next[flag.name];
                          } else {
                            next[flag.name] = e.target.value === 'true';
                          }
                          void setOverrides(next);
                        }}
                      >
                        <option value="server">Sunucu</option>
                        <option value="true">Açık</option>
                        <option value="false">Kapalı</option>
                      </select>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TABS = {
  general: { label: 'Genel', render: () => <GeneralTab /> },
  logs: { label: 'Log', render: () => <LogTab /> },
  network: { label: 'Ağ', render: () => <NetworkTab /> },
  ipc: { label: 'IPC', render: () => <IpcTab /> },
  flags: { label: 'Bayraklar', render: () => <FlagsTab /> },
} as const;

type TabId = keyof typeof TABS;
const isTabId = (value: string | null): value is TabId =>
  value != null && value in TABS;

function DevtoolsSection(): JSX.Element {
  const [tab, setTab] = useState<TabId>('general');
  return (
    <div className="ModsSection ModsDevtools">
      <AxoSegmentedControl.Root
        label="Geliştirici sekmeleri"
        variant="track"
        width="full"
        itemWidth="equal"
        value={tab}
        onValueChange={value => {
          if (isTabId(value)) {
            setTab(value);
          }
        }}
      >
        {Object.entries(TABS).map(([id, { label }]) => (
          <AxoSegmentedControl.Item key={id} value={id}>
            <AxoSegmentedControl.ItemText>{label}</AxoSegmentedControl.ItemText>
          </AxoSegmentedControl.Item>
        ))}
      </AxoSegmentedControl.Root>
      {TABS[tab].render()}
    </div>
  );
}

registerModSection({
  id: 'devtools',
  title: 'Geliştirici',
  icon: 'settings-alt',
  order: 900,
  render: () => <DevtoolsSection />,
});
