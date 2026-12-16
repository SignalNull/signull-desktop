// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Çekirdek yan panel bölümleri (order 20-60): profil (211-215, 218), mod
// yöneticisi (233, 236), sağlık (234, 235, 238), performans (239), deneysel (243).
// Bütün metinler React ile düz metin; innerHTML yok.
import {
  permissionCard,
  permissionKey,
  permissionReview,
} from './permissions.std.ts';
import { useEffect, useState } from 'react';
import type { FormEvent, JSX, ReactNode } from 'react';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import {
  openModSection,
  registerModSection,
  useModSections,
  useModSetting,
} from '../registry.dom.ts';
import type { ModResult } from '../runner.std.ts';
import { invokeMod, onMod } from '../settings.sandbox.ts';
import {
  CORE_KEY,
  HEALTH_SECTION_ID,
  parseDisabledMods,
  parseProfileBadge,
  parseProfileColor,
  parseQuarantined,
  PROFILE_COLORS,
  PROTECTED_MOD_IDS,
  QUARANTINE_KEY,
  QUARANTINE_THRESHOLD,
} from './core.std.ts';
import type {
  CompatReport,
  CompatStatus,
  CrashRecord,
  ModHealth,
  ProfileColorId,
} from './core.std.ts';
import { MOD_HOOKS } from './hooks.generated.std.ts';

function useInvoke<T>(
  channel: `mods:${string}`,
  refreshOn?: `mods:${string}`
): [T | undefined, () => Promise<void>] {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const next = await invokeMod<T>(channel);
      if (alive) {
        setValue(next);
      }
    };
    void load();
    const off = refreshOn ? onMod(refreshOn, load) : undefined;
    return () => {
      alive = false;
      off?.();
    };
  }, [channel, refreshOn]);
  return [value, async () => setValue(await invokeMod<T>(channel))];
}

function Toggle({
  checked,
  label,
  hint,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <div className="ModsCore__Toggle">
      <label className="ModsCore__ToggleRow">
        <span>{label}</span>
        <AxoSwitch.Root
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </label>
      {hint && <p className="ModsDrawer__Hint">{hint}</p>}
    </div>
  );
}

function SettingToggle({
  settingKey,
  label,
  hint,
}: {
  settingKey: string;
  label: ReactNode;
  hint?: ReactNode;
}): JSX.Element {
  const [on, setOn] = useModSetting<boolean>(settingKey, false);
  return (
    <Toggle
      checked={on}
      label={label}
      hint={hint}
      onChange={async next => {
        await setOn(next);
      }}
    />
  );
}

// --- Profil (211, 212, 213, 214, 215, 218) -----------------------------------

type ProfileInfo = Readonly<{
  profile: string;
  dataFolder: string;
  activeProxy: boolean;
  savedProxyValid: boolean;
  theme: string;
}>;

type LoginItem = Readonly<{
  id: string;
  supported: boolean;
  openAtLogin: boolean;
}>;

function ColorPicker(): JSX.Element {
  const [raw, setColor] = useModSetting<unknown>(CORE_KEY.profileColor, null);
  const color = parseProfileColor(raw);
  const options: ReadonlyArray<
    Readonly<{ id: ProfileColorId | null; label: string; value: string }>
  > = [
    { id: null, label: 'Yok', value: 'transparent' },
    ...Object.entries(PROFILE_COLORS).map(([id, c]) => ({
      id: id as ProfileColorId,
      label: c.label,
      value: c.value,
    })),
  ];
  return (
    <div
      className="ModsCore__Swatches"
      role="radiogroup"
      aria-label="Profil rengi"
    >
      {options.map(({ id, label, value }) => (
        <button
          key={id ?? 'none'}
          type="button"
          role="radio"
          aria-checked={color === id}
          aria-label={label}
          title={label}
          className="ModsCore__Swatch"
          style={{ background: value }}
          onClick={async () => {
            await setColor(id);
          }}
        />
      ))}
    </div>
  );
}

