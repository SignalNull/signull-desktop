// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Aramalar" bölümü: 147 (istatistik), 149 (bas-konuş), 158 (sessizlik önerisi).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { JSX, ReactNode } from 'react';

import { AxoButton } from '../../axo/AxoButton.dom.tsx';
import { ExperimentalAxoSegmentedControl as AxoSegmentedControl } from '../../axo/AxoSegmentedControl.dom.tsx';
import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  CALLS_SETTINGS,
  DEFAULT_GATE_THRESHOLD,
  DEFAULT_PTT_KEY,
  GATE_HOLD_MS,
  isGateThreshold,
  isValidPttKey,
  pttKeyLabel,
} from './calls.std.ts';
import {
  computeCallStats,
  formatDuration,
  formatPercent,
} from './stats.std.ts';

const MAX_LISTED_PEERS = 10;
const NO_HISTORY = {};

const THRESHOLD_LABELS: Record<string, string> = {
  '0.25': 'Düşük',
  '0.5': 'Orta',
  '0.75': 'Yüksek',
};

function subscribeStore(fn: () => void): () => void {
  return window.reduxStore?.subscribe(fn) ?? (() => undefined);
}

function peerTitle(peerId: string): string {
  return (
    window.ConversationController?.get(peerId)?.getTitle() ?? 'Bağlantılı arama'
  );
}

function SwitchRow(props: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <div className="ModsCalls__Row">
      <label className="ModsSection__Label" htmlFor={props.id}>
        {props.label}
      </label>
      <AxoSwitch.Root
        id={props.id}
        checked={props.checked}
        onCheckedChange={props.onChange}
      />
    </div>
  );
}

function Stat(props: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="ModsCalls__Stat">
      <dt>{props.label}</dt>
      <dd>{props.children}</dd>
    </div>
  );
}

