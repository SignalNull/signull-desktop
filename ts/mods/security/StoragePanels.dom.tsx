// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 75 ağ paneli + 76 proxy, 84 depolama paneli, 85 medya temizliği, 87 DB bakımı.
import { useEffect, useState } from 'react';
import type { JSX } from 'react';
import { useSelector } from 'react-redux';

import { AxoAlertDialog } from '../../axo/dialogs/AxoAlertDialog.dom.tsx';
import {
  getIsClockSkewTooMuch,
  getNetworkIsOnline,
  getNetworkIsOutage,
} from '../../state/selectors/network.dom.ts';
import type { SocketStatuses } from '../../textsecure/SocketManager.preload.ts';
import { SocketStatus } from '../../types/SocketStatus.std.ts';
import { useModSetting } from '../registry.dom.ts';
import { invokeMod } from '../settings.sandbox.ts';
import { errorText } from './LockPanel.dom.tsx';
import { parseProxyUrl } from './proxyUrl.std.ts';
import type { CleanupFilter } from './sql.std.ts';
import type { CleanupPreview, StorageEntry } from './storage.preload.ts';
import { getStorageApi } from './storageApi.std.ts';
import { PROXY_KEY, formatBytes } from './types.std.ts';

const SOCKET_LABELS: Record<SocketStatus, string> = {
  [SocketStatus.CONNECTING]: 'Bağlanıyor',
  [SocketStatus.OPEN]: 'Bağlı',
  [SocketStatus.CLOSING]: 'Kapanıyor',
  [SocketStatus.CLOSED]: 'Kapalı',
};
const POLL_MS = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;
const AGE_CHOICES = [30, 90, 180, 365];
const VISIBLE_ROWS = 50;

function hostOf(url: string | undefined): string {
  if (!url) {
    return 'Yok';
  }
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'Geçersiz';
  }
}