function BadgeInput(): JSX.Element {
  const [raw, setBadge] = useModSetting<unknown>(CORE_KEY.profileBadge, null);
  const [draft, setDraft] = useState(parseProfileBadge(raw) ?? '');
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() === '') {
      await setBadge(null);
      setError('');
      return;
    }
    const badge = parseProfileBadge(draft);
    if (!badge) {
      setError('En fazla 4 harf veya rakam.');
      return;
    }
    setError('');
    setDraft(badge);
    await setBadge(badge);
  };
  return (
    <form className="ModsDrawer__AddFormRow" onSubmit={submit}>
      <input
        id="ModsCore__Badge"
        className="ModsDrawer__Input"
        value={draft}
        maxLength={4}
        placeholder="ör. İŞ"
        onChange={e => setDraft(e.target.value)}
      />
      <button type="submit" className="ModsDrawer__Button">
        Kaydet
      </button>
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function ProxyInput({ info }: { info: ProfileInfo }): JSX.Element {
  const [saved] = useModSetting<string>(CORE_KEY.proxyUrl, '');
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState('');
  const save = async (value: string) => {
    try {
      await invokeMod('mods:core:set-proxy', value);
      setError('');
      setDraft(value);
    } catch {
      setError('Geçersiz adres. Örnek: socks5://127.0.0.1:9050');
    }
  };
  const restartNeeded = info.activeProxy !== (saved !== '');
  return (
    <>
      <form
        className="ModsDrawer__AddFormRow"
        onSubmit={async e => {
          e.preventDefault();
          await save(draft.trim());
        }}
      >
        <input
          id="ModsCore__Proxy"
          className="ModsDrawer__Input"
          value={draft}
          maxLength={256}
          placeholder="http://, https:// veya socks5://host:port"
          onChange={e => setDraft(e.target.value)}
        />
        <button type="submit" className="ModsDrawer__Button">
          Kaydet
        </button>
        {saved && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={async () => {
              await save('');
            }}
          >
            Temizle
          </button>
        )}
      </form>
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
      <p className="ModsDrawer__Hint">
        {info.activeProxy
          ? 'Bu oturumda proxy etkin.'
          : 'Bu oturumda mod proxy’si yok (Signal HTTPS_PROXY ortam değişkenini kullanır).'}{' '}
        Sadece bu profile uygulanır; değişiklik yeniden başlatınca geçerli olur.
      </p>
      {restartNeeded && <RestartBanner />}
    </>
  );
}

function LoginItems(): JSX.Element {
  const [items, refresh] = useInvoke<ReadonlyArray<LoginItem>>(
    'mods:profiles:login-items',
    'mods:profiles:changed'
  );
  const [hide] = useModSetting('studio.hide-profiles', false);
  const [present] = useModSetting('studio.present', false);
  if (!items) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  if (!items.some(i => i.supported)) {
    return (
      <p className="ModsDrawer__Hint">
        Ek profil yok veya bu sistem desteklemiyor (sadece Windows). Varsayılan
        profil Signal ayarlarındaki “Bilgisayar açılınca aç” ile yönetilir.
      </p>
    );
  }
  return (
    <>
      {items
        .filter(i => i.supported)
        .map((item, index) => (
          <Toggle
            key={item.id}
            checked={item.openAtLogin}
            label={
              hide || present ? `Hesap ${index + 1}` : `${item.id} profili`
            }
            onChange={async next => {
              await invokeMod('mods:profiles:set-login-item', item.id, next);
              await refresh();
            }}
          />
        ))}
      <p className="ModsDrawer__Hint">
        Seçilen profiller Windows açılışında tepside başlar. Varsayılan profil
        Signal ayarlarından yönetilir.
      </p>
    </>
  );
}

