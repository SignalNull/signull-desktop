// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import type { JSX } from 'react';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  SYNC_BATCH_LOGS_KEY,
  SYNC_BATCH_TASK_REMOVAL_KEY,
  SYNC_COALESCE_UI_KEY,
  SYNC_PROGRESS_KEY,
} from './keys.std.ts';
import {
  formatDuration,
  isBacklogStats,
  SYNC_LAST_BACKLOG_KEY,
} from './stats.std.ts';

type Toggle = Readonly<{
  key: string;
  label: string;
  hint: string;
  fallback: boolean;
}>;

const TOGGLES: ReadonlyArray<Toggle> = [
  {
    key: SYNC_COALESCE_UI_KEY,
    label: 'Açılışta sohbet listesi güncellemelerini birleştir',
    hint: 'Bekleyen mesajlar bitene kadar liste 250 ms aralıklarla güncellenir. Mesajlar ve okundu bilgileri aynen işlenir.',
    fallback: true,
  },
  {
    key: SYNC_BATCH_LOGS_KEY,
    label: 'Açılışta log satırlarını toplu yaz',
    hint: 'Bekleyen mesajlar işlenirken log dosyasına satır satır yerine 250 ms aralıklarla yazılır. Uygulama çökerse son satırlar kaybolabilir (mesajlar etkilenmez).',
    fallback: false,
  },
  {
    key: SYNC_BATCH_TASK_REMOVAL_KEY,
    label: 'Tamamlanan senkron görevlerini toplu sil',
    hint: 'Okundu/teslim bilgisi ve okundu senkronu görevleri işlendikten sonra veritabanından tek tek değil toplu silinir. Silme yazılmadan kapanırsa görev sonraki açılışta yeniden işlenir.',
    fallback: false,
  },
  {
    key: SYNC_PROGRESS_KEY,
    label: 'İlerleme göstergesi',
    hint: 'Bekleyen mesajlar işlenirken altta küçük bir durum yazısı gösterir.',
    fallback: true,
  },
];

function ToggleRow({ toggle }: { toggle: Toggle }): JSX.Element {
  const [checked, setChecked] = useModSetting(toggle.key, toggle.fallback);
  const id = `SyncMods__${toggle.key.replace(/\W/g, '-')}`;
  return (
    <div className="SyncMods__Row">
      <div className="SyncMods__RowText">
        <label id={id} htmlFor={`${id}-switch`}>
          {toggle.label}
        </label>
        <p className="ModsDrawer__Hint">{toggle.hint}</p>
      </div>
      <AxoSwitch.Root
        id={`${id}-switch`}
        labelledby={id}
        checked={checked}
        onCheckedChange={setChecked}
      />
    </div>
  );
}

function LastBacklog(): JSX.Element {
  const [stats] = useModSetting<unknown>(SYNC_LAST_BACKLOG_KEY, null);
  if (!isBacklogStats(stats)) {
    return <p className="ModsDrawer__Hint">Henüz ölçüm yok.</p>;
  }
  return (
    <dl className="SyncMods__Stats" aria-label="Son açılış">
      <dt>Bekleyen zarf</dt>
      <dd>{stats.count.toLocaleString('tr-TR')}</dd>
      <dt>Açılıştan hazır olana kadar</dt>
      <dd>{formatDuration(stats.totalMs)}</dd>
      <dt>Mesaj işleme</dt>
      <dd>{formatDuration(stats.processingMs)}</dd>
      <dt>Ölçüm zamanı</dt>
      <dd>{new Date(stats.at).toLocaleString('tr-TR')}</dd>
    </dl>
  );
}

function SyncSection(): JSX.Element {
  return (
    <div className="ModsSection">
      <span className="ModsSection__Label">Son açılış</span>
      <LastBacklog />
      <span className="ModsSection__Label">Hızlandırma</span>
      {TOGGLES.map(toggle => (
        <ToggleRow key={toggle.key} toggle={toggle} />
      ))}
    </div>
  );
}

registerModSection({
  id: 'sync',
  title: 'Senkronizasyon',
  icon: 'arrow-clockwise',
  order: 850,
  render: () => <SyncSection />,
});