function useSocketStatus(): SocketStatuses | undefined {
  const [status, setStatus] = useState<SocketStatuses>();
  useEffect(() => {
    const read = () => setStatus(window.getSocketStatus());
    read();
    const timer = setInterval(read, POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return status;
}

function socketLine(info: SocketStatuses['authenticated'] | undefined) {
  if (!info) {
    return '…';
  }
  const since = info.lastConnectionTimestamp
    ? `, son bağlantı ${new Date(info.lastConnectionTimestamp).toLocaleTimeString('tr-TR')}`
    : '';
  return `${SOCKET_LABELS[info.status]}${since}`;
}

export function NetworkPanel(): JSX.Element {
  const status = useSocketStatus();
  const isOnline = useSelector(getNetworkIsOnline);
  const isOutage = useSelector(getNetworkIsOutage);
  const hasClockSkew = useSelector(getIsClockSkewTooMuch);
  const [saved] = useModSetting<string | null>(PROXY_KEY, null);
  const [proxy, setProxy] = useState(saved ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const { config } = window.SignalContext;

  const rows: ReadonlyArray<[string, string]> = [
    ['İnternet', isOnline ? 'Çevrimiçi' : 'Çevrimdışı'],
    ['Kimlikli websocket', socketLine(status?.authenticated)],
    ['Anonim websocket', socketLine(status?.unauthenticated)],
    ['Signal kesintisi', isOutage ? 'Bildirildi' : 'Yok'],
    ['Saat kayması', hasClockSkew ? 'Var, saatini kontrol et' : 'Yok'],
    ['Sohbet sunucusu', hostOf(config.serverUrl)],
    ['Depolama sunucusu', hostOf(config.storageUrl)],
    [
      'CDN',
      [config.cdnUrl0, config.cdnUrl2, config.cdnUrl3].map(hostOf).join(', '),
    ],
    ['Arama (SFU)', hostOf(config.sfuUrl)],
    ['Etkin proxy', hostOf(config.proxyUrl)],
  ];

  const save = async () => {
    setError('');
    setMessage('');
    const value = proxy.trim();
    if (value) {
      const check = parseProxyUrl(value);
      if (!check.ok) {
        setError(check.error);
        return;
      }
    }
    try {
      const result = await invokeMod<Readonly<{ ok: boolean; error?: string }>>(
        'mods:security:proxy-set',
        value || null
      );
      if (result.ok) {
        setMessage('Kaydedildi. Signal yeniden başlayınca geçerli olur.');
      } else {
        setError(result.error ?? 'Kaydedilemedi');
      }
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Ağ</h3>
      <dl className="ModsSecurity__Table">
        {rows.map(([label, value]) => (
          <div key={label} className="ModsSecurity__TableRow">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <label className="ModsSection__Label" htmlFor="ModsSecurity__Proxy">
        Proxy adresi (http, https, socks5)
      </label>
      <div className="ModsDrawer__AddFormRow">
        <input
          id="ModsSecurity__Proxy"
          className="ModsDrawer__Input"
          placeholder="socks5://127.0.0.1:9050"
          maxLength={512}
          value={proxy}
          onChange={e => setProxy(e.target.value)}
        />
        <button type="button" className="ModsDrawer__Button" onClick={save}>
          Kaydet
        </button>
      </div>
      {message && (
        <div className="ModsDrawer__AddFormRow">
          <p className="ModsDrawer__Hint" role="status">
            {message}
          </p>
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() => window.SignalContext.restartApp()}
          >
            Yeniden başlat
          </button>
        </div>
      )}
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
      <p className="ModsDrawer__Hint">
        Boş bırakıp kaydedersen proxy kaldırılır. Kullanıcı adı/parola içeren
        proxy adresleri güvenlik nedeniyle kabul edilmez.
      </p>
    </div>
  );
}

type PendingCleanup = Readonly<{ label: string; preview: CleanupPreview }>;

export function StoragePanel(): JSX.Element {
  const [entries, setEntries] = useState<ReadonlyArray<StorageEntry>>();
  const [age, setAge] = useState(90);
  const [pending, setPending] = useState<PendingCleanup>();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const guard = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy('');
  };

  const refresh = () =>
    guard('Hesaplanıyor…', async () => {
      setEntries(await getStorageApi().getStorageByConversation());
    });

  const prepare = (label: string, filter: CleanupFilter) =>
    guard('Hazırlanıyor…', async () => {
      const preview = await getStorageApi().previewCleanup(filter);
      if (preview.count === 0) {
        setMessage(`${label}: silinecek yerel ek yok.`);
      } else {
        setPending({ label, preview });
      }
    });

  const confirmCleanup = (cleanup: PendingCleanup) => {
    setPending(undefined);
    void guard('Siliniyor…', async () => {
      const done = await getStorageApi().runCleanup(
        cleanup.preview.rows,
        (count: number) =>
          setBusy(`Siliniyor… ${count}/${cleanup.preview.count}`)
      );
      setMessage(`${done} ek bu cihazdan silindi.`);
      if (entries) {
        setEntries(await getStorageApi().getStorageByConversation());
      }
    });
  };

  const total = entries?.reduce((sum, e) => sum + e.bytes, 0) ?? 0;

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Depolama</h3>
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          disabled={busy !== ''}
          onClick={refresh}
        >
          Sohbetlere göre hesapla
        </button>
      </div>
      {entries && (
        <>
          <p className="ModsDrawer__Hint">
            İndirilmiş ekler toplamı: {formatBytes(total)} ({entries.length}{' '}
            sohbet)
          </p>
          <ul className="ModsSecurity__List" aria-label="Sohbetlere göre ekler">
            {entries.slice(0, VISIBLE_ROWS).map(entry => (
              <li key={entry.conversationId} className="ModsSecurity__ListRow">
                <span className="ModsSecurity__ListTitle">{entry.title}</span>
                <span className="ModsSecurity__ListMeta">
                  {entry.count} ek · {formatBytes(entry.bytes)}
                </span>
                <button
                  type="button"
                  className="ModsDrawer__Button ModsDrawer__Button--secondary"
                  disabled={busy !== ''}
                  aria-label={`${entry.title} eklerini temizle`}
                  onClick={() =>
                    prepare(`“${entry.title}” sohbetinin ekleri`, {
                      conversationId: entry.conversationId,
                      olderThan: null,
                    })
                  }
                >
                  Temizle
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <label className="ModsSection__Label" htmlFor="ModsSecurity__Age">
        Eskimiş ekleri temizle (tüm sohbetler)
      </label>
      <div className="ModsDrawer__AddFormRow">
        <select
          id="ModsSecurity__Age"
          className="ModsDrawer__Input"
          value={age}
          onChange={e => setAge(Number(e.target.value))}
        >
          {AGE_CHOICES.map(days => (
            <option key={days} value={days}>
              {days} günden eski
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={busy !== ''}
          onClick={() =>
            prepare(`${age} günden eski ekler`, {
              conversationId: null,
              olderThan: Date.now() - age * DAY_MS,
            })
          }
        >
          Önizle ve temizle
        </button>
      </div>

      <h3 className="ModsSecurity__Heading">Veritabanı bakımı</h3>
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={busy !== ''}
          onClick={() =>
            guard('Denetleniyor…', async () => {
              const ok = await getStorageApi().checkDatabaseIntegrity();
              setMessage(
                ok
                  ? 'Bütünlük denetimi: sorun bulunmadı.'
                  : 'Bütünlük denetimi: sorun bulundu. Ayrıntılar hata ayıklama günlüğünde.'
              );
            })
          }
        >
          Bütünlük denetimi
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={busy !== ''}
          onClick={() =>
            guard('Sıkıştırılıyor (VACUUM)…', async () => {
              const result = await getStorageApi().vacuumDatabase();
              setMessage(
                `VACUUM tamam: ${formatBytes(result.beforeBytes)} → ${formatBytes(result.afterBytes)}`
              );
            })
          }
        >
          Sıkıştır (VACUUM)
        </button>
      </div>

      {busy && (
        <p className="ModsDrawer__Hint" role="status">
          {busy}
        </p>
      )}
      {message && (
        <p className="ModsDrawer__Hint" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}

      <AxoAlertDialog.Root
        open={pending != null}
        onOpenChange={open => {
          if (!open) {
            setPending(undefined);
          }
        }}
      >
        <AxoAlertDialog.Content escape="cancel-is-noop">
          <AxoAlertDialog.Body>
            <AxoAlertDialog.Title>
              Ekler kalıcı olarak silinsin mi?
            </AxoAlertDialog.Title>
            <AxoAlertDialog.Description>
              {pending
                ? `${pending.label}: ${pending.preview.count} ek, yaklaşık ${formatBytes(pending.preview.bytes)}${pending.preview.truncated ? ' (bir seferde en fazla bu kadar)' : ''}. ` +
                  'Ekler bu cihazdan silinir ve mesajlardan kaldırılır; yazılar kalır. ' +
                  'Bu işlem geri alınamaz. Telefonun ve bağlı diğer cihazlar etkilenmez.'
                : ''}
            </AxoAlertDialog.Description>
          </AxoAlertDialog.Body>
          <AxoAlertDialog.Footer>
            <AxoAlertDialog.Cancel>Vazgeç</AxoAlertDialog.Cancel>
            <AxoAlertDialog.Action
              variant="strong-destructive"
              onClick={() => {
                if (pending) {
                  confirmCleanup(pending);
                }
              }}
            >
              Kalıcı olarak sil
            </AxoAlertDialog.Action>
          </AxoAlertDialog.Footer>
        </AxoAlertDialog.Content>
      </AxoAlertDialog.Root>
    </div>
  );
}