function ProfileSection(): JSX.Element {
  const [info] = useInvoke<ProfileInfo>('mods:core:profile-info');
  const [present] = useModSetting('studio.present', false);
  if (!info) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  return (
    <div className="ModsSection">
      {present ? (
        <p className="ModsDrawer__Hint">
          Sunum profili açık: profil adı ve veri klasörü gizli.
        </p>
      ) : (
        <p className="ModsDrawer__Hint">
          Bu pencere: <strong>{info.profile}</strong> profili (veri klasörü{' '}
          {info.dataFolder}).
        </p>
      )}

      <span className="ModsSection__Label">Renk ve rozet</span>
      <ColorPicker />
      <label className="ModsDrawer__Hint" htmlFor="ModsCore__Badge">
        Rozet: yan panelde ve sol alttaki hesap düğmesinde görünür.
      </label>
      <BadgeInput />

      <span className="ModsSection__Label">Tema</span>
      <p className="ModsDrawer__Hint">
        Bu profilin teması:{' '}
        <strong>
          {info.theme === 'none' ? 'Signal varsayılanı' : info.theme}
        </strong>
        . Her profilin kendi mods.json dosyası var; tema ve diğer mod ayarları
        profiller arasında paylaşılmaz.
      </p>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary ModsCore__Start"
        onClick={() => openModSection('theme')}
      >
        Temayı değiştir
      </button>

      <span className="ModsSection__Label">Hesaplar arası</span>
      <SettingToggle
        settingKey={CORE_KEY.singleWindow}
        label="Tek pencerede geçiş"
        hint="Başka hesaba geçince o hesabın penceresi bu pencerenin yerinde açılır, bu pencere gizlenir. Signal tek pencerede iki hesabı aynı anda taşıyamaz; her hesap ayrı süreçte çalışmaya devam eder."
      />
      <SettingToggle
        settingKey={CORE_KEY.crossProfileNotify}
        label="Diğer hesaplarda yeni mesaj bildirimi"
        hint="Sadece hesap adı ve yeni mesaj sayısı gösterilir, içerik gösterilmez."
      />

      <span className="ModsSection__Label">Başlangıçta açılacak profiller</span>
      <LoginItems />

      <label className="ModsSection__Label" htmlFor="ModsCore__Proxy">
        Proxy
      </label>
      <ProxyInput info={info} />
    </div>
  );
}

// --- Mod yöneticisi (233, 236) -----------------------------------------------

function RestartBanner(): JSX.Element {
  return (
    <div className="ModsCore__Banner" role="status">
      <span>Değişikliğin geçerli olması için yeniden başlatma gerekiyor.</span>
      <button
        type="button"
        className="ModsDrawer__Button"
        onClick={async () => {
          await invokeMod('mods:core:restart');
        }}
      >
        Yeniden başlat
      </button>
    </div>
  );
}

type ModRow = Readonly<{
  id: string;
  side: 'main' | 'renderer';
  result: ModResult;
}>;

function rowsOf(health: ModHealth): ReadonlyArray<ModRow> {
  return [
    ...health.main.map(result => ({
      id: result.id,
      side: 'main' as const,
      result,
    })),
    ...health.renderer.map(result => ({
      id: result.id,
      side: 'renderer' as const,
      result,
    })),
  ];
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every(x => b.has(x));

function SettingsTransfer(): JSX.Element {
  const [secure, setSecure] = useState(false);
  const [secret, setSecret] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={secure}
          onChange={() => {
            setSecret('');
            setAgain('');
            setSecure(!secure);
          }}
        />{' '}
        Parolalı SigNull yedeği
      </label>
      {secure && (
        <>
          <input
            className="ModsDrawer__Input"
            type="password"
            maxLength={256}
            autoComplete="off"
            placeholder="Yedek parolası · en az 12 karakter"
            value={secret}
            onChange={e => setSecret(e.target.value)}
          />
          <input
            type="password"
            className="ModsDrawer__Input"
            autoComplete="off"
            placeholder="Dışa aktarırken parolayı tekrarla"
            maxLength={256}
            value={again}
            onChange={e => setAgain(e.target.value)}
          />
        </>
      )}
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            setError('');
            setMessage('');
            if (secure && (secret.length < 12 || secret !== again)) {
              setError('En az 12 karakterli iki eşleşen parola gir.');
              return;
            }
            let done = false;
            try {
              done = await invokeMod<boolean>(
                'mods:core:export-settings',
                secure ? secret : undefined
              );
              setSecret('');
              setAgain('');
            } catch {
              setError('Yedek kaydedilemedi.');
              return;
            }
            setMessage(done ? 'Ayarlar dışa aktarıldı.' : '');
          }}
        >
          Dışa aktar
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            setError('');
            try {
              const result = await invokeMod<{
                imported: number;
                skipped: ReadonlyArray<string>;
              } | null>(
                'mods:core:import-settings',
                secure ? secret : undefined
              );
              setSecret('');
              setAgain('');
              setMessage(
                result
                  ? `${result.imported} ayar içe aktarıldı${result.skipped.length ? `, ${result.skipped.length} atlandı` : ''}.`
                  : ''
              );
            } catch {
              setMessage('');
              setError('Dosya veya parola geçersiz ya da yedek çok büyük.');
            }
          }}
        >
          İçe aktar
        </button>
      </div>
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
      <p className="ModsDrawer__Hint">
        Bu profilin mods.json ayarları. Dosya yolları, parola türevleri ve proxy
        dışa aktarılmaz; içe aktarmadan önce onay istenir.
      </p>
    </>
  );
}