function CallStatsView(): JSX.Element {
  const history = useSyncExternalStore(
    subscribeStore,
    () =>
      window.reduxStore?.getState().callHistory.callHistoryByCallId ??
      NO_HISTORY
  );
  const stats = useMemo(
    () => computeCallStats(Object.values(history)),
    [history]
  );
  if (stats.total === 0) {
    return <p className="ModsDrawer__Hint">Arama geçmişi boş.</p>;
  }
  return (
    <>
      <dl className="ModsCalls__Stats" aria-label="Arama özeti">
        <Stat label="Toplam">{stats.total}</Stat>
        <Stat label="Sesli">{stats.audio}</Stat>
        <Stat label="Görüntülü">{stats.video}</Stat>
        <Stat label="Grup">{stats.group}</Stat>
        <Stat label="Gelen">{stats.incoming}</Stat>
        <Stat label="Giden">{stats.outgoing}</Stat>
        <Stat label="Cevapsız">
          {stats.missed} ({formatPercent(stats.missedRate)})
        </Stat>
        <Stat label="Süre">
          {stats.knownDurationCount > 0
            ? formatDuration(stats.durationMs)
            : 'Bilinmiyor'}
        </Stat>
      </dl>
      <p className="ModsDrawer__Hint">
        Signal aramanın bitiş zamanını sadece yedekten gelen kayıtlarda tutar;
        süre {stats.knownDurationCount} aramadan hesaplandı. Cevapsız oranı
        gelen aramalara göredir.
      </p>
      <table className="ModsCalls__Table" aria-label="Kişi başına aramalar">
        <thead>
          <tr>
            <th scope="col">Kişi</th>
            <th scope="col">Arama</th>
            <th scope="col">Cevapsız</th>
            <th scope="col">Süre</th>
          </tr>
        </thead>
        <tbody>
          {stats.perPeer.slice(0, MAX_LISTED_PEERS).map(peer => (
            <tr key={peer.peerId}>
              <td>{peerTitle(peer.peerId)}</td>
              <td>{peer.total}</td>
              <td>{peer.missed}</td>
              <td>
                {peer.durationMs > 0 ? formatDuration(peer.durationMs) : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function PttKeyPicker(): JSX.Element {
  const [key, setKey] = useModSetting<unknown>(
    CALLS_SETTINGS.pttKey,
    DEFAULT_PTT_KEY
  );
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string>();
  const current = isValidPttKey(key) ? key : DEFAULT_PTT_KEY;

  useEffect(() => {
    if (!capturing) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setCapturing(false);
      if (event.code === 'Escape') {
        return;
      }
      if (!isValidPttKey(event.code)) {
        setError('Bu tuş kullanılamaz. Başka bir tuş seçin.');
        return;
      }
      setError(undefined);
      void setKey(event.code);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturing, setKey]);

  return (
    <>
      <div className="ModsCalls__Row">
        <span className="ModsSection__Label">
          Tuş: <kbd className="ModsCalls__Kbd">{pttKeyLabel(current)}</kbd>
        </span>
        <AxoButton.Root
          variant="subtle-secondary"
          size="md"
          onClick={() => {
            setError(undefined);
            setCapturing(true);
          }}
        >
          {capturing ? 'Bir tuşa basın…' : 'Tuş ata'}
        </AxoButton.Root>
      </div>
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function CallsSection(): JSX.Element {
  const [statsOn, setStatsOn] = useModSetting(CALLS_SETTINGS.stats, false);
  const [pttOn, setPttOn] = useModSetting(CALLS_SETTINGS.ptt, false);
  const [gateOn, setGateOn] = useModSetting(CALLS_SETTINGS.gate, false);
  const [threshold, setThreshold] = useModSetting<unknown>(
    CALLS_SETTINGS.gateThreshold,
    DEFAULT_GATE_THRESHOLD
  );
  const thresholdValue = String(
    isGateThreshold(threshold) ? threshold : DEFAULT_GATE_THRESHOLD
  );

  return (
    <div className="ModsSection">
      <SwitchRow
        id="ModsCalls__Stats"
        label="Arama istatistikleri"
        checked={statsOn}
        onChange={next => setStatsOn(next)}
      />
      <p className="ModsDrawer__Hint">
        Signal&apos;in arama geçmişinden bu cihazda hesaplanır; hiçbir yere
        gönderilmez ve ayrıca saklanmaz.
      </p>
      {statsOn && <CallStatsView />}

      <hr className="ModsDrawer__Divider" />

      <SwitchRow
        id="ModsCalls__Ptt"
        label="Bas-konuş"
        checked={pttOn}
        onChange={next => setPttOn(next)}
      />
      <p className="ModsDrawer__Hint">
        Arama başlayınca mikrofon kapanır; tuş basılıyken açılır, bırakınca
        kapanır. Sadece Signal penceresi odaktayken çalışır: başka bir pencereye
        geçince mikrofon kapanır. Yazı alanındayken tuş yok sayılır.
      </p>
      {pttOn && <PttKeyPicker />}

      <hr className="ModsDrawer__Divider" />

      <SwitchRow
        id="ModsCalls__Gate"
        label="Sessizlik önerisi"
        checked={gateOn}
        onChange={next => setGateOn(next)}
      />
      <p className="ModsDrawer__Hint">
        Gerçek gürültü kapısı mümkün değil: arama sesi Signal&apos;in yerel ses
        motorunda (RingRTC) işleniyor ve uygulamaya ses örneği verilmiyor. Bunun
        yerine mikrofon açıkken ses seviyesi {GATE_HOLD_MS / 1000} saniye
        boyunca eşiğin altında kalırsa susturma önerilir. Mikrofon kendiliğinden
        açılmaz.
      </p>
      {gateOn && (
        <AxoSegmentedControl.Root
          label="Eşik"
          variant="track"
          width="full"
          itemWidth="equal"
          value={thresholdValue}
          onValueChange={value => {
            const next = Number(value);
            if (isGateThreshold(next)) {
              void setThreshold(next);
            }
          }}
        >
          {Object.entries(THRESHOLD_LABELS).map(([value, label]) => (
            <AxoSegmentedControl.Item key={value} value={value}>
              <AxoSegmentedControl.ItemText>
                {label}
              </AxoSegmentedControl.ItemText>
            </AxoSegmentedControl.Item>
          ))}
        </AxoSegmentedControl.Root>
      )}
    </div>
  );
}

registerModSection({
  id: 'calls',
  title: 'Aramalar',
  icon: 'phone',
  order: 650,
  render: () => <CallsSection />,
});