// 61: izin kartı. Mod etkinleştirilmeden (veya yeni erişim onaylanmadan) önce
// beyanı tek ekranda gösterir.
function PermissionCard({
  id,
  side,
  grants,
  onConfirm,
  onCancel,
}: {
  id: string;
  side: ModRow['side'];
  grants: ReadonlyArray<string>;
  onConfirm: (newGrants: ReadonlyArray<string>) => void;
  onCancel: () => void;
}): JSX.Element {
  const items = permissionCard(id, grants);
  return (
    <section className="ModsCore__Card" aria-label={`İzin kartı: ${id}`}>
      <h3 className="ModsSection__Label">
        İzin kartı: <code>{id}</code>
      </h3>
      <p className="ModsDrawer__Hint">
        Çalıştığı yer: {side === 'main' ? 'ana süreç' : 'uygulama penceresi'}
      </p>
      {items.length === 0 ? (
        <p>Dosya, mesaj veya ağ erişimi beyan edilmedi.</p>
      ) : (
        <ul className="ModsCore__List" aria-label="Beyan edilen erişimler">
          {items.map(item => (
            <li key={item.key}>
              <strong>{item.label}</strong>
              {item.approved ? ' · onaylı' : ' · yeni, onay bekliyor'}
              <span className="ModsDrawer__RowSub">{item.detail}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="ModsDrawer__Hint" role="note">
        Bu beyan modun kodu incelenerek yazılmıştır, teknik olarak zorlanmaz.
        Modlar uygulamaya derlenmiştir ve Signal ile aynı süreçte, aynı
        yetkilerle çalışır; işletim sistemi düzeyinde yalıtım (sandbox) yoktur.
        Bir mod beyanı dışında da dosyalara, mesajlara veya ağa erişebilir.
        Dışarıdan kod paketi yüklenmez.
      </p>
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={() =>
            onConfirm(items.filter(i => !i.approved).map(i => i.key))
          }
        >
          Onayla ve etkinleştir
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </section>
  );
}

function ModManagerSection(): JSX.Element {
  const [health] = useInvoke<ModHealth>('mods:core:health');
  const [raw, setDisabled] = useModSetting<unknown>(CORE_KEY.disabledMods, []);
  const [saved, save] = useModSetting<unknown>(permissionKey, null);
  const [rawQuarantine] = useModSetting<unknown>(
    QUARANTINE_KEY.quarantined,
    []
  );
  const [rawCounts] = useModSetting<unknown>(QUARANTINE_KEY.startErrors, {});
  const [card, setCard] = useState<ModRow>();
  const grants = Array.isArray(saved)
    ? saved.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const disabled = parseDisabledMods(raw);
  const quarantined = parseQuarantined(rawQuarantine);
  const counts =
    rawCounts && typeof rawCounts === 'object'
      ? (rawCounts as Record<string, unknown>)
      : {};
  if (!health) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  const restartNeeded =
    rowsOf(health).some(
      ({ id, result }) =>
        result.status === 'disabled' &&
        !disabled.has(id) &&
        !quarantined.has(id) &&
        !permissionReview(id, grants).pending.length
    ) ||
    !sameSet(disabled, new Set(health.disabledAtStartup)) ||
    !sameSet(quarantined, new Set(health.quarantinedAtStartup));
  return (
    <div className="ModsSection">
      {restartNeeded && <RestartBanner />}
      <p className="ModsDrawer__Hint">
        Erişimler yerleşik modların beyanıdır. Bir modu açmadan veya yeni
        erişimi onaylamadan önce izin kartı gösterilir. Başlangıçta üst üste{' '}
        {QUARANTINE_THRESHOLD} kez hata veren mod karantinaya alınır.
        Değişiklikler yeniden başlatınca uygulanır.
      </p>
      {card && (
        <PermissionCard
          id={card.id}
          side={card.side}
          grants={grants}
          onCancel={() => setCard(undefined)}
          onConfirm={async newGrants => {
            if (newGrants.length) {
              await save([...grants, ...newGrants]);
            }
            if (disabled.has(card.id)) {
              await setDisabled([...disabled].filter(x => x !== card.id));
            }
            setCard(undefined);
          }}
        />
      )}
      <ul className="ModsCore__List" aria-label="Modlar listesi">
        {rowsOf(health).map(row => {
          const { id, side, result } = row;
          const pending = permissionReview(id, grants).pending.length > 0;
          const count = counts[id];
          return (
            <li key={`${side}:${id}`}>
              <Toggle
                checked={!disabled.has(id)}
                disabled={PROTECTED_MOD_IDS.has(id)}
                label={
                  <span className="ModsCore__ModLabel">
                    <code>{id}</code>
                    <span className="ModsDrawer__RowSub">
                      {permissionReview(id, grants).access}
                    </span>
                    <span className="ModsDrawer__RowSub">
                      {side === 'main' ? 'ana süreç' : 'pencere'}
                      {result.status === 'failed' && ' · uyumsuz'}
                      {quarantined.has(id) && ' · karantinada'}
                      {typeof count === 'number' &&
                        ` · ${count}/${QUARANTINE_THRESHOLD} başlangıç hatası`}
                    </span>
                  </span>
                }
                onChange={async next => {
                  if (next) {
                    setCard(row);
                    return;
                  }
                  await setDisabled([...new Set([...disabled, id])].sort());
                }}
              />
              {pending && !disabled.has(id) && (
                <button
                  type="button"
                  className="ModsDrawer__Button ModsDrawer__Button--secondary"
                  onClick={() => setCard(row)}
                >
                  Yeni erişim: izin kartını aç
                </button>
              )}
              {quarantined.has(id) && (
                <button
                  type="button"
                  className="ModsDrawer__Button ModsDrawer__Button--secondary"
                  onClick={async () => {
                    await invokeMod('mods:core:unquarantine', id);
                  }}
                >
                  Karantinadan çıkar
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <span className="ModsSection__Label">Ayarları taşı</span>
      <SettingsTransfer />
    </div>
  );
}

// --- Sağlık (234, 235, 238) --------------------------------------------------

const STATUS_LABEL: Record<ModResult['status'], string> = {
  ok: 'çalışıyor',
  failed: 'uyumsuz',
  disabled: 'kapalı',
};

const STATUS_ORDER: Record<ModResult['status'], number> = {
  failed: 0,
  disabled: 1,
  ok: 2,
};

function HookList(): JSX.Element {
  const hooks = MOD_HOOKS;
  return (
    <details className="ModsCore__Details">
      <summary>
        Signal dosyalarındaki MOD HOOK satırları ({hooks.length})
      </summary>
      <div className="ModsCore__TableWrap">
        <table className="ModsCore__Table">
          <thead>
            <tr>
              <th scope="col">Dosya</th>
              <th scope="col">Grup</th>
              <th scope="col">Not</th>
            </tr>
          </thead>
          <tbody>
            {hooks.map(hook => (
              <tr key={`${hook.file}:${hook.line}`}>
                <td>
                  <code>
                    {hook.file}:{hook.line}
                  </code>
                </td>
                <td>{hook.group}</td>
                <td>{hook.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ModsDrawer__Hint">
        Build sırasında scripts/list-mod-hooks.mjs ile üretilir.
      </p>
    </details>
  );
}

const COMPAT_LABEL: Record<CompatStatus, string> = {
  ok: 'uyumlu',
  conflict: 'MOD HOOK çakışması',
  failed: 'tip veya test hatası',
};

/** scripts/update-mods.ps1 -Check'in son raporu (varsa). */
function CompatReportView(): JSX.Element | null {
  const [report] = useInvoke<CompatReport | null>('mods:core:compat-report');
  if (!report) {
    return null;
  }
  const date = report.createdAt.slice(0, 10);
  return (
    <section
      className="ModsCore__Group"
      aria-label="Uyumluluk raporu"
      data-status={report.status}
    >
      <h3 className="ModsSection__Label">
        Son uyumluluk denetimi: {report.tag}
      </h3>
      <p className="ModsCore__Summary">
        <span
          className={report.status === 'ok' ? undefined : 'ModsCore__Failed'}
        >
          {COMPAT_LABEL[report.status]}
        </span>
        {report.base && <span>Temel {report.base}</span>}
        {date && <span>{date}</span>}
      </p>
      {report.steps.length > 0 && (
        <p className="ModsDrawer__Hint">
          {report.steps
            .map(step => `${step.name}: ${step.ok ? 'geçti' : 'başarısız'}`)
            .join(' · ')}
        </p>
      )}
      {report.conflicts.length > 0 && (
        <>
          <span className="ModsSection__Label">Çakışan dosyalar</span>
          <ul className="ModsCore__List">
            {report.conflicts.map(c => (
              <li key={c.file}>
                <code>{c.file}</code>
                {c.hook && ' (MOD HOOK)'}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.incompatibleMods.length > 0 && (
        <p>
          Uyumsuz diye kapanan modlar:{' '}
          <code>{report.incompatibleMods.join(', ')}</code>
        </p>
      )}
      {report.typeErrors.length > 0 && (
        <p>
          Tip hatası olan dosyalar:{' '}
          {[...new Set(report.typeErrors.map(e => e.file))].join(', ')}
        </p>
      )}
      {report.failedTests.length > 0 && (
        <p>
          Başarısız testler:{' '}
          {report.failedTests
            .map(t => (t.group ? `${t.title} (${t.group})` : t.title))
            .join('; ')}
        </p>
      )}
      <p className="ModsDrawer__Hint">
        Rapor: pwsh scripts/update-mods.ps1 -Check ile üretilir.
      </p>
    </section>
  );
}

// 65: süreç çökmeleri. Genelde hangi modun sebep olduğu bilinemez; sadece
// pencere başlarken tek bir mod bekliyorsa o mod adıyla gösterilir.
function CrashSummary({
  title,
  record,
}: {
  title: string;
  record: CrashRecord | null;
}): JSX.Element | null {
  if (!record) {
    return null;
  }
  return (
    <p className="ModsCore__Failed" role="status">
      {title}: {record.count} süreç çökmesi (son: {record.lastKind},{' '}
      {record.lastReason}
      {record.lastAt ? `, ${record.lastAt.slice(0, 16).replace('T', ' ')}` : ''}
      ).{' '}
      {record.attributed.length
        ? `İlişkilendirilen mod: ${record.attributed.join(', ')}.`
        : 'Belirli bir modla ilişkilendirilemedi.'}
    </p>
  );
}

function HealthSection(): JSX.Element {
  const [health] = useInvoke<ModHealth>('mods:core:health');
  const showReport = health?.showUpgradeReport === true;

  useEffect(() => {
    if (showReport) {
      // 235: rapor bir kez gösterilir.
      void invokeMod('mods:core:ack-upgrade-report');
    }
  }, [showReport]);

  if (!health) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  const rows = [...rowsOf(health)].sort(
    (a, b) =>
      STATUS_ORDER[a.result.status] - STATUS_ORDER[b.result.status] ||
      a.id.localeCompare(b.id)
  );
  const count = (status: ModResult['status']) =>
    rows.filter(r => r.result.status === status).length;

  return (
    <div className="ModsSection">
      {showReport && (
        <div className="ModsCore__Banner" role="status">
          <span>
            Uygulama güncellendi: {health.previousVersion} → {health.version}.
            Modların bu sürümle uyumluluk özeti aşağıda.
          </span>
        </div>
      )}
      <p className="ModsCore__Summary" aria-label="Özet">
        <span>{count('ok')} çalışıyor</span>
        <span className={count('failed') ? 'ModsCore__Failed' : undefined}>
          {count('failed')} uyumsuz
        </span>
        <span>{count('disabled')} kapalı</span>
        <span>Sürüm {health.version}</span>
      </p>
      <div className="ModsCore__TableWrap">
        <table className="ModsCore__Table" aria-label="Mod durumu">
          <thead>
            <tr>
              <th scope="col">Mod</th>
              <th scope="col">Süreç</th>
              <th scope="col">Durum</th>
              <th scope="col">Hata özeti</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, side, result }) => (
              <tr key={`${side}:${id}`} data-status={result.status}>
                <td>
                  <code>{id}</code>
                </td>
                <td>{side === 'main' ? 'ana' : 'pencere'}</td>
                <td>{STATUS_LABEL[result.status]}</td>
                <td>{result.error ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CrashSummary title="Önceki oturum" record={health.previousCrashes} />
      <CrashSummary title="Bu oturum" record={health.crashes} />
      <p className="ModsDrawer__Hint">
        Uyumsuz mod, Signal güncellemesinde dayandığı bir şey değiştiği için
        kendini kapatmıştır; uygulamanın geri kalanı çalışır. Hata özetinde
        kişisel veri yer almaz.
      </p>
      <CompatReportView />
      <HookList />
    </div>
  );
}

// --- Performans (239) --------------------------------------------------------

type Perf = Readonly<{
  main: Readonly<{
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    externalMb: number;
    loopDelayMeanMs: number;
    loopDelayMaxMs: number;
  }>;
  processes: ReadonlyArray<
    Readonly<{
      pid: number;
      type: string;
      name: string | null;
      memoryMb: number;
      cpuPercent: number;
    }>
  >;
}>;

const POLL_MS = 2000;

/** Bu pencerenin olay döngüsü gecikmesi: zamanlayıcı kayması. */
function useRendererLag(): { meanMs: number; maxMs: number } {
  const [lag, setLag] = useState({ meanMs: 0, maxMs: 0 });
  useEffect(() => {
    const step = 100;
    let expected = performance.now() + step;
    let samples: Array<number> = [];
    const tick = setInterval(() => {
      const now = performance.now();
      samples.push(Math.max(0, now - expected));
      expected = now + step;
    }, step);
    const report = setInterval(() => {
      if (samples.length) {
        setLag({
          meanMs:
            Math.round(
              (samples.reduce((a, b) => a + b, 0) / samples.length) * 10
            ) / 10,
          maxMs: Math.round(Math.max(...samples) * 10) / 10,
        });
      }
      samples = [];
    }, POLL_MS);
    return () => {
      clearInterval(tick);
      clearInterval(report);
    };
  }, []);
  return lag;
}

type LongTasks = { count: number; totalMs: number; maxMs: number };

/**
 * İsteğe bağlı render örneklemesi: 50 ms'den uzun ana iş parçacığı görevleri
 * (React render'ları dahil). React Profiler kök bileşeni sarmalamayı, yani
 * Signal'e kanca eklemeyi gerektirdiği için bu yaklaşık ölçüm kullanılıyor.
 */
function LongTaskStats(): JSX.Element {
  const [stats, setStats] = useState<LongTasks>({
    count: 0,
    totalMs: 0,
    maxMs: 0,
  });
  useEffect(() => {
    const observer = new PerformanceObserver(list => {
      const durations = list.getEntries().map(e => e.duration);
      setStats(prev => ({
        count: prev.count + durations.length,
        totalMs: Math.round(
          prev.totalMs + durations.reduce((a, b) => a + b, 0)
        ),
        maxMs: Math.round(Math.max(prev.maxMs, ...durations)),
      }));
    });
    observer.observe({ type: 'longtask', buffered: false });
    return () => observer.disconnect();
  }, []);
  return (
    <p className="ModsDrawer__Hint" role="status">
      {stats.count} uzun görev, toplam {stats.totalMs} ms, en uzun {stats.maxMs}{' '}
      ms
    </p>
  );
}

function rendererHeapMb(): number | null {
  const { memory } = performance as unknown as {
    memory?: { usedJSHeapSize: number };
  };
  return memory
    ? Math.round((memory.usedJSHeapSize / 1048576) * 10) / 10
    : null;
}

function PerfSection(): JSX.Element {
  const [perf, setPerf] = useState<Perf>();
  const [sampling, setSampling] = useState(false);
  const lag = useRendererLag();

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const next = await invokeMod<Perf>('mods:core:perf');
      if (alive) {
        setPerf(next);
      }
    };
    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!perf) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  const totalMb = perf.processes.reduce((sum, p) => sum + p.memoryMb, 0);
  const heap = rendererHeapMb();
  return (
    <div className="ModsSection">
      <dl className="ModsCore__Stats" aria-label="Bellek ve gecikme">
        <dt>Toplam bellek (tüm süreçler)</dt>
        <dd>{Math.round(totalMb)} MB</dd>
        <dt>Ana süreç RSS / heap</dt>
        <dd>
          {perf.main.rssMb} MB / {perf.main.heapUsedMb} MB
        </dd>
        <dt>Ana süreç olay döngüsü gecikmesi</dt>
        <dd>
          ort. {perf.main.loopDelayMeanMs} ms, en çok {perf.main.loopDelayMaxMs}{' '}
          ms
        </dd>
        <dt>Bu pencere JS heap</dt>
        <dd>{heap == null ? 'bilinmiyor' : `${heap} MB`}</dd>
        <dt>Bu pencere olay döngüsü gecikmesi</dt>
        <dd>
          ort. {lag.meanMs} ms, en çok {lag.maxMs} ms
        </dd>
      </dl>

      <Toggle
        checked={sampling}
        label="Render örneklemesi (uzun görevler)"
        hint="Açıkken 50 ms'den uzun süren arayüz işleri sayılır. Bölüm kapanınca durur."
        onChange={setSampling}
      />
      {sampling && <LongTaskStats />}

      <div className="ModsCore__TableWrap">
        <table className="ModsCore__Table" aria-label="Süreçler">
          <thead>
            <tr>
              <th scope="col">Süreç</th>
              <th scope="col">PID</th>
              <th scope="col">Bellek</th>
              <th scope="col">CPU</th>
            </tr>
          </thead>
          <tbody>
            {perf.processes.map(p => (
              <tr key={p.pid}>
                <td>{p.name ? `${p.type} (${p.name})` : p.type}</td>
                <td>{p.pid}</td>
                <td>{p.memoryMb} MB</td>
                <td>%{p.cpuPercent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Deneysel (243) ----------------------------------------------------------

function ExperimentalSection(): JSX.Element {
  const sections = useModSections();
  const groups = sections.filter(s => s.experimental?.length);
  if (groups.length === 0) {
    return (
      <p className="ModsDrawer__Hint">
        Henüz deneysel olarak işaretlenmiş bir mod ayarı yok.
      </p>
    );
  }
  return (
    <div className="ModsSection">
      <p className="ModsDrawer__Hint">
        Bu ayarlar kararsız olabilir. Hepsi varsayılan olarak kapalıdır.
      </p>
      {groups.map(section => (
        <section key={section.id} className="ModsCore__Group">
          <h3 className="ModsSection__Label">{section.title}</h3>
          {section.experimental?.map(setting => (
            <SettingToggle
              key={setting.key}
              settingKey={setting.key}
              label={setting.label}
              hint={setting.hint}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

registerModSection({
  id: 'core-profile',
  title: 'Profil ve hesaplar',
  icon: 'person-circle',
  order: 20,
  render: () => <ProfileSection />,
  requiresRestart: [CORE_KEY.proxyUrl],
});

registerModSection({
  id: 'core-mods',
  title: 'Mod yöneticisi',
  icon: 'settings',
  order: 30,
  render: () => <ModManagerSection />,
  requiresRestart: [CORE_KEY.disabledMods],
});

registerModSection({
  id: HEALTH_SECTION_ID,
  title: 'Mod sağlığı',
  icon: 'shield-check',
  order: 40,
  render: () => <HealthSection />,
});

registerModSection({
  id: 'core-perf',
  title: 'Performans',
  icon: 'piechart',
  order: 50,
  render: () => <PerfSection />,
});

registerModSection({
  id: 'core-experimental',
  title: 'Deneysel özellikler',
  icon: 'bolt',
  order: 60,
  render: () => <ExperimentalSection />,
});
