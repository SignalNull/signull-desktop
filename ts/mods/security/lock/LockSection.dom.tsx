// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panel bölümü: "Kilit" (order 705). Bütün sırlar sadece main'e gider;
// burada ne özet ne parola saklanır. Hepsi varsayılan kapalı.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, JSX } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../../axo/AxoSwitch.dom.tsx';
import { drop } from '../../../util/drop.std.ts';
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import { registerModSection, useModSetting } from '../../registry.dom.ts';
import { invokeMod, onMod } from '../../settings.sandbox.ts';
import { errorText } from '../LockPanel.dom.tsx';
import type { LockState, UnlockResult } from '../types.std.ts';
import { formatDateTime } from './lockScreenExtra.dom.ts';
import {
  BLUR_DELAY_CHOICES,
  FAIL_WARN_CHOICES,
  LOCK_KEY,
  MIN_PATTERN_POINTS,
  parseAccelerator,
} from './model.std.ts';
import type { LockConfig, OsAuthStatus, SecretKind } from './model.std.ts';
import { createPatternGrid } from './patternGrid.dom.ts';
import { PasswordStrengthMeter } from './PasswordStrength.dom.tsx';

const CH = 'mods:security:lock2';

function chatTitle(id: string): string {
  return (
    window.ConversationController.get(id)?.getTitle() ?? 'Bilinmeyen sohbet'
  );
}

function useLockData(): {
  config: LockConfig | undefined;
  lock: LockState | undefined;
  refresh: () => void;
} {
  const [config, setConfig] = useState<LockConfig>();
  const [lock, setLock] = useState<LockState>();
  const refresh = useCallback(() => {
    void (async () => {
      try {
        setLock(await invokeMod<LockState>('mods:security:lock-state'));
        setConfig(await invokeMod<LockConfig>(`${CH}:config`));
      } catch {
        setConfig(undefined);
      }
    })();
  }, []);
  useEffect(() => {
    refresh();
    const offA = onMod(`${CH}:changed`, refresh);
    const offB = onMod('mods:security:lock-changed', refresh);
    return () => {
      offA();
      offB();
    };
  }, [refresh]);
  return { config, lock, refresh };
}

/** Hata/bilgi metni olan küçük eylem yardımcısı. */
function useAction(refresh: () => void) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (action: () => Promise<unknown>, message: string) => {
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(message);
      refresh();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };
  const messages = (
    <>
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="ModsDrawer__Hint" role="status">
          {notice}
        </p>
      )}
    </>
  );
  return { run, setError, messages };
}

async function unlockResult(promise: Promise<UnlockResult>): Promise<void> {
  const result = await promise;
  if (!result.ok) {
    const wait =
      result.retryAfterMs > 0
        ? ` ${Math.ceil(result.retryAfterMs / 1000)} saniye bekle.`
        : '';
    throw new Error(`${result.error ?? 'Parola yanlış'}.${wait}`);
  }
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'password',
  autoComplete = 'off',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'password' | 'text';
  autoComplete?: string;
}): JSX.Element {
  return (
    <>
      <label className="ModsSection__Label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="ModsDrawer__Input"
        type={type}
        autoComplete={autoComplete}
        maxLength={256}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </>
  );
}

function SwitchRow({
  id,
  label,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}): JSX.Element {
  return (
    <div className="ModsSecurity__SwitchRow">
      <span id={id}>{label}</span>
      <AxoSwitch.Root
        labelledby={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function SettingSwitch({
  settingKey,
  id,
  label,
}: {
  settingKey: string;
  id: string;
  label: string;
}): JSX.Element {
  const [value, setValue] = useModSetting<boolean>(settingKey, false);
  return (
    <SwitchRow
      id={id}
      label={label}
      checked={value}
      onChange={v => drop(setValue(v))}
    />
  );
}

function SettingSelect({
  settingKey,
  id,
  label,
  choices,
  format,
}: {
  settingKey: string;
  id: string;
  label: string;
  choices: ReadonlyArray<number>;
  format: (value: number) => string;
}): JSX.Element {
  const [value, setValue] = useModSetting<number>(settingKey, 0);
  return (
    <>
      <label className="ModsSection__Label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="ModsDrawer__Input"
        value={choices.includes(value) ? value : 0}
        onChange={e => drop(setValue(Number(e.target.value)))}
      >
        {choices.map(choice => (
          <option key={choice} value={choice}>
            {format(choice)}
          </option>
        ))}
      </select>
    </>
  );
}

// --- 1: Windows Hello -------------------------------------------------------
function OsAuthPanel({
  lock,
  refresh,
}: {
  lock: LockState;
  refresh: () => void;
}): JSX.Element {
  const [status, setStatus] = useState<OsAuthStatus>();
  const { run, messages } = useAction(refresh);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const next = await invokeMod<OsAuthStatus>(`${CH}:os-auth-status`);
      if (alive) {
        setStatus(next);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  const name = status?.name ?? 'Windows Hello';
  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">{name} ile kilit açma</h3>
      <p className="ModsDrawer__Hint" id="ModsLock__OsStatus">
        Durum: {status == null ? 'denetleniyor…' : status.detail}
      </p>
      <SwitchRow
        id="ModsLock__OsAuth"
        label={`Kilit ekranında “${name} ile aç” düğmesi`}
        checked={lock.osAuth}
        disabled={!lock.enabled || status?.available !== true}
        onChange={value =>
          run(() => invokeMod('mods:security:lock-set-os-auth', value), '')
        }
      />
      <p className="ModsDrawer__Hint">
        {lock.enabled
          ? 'Parola her zaman geçerli kalır. Sistem doğrulaması sahte parola oturumu açamaz; her zaman gerçek oturumu açar.'
          : 'Önce “Güvenlik ve depolama” bölümünden uygulama kilidini etkinleştir.'}
      </p>
      {messages}
    </div>
  );
}

// --- 2: Desen ----------------------------------------------------------------
/** Izgara DOM'u bir kez kurulur; sıfırlamak için `key` değiştirilir. */
function PatternInput({
  label,
  onChange,
}: {
  label: string;
  onChange: (value: ReadonlyArray<number>) => void;
}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = createPatternGrid(label, onChange);
    host.current?.append(grid.root);
    return () => grid.root.remove();
  }, [label, onChange]);
  return <div ref={host} />;
}

function PatternPanel({
  config,
  refresh,
}: {
  config: LockConfig;
  refresh: () => void;
}): JSX.Element {
  const [first, setFirst] = useState<ReadonlyArray<number> | null>(null);
  const [current, setCurrent] = useState<ReadonlyArray<number>>([]);
  const [resetKey, setResetKey] = useState(0);
  const [appPassword, setAppPassword] = useState('');
  const { run, setError, messages } = useAction(refresh);

  const restart = () => {
    setFirst(null);
    setCurrent([]);
    setAppPassword('');
    setResetKey(k => k + 1);
  };

  const onSave = async (event: FormEvent) => {
    event.preventDefault();
    if (first == null) {
      setFirst(current);
      setCurrent([]);
      setResetKey(k => k + 1);
      return;
    }
    if (first.join() !== current.join()) {
      setError('Desenler eşleşmiyor, baştan çiz');
      restart();
      return;
    }
    if (
      await run(
        () => invokeMod(`${CH}:set-pattern`, appPassword, current),
        'Desen kaydedildi'
      )
    ) {
      restart();
    }
  };

  if (!config.appLock) {
    return (
      <div className="ModsSection">
        <h3 className="ModsSecurity__Heading">Desenle kilit</h3>
        <p className="ModsDrawer__Hint">Önce uygulama kilidini etkinleştir.</p>
      </div>
    );
  }
  return (
    <form className="ModsSection" onSubmit={onSave}>
      <h3 className="ModsSecurity__Heading">Desenle kilit</h3>
      <p className="ModsDrawer__Hint">
        {config.pattern
          ? 'Desen ayarlı. Kilit ekranında “Desenle aç” görünür.'
          : 'Kapalı. 3x3 ızgarada en az 4 nokta; fareyle sürükle veya Tab ve Enter ile seç.'}{' '}
        Desen paroladan zayıftır (en fazla yaklaşık 1 milyon olasılık).
      </p>
      <PatternInput
        key={resetKey}
        label={first == null ? 'Yeni desen' : 'Deseni tekrar çiz'}
        onChange={setCurrent}
      />
      {first != null && (
        <Field
          id="ModsLock__PatternAppPassword"
          label="Uygulama parolası"
          value={appPassword}
          onChange={setAppPassword}
          autoComplete="current-password"
        />
      )}
      <div className="ModsDrawer__AddFormRow">
        <button
          type="submit"
          className="ModsDrawer__Button"
          disabled={current.length < MIN_PATTERN_POINTS}
        >
          {first == null ? 'Devam' : 'Deseni kaydet'}
        </button>
        {first != null && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={restart}
          >
            Baştan
          </button>
        )}
      </div>
      {config.pattern && (
        <RemoveWithPassword
          id="ModsLock__PatternRemove"
          label="Deseni kaldır"
          onRemove={password =>
            run(
              () => invokeMod(`${CH}:set-pattern`, password, null),
              'Desen kaldırıldı'
            )
          }
        />
      )}
      {messages}
    </form>
  );
}

function RemoveWithPassword({
  id,
  label,
  passwordLabel = 'Uygulama parolası',
  onRemove,
}: {
  id: string;
  label: string;
  passwordLabel?: string;
  onRemove: (password: string) => Promise<unknown>;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  if (!open) {
    return (
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={() => setOpen(true)}
        >
          {label}
        </button>
      </div>
    );
  }
  return (
    <>
      <Field
        id={id}
        label={passwordLabel}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={async () => {
            await onRemove(password);
            setPassword('');
            setOpen(false);
          }}
        >
          {label}
        </button>
      </div>
    </>
  );
}

// --- 3, 4, 5, 7, 8, 9 ---------------------------------------------------------
function TriggersPanel(): JSX.Element {
  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Otomatik kilit tetikleyicileri</h3>
      <SettingSwitch
        settingKey={LOCK_KEY.blurLock}
        id="ModsLock__Blur"
        label="Uygulama odaktan çıkınca kilitle"
      />
      <SettingSelect
        settingKey={LOCK_KEY.blurDelay}
        id="ModsLock__BlurDelay"
        label="Odak kaybından sonra bekleme"
        choices={BLUR_DELAY_CHOICES}
        format={s => (s === 0 ? 'Hemen' : `${s} saniye`)}
      />
      <SettingSwitch
        settingKey={LOCK_KEY.onOsLock}
        id="ModsLock__OsLock"
        label="Windows kilitlenince kilitle"
      />
      <SettingSwitch
        settingKey={LOCK_KEY.onSleep}
        id="ModsLock__Sleep"
        label="Uyku veya hazırda bekletmede kilitle"
      />
      <p className="ModsDrawer__Hint">
        Bunlar “hareketsizlikte otomatik kilit” ayarından bağımsızdır. Odak
        kaybında dosya seçme penceresi de odağı alır; 0 saniye seçersen ek
        eklerken de kilitlenir.
      </p>
      <h3 className="ModsSecurity__Heading">Kilitliyken gizlilik</h3>
      <SettingSelect
        settingKey={LOCK_KEY.failWarn}
        id="ModsLock__FailWarn"
        label="Hatalı deneme uyarısı (açılışta)"
        choices={FAIL_WARN_CHOICES}
        format={n => (n === 0 ? 'Kapalı' : `${n} veya daha fazla deneme`)}
      />
      <SettingSwitch
        settingKey={LOCK_KEY.hideThumbnail}
        id="ModsLock__Thumbnail"
        label="Görev çubuğu önizlemesini boşalt (Windows)"
      />
      <SettingSwitch
        settingKey={LOCK_KEY.trayPrivate}
        id="ModsLock__Tray"
        label="Tepsi, rozet ve başlıkta okunmamış sayısını gizle"
      />
    </div>
  );
}

// --- 173: panik tuşu ------------------------------------------------------------
function PanicPanel({ config }: { config: LockConfig }): JSX.Element {
  const [saved, setSaved] = useModSetting<string>(LOCK_KEY.panicShortcut, '');
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState('');
  const onSave = async (event: FormEvent) => {
    event.preventDefault();
    const accelerator = parseAccelerator(draft);
    if (!accelerator) {
      setError(
        'Geçersiz kısayol. Örnek: Ctrl+Alt+L (Shift dışında en az bir değiştirici).'
      );
      return;
    }
    setError('');
    setDraft(accelerator);
    await setSaved(accelerator);
  };
  return (
    <form className="ModsSection" onSubmit={onSave}>
      <h3 className="ModsSecurity__Heading">Panik tuşu</h3>
      <p className="ModsDrawer__Hint">
        Tek kısayolla pencereyi gizler ve kilitler (uygulama kilidi açıksa).
        Signal’i yeniden açmak için tepsi simgesini veya Signal’i tekrar başlat.
      </p>
      <Field
        id="ModsLock__Panic"
        label="Kısayol"
        type="text"
        value={draft}
        onChange={setDraft}
      />
      <div className="ModsDrawer__AddFormRow">
        <button type="submit" className="ModsDrawer__Button">
          Kısayolu kaydet
        </button>
        {saved && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() => {
              setDraft('');
              drop(setSaved(''));
            }}
          >
            Kapat
          </button>
        )}
      </div>
      {saved && (
        <p className="ModsDrawer__Hint" role="status">
          {config.panicRegistered
            ? `Etkin: ${saved}`
            : `${saved} kaydedilemedi; başka bir uygulama kullanıyor olabilir.`}
        </p>
      )}
      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

// --- 10 + sohbet/sahte/zorlama parolaları -------------------------------------
function SecretForm({
  kind,
  title,
  hint,
  configured,
  currentLabel,
  refresh,
}: {
  kind: SecretKind;
  title: string;
  hint: string;
  configured: boolean;
  currentLabel: string | null;
  refresh: () => void;
}): JSX.Element {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const { run, setError, messages } = useAction(refresh);
  const clear = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
  };
  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) {
      setError('Parolalar eşleşmiyor');
      return;
    }
    if (
      await run(
        () => invokeMod(`${CH}:set-secret`, kind, current, next),
        configured ? 'Parola değiştirildi' : 'Parola ayarlandı'
      )
    ) {
      clear();
    }
  };
  const prefix = `ModsLock__${kind}`;
  return (
    <form className="ModsSection" onSubmit={onSubmit}>
      <h3 className="ModsSecurity__Heading">{title}</h3>
      <p className="ModsDrawer__Hint">
        {configured ? 'Ayarlı. ' : 'Kapalı. '}
        {hint}
      </p>
      {currentLabel != null && (
        <Field
          id={`${prefix}Current`}
          label={currentLabel}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
      )}
      <Field
        id={`${prefix}Next`}
        label={`Yeni ${title.toLocaleLowerCase('tr-TR')}`}
        value={next}
        onChange={setNext}
        autoComplete="new-password"
      />
      <PasswordStrengthMeter value={next} />
      <Field
        id={`${prefix}Confirm`}
        label="Tekrar"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
      />
      <div className="ModsDrawer__AddFormRow">
        <button type="submit" className="ModsDrawer__Button">
          {configured ? 'Değiştir' : 'Ayarla'}
        </button>
        {configured && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={async () => {
              if (
                await run(
                  () => invokeMod(`${CH}:set-secret`, kind, current, null),
                  'Parola kaldırıldı'
                )
              ) {
                clear();
              }
            }}
          >
            Kaldır
          </button>
        )}
      </div>
      {messages}
    </form>
  );
}

// --- 174 + 175 ------------------------------------------------------------------
function ChatsPanel({
  config,
  refresh,
}: {
  config: LockConfig;
  refresh: () => void;
}): JSX.Element {
  const selectedId = useSelector(getSelectedConversationId);
  const [password, setPassword] = useState('');
  const { run, messages } = useAction(refresh);
  const ready = config.chatPassword || config.appLock;
  const selectedTitle = selectedId == null ? undefined : chatTitle(selectedId);

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">
        Sohbet kilidi ve gizli sohbetler
      </h3>
      {!ready && (
        <p className="ModsDrawer__Hint">
          Önce bir sohbet parolası belirle veya uygulama kilidini etkinleştir.
        </p>
      )}
      <SwitchRow
        id="ModsLock__ChatLock"
        label={
          selectedTitle == null
            ? 'Önce bir sohbet aç'
            : `Bu sohbeti kilitle: ${selectedTitle}`
        }
        checked={selectedId != null && config.locked.includes(selectedId)}
        disabled={selectedId == null || !ready}
        onChange={on =>
          run(
            () => invokeMod(`${CH}:chat-lock`, selectedId, on),
            on ? 'Sohbet kilitlendi' : 'Sohbet kilidi kaldırıldı'
          )
        }
      />
      <p className="ModsDrawer__Hint">
        Kilitli sohbet sayısı: {config.locked.length}. Kilitli sohbet açılınca
        içerik örtülür; sohbetten çıkınca yeniden kilitlenir.
      </p>
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          disabled={
            selectedId == null || !ready || config.hidden.includes(selectedId)
          }
          onClick={() =>
            run(
              () => invokeMod(`${CH}:hide`, selectedId, true),
              'Sohbet gizlendi'
            )
          }
        >
          Seçili sohbeti gizle
        </button>
      </div>
      {config.revealed ? (
        <>
          <ul className="ModsSecurity__List" aria-label="Gizli sohbetler">
            {config.hidden.map(id => (
              <li key={id} className="ModsSecurity__ListRow">
                <span className="ModsSecurity__ListTitle">{chatTitle(id)}</span>
                <button
                  type="button"
                  className="ModsDrawer__Button ModsDrawer__Button--secondary"
                  onClick={() =>
                    run(
                      () => invokeMod(`${CH}:hide`, id, false),
                      'Gizleme kaldırıldı'
                    )
                  }
                >
                  Gizlemeyi kaldır
                </button>
              </li>
            ))}
          </ul>
          <div className="ModsDrawer__AddFormRow">
            <button
              type="button"
              className="ModsDrawer__Button"
              onClick={() =>
                run(
                  () => invokeMod(`${CH}:reveal`, null),
                  'Gizli sohbetler gizlendi'
                )
              }
            >
              Gizli sohbetleri tekrar gizle
            </button>
          </div>
        </>
      ) : (
        <form
          className="ModsDrawer__AddForm"
          onSubmit={async event => {
            event.preventDefault();
            const value = password;
            setPassword('');
            await run(
              () =>
                unlockResult(invokeMod<UnlockResult>(`${CH}:reveal`, value)),
              'Gizli sohbetler listede'
            );
          }}
        >
          <Field
            id="ModsLock__Reveal"
            label="Gizli sohbetleri göstermek için parola"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
          <div className="ModsDrawer__AddFormRow">
            <button
              type="submit"
              className="ModsDrawer__Button"
              disabled={!ready}
            >
              Gizli sohbetleri göster
            </button>
          </div>
        </form>
      )}
      {messages}
    </div>
  );
}

function DuressPanel({
  config,
  refresh,
}: {
  config: LockConfig;
  refresh: () => void;
}): JSX.Element {
  const { run, messages } = useAction(refresh);
  return (
    <div className="ModsSection">
      <SwitchRow
        id="ModsLock__DuressLog"
        label="Zorlama parolası girilince şifreli güvenlik günlüğüne yaz"
        checked={config.duressLog}
        disabled={!config.encrypted}
        onChange={on => run(() => invokeMod(`${CH}:set-duress-log`, on), '')}
      />
      {!config.encrypted && (
        <p className="ModsDrawer__Hint">
          Bu cihazda sistem şifrelemesi (safeStorage) yok; günlük tutulamaz.
        </p>
      )}
      <h3 className="ModsSecurity__Heading">Güvenlik günlüğü</h3>
      {config.log.length === 0 ? (
        <p className="ModsDrawer__Hint">Kayıt yok.</p>
      ) : (
        <>
          <ul className="ModsSecurity__List" aria-label="Güvenlik günlüğü">
            {config.log.map(entry => (
              <li key={entry.at} className="ModsSecurity__ListRow">
                {formatDateTime(entry.at)}: zorlama parolasıyla açıldı
              </li>
            ))}
          </ul>
          <div className="ModsDrawer__AddFormRow">
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              onClick={() =>
                run(() => invokeMod(`${CH}:log-clear`), 'Günlük temizlendi')
              }
            >
              Günlüğü temizle
            </button>
          </div>
        </>
      )}
      {messages}
    </div>
  );
}

function chatCurrentLabel(config: LockConfig): string | null {
  if (config.chatPassword) {
    return 'Mevcut sohbet parolası';
  }
  return config.appLock ? 'Uygulama parolası' : null;
}

function LockSection(): JSX.Element {
  const { config, lock, refresh } = useLockData();
  if (!config || !lock) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  return (
    <div className="ModsSecurity">
      <OsAuthPanel lock={lock} refresh={refresh} />
      <PatternPanel config={config} refresh={refresh} />
      <TriggersPanel />
      <PanicPanel config={config} />
      <SecretForm
        kind="chat"
        title="Sohbet parolası"
        hint="Kilitli sohbetleri ve gizli sohbetleri açar. Ayarlanmazsa uygulama parolası kullanılır."
        configured={config.chatPassword}
        currentLabel={chatCurrentLabel(config)}
        refresh={refresh}
      />
      <ChatsPanel config={config} refresh={refresh} />
      {config.appLock && (
        <>
          <SecretForm
            kind="decoy"
            title="Sahte parola"
            hint="Kilit ekranında girilince uygulama normal açılmış gibi görünür; gizli ve kilitli sohbetler listede hiç görünmez."
            configured={config.decoy}
            currentLabel="Uygulama parolası"
            refresh={refresh}
          />
          <SecretForm
            kind="duress"
            title="Zorlama parolası"
            hint="Sahte parola gibi çalışır; istersen olay şifreli güvenlik günlüğüne yazılır. Hiçbir veri silinmez."
            configured={config.duress}
            currentLabel="Uygulama parolası"
            refresh={refresh}
          />
          <DuressPanel config={config} refresh={refresh} />
        </>
      )}
      <details className="ModsSection">
        <summary className="ModsSecurity__Heading">Parolamı unuttum</summary>
        <p className="ModsDrawer__Hint">
          Parolalar geri döndürülemez özet olarak saklanır; kurtarma yolu yok.
          Signal’i kapat ve Signal veri klasöründeki mods-security-lock.json
          (uygulama kilidi) ile mods-security-lock2.bin (desen, sahte/sohbet
          parolası, gizli ve kilitli sohbet listesi, günlük) dosyalarını sil.
          Mesajlar silinmez; gizli sohbetler yeniden listede görünür.
        </p>
      </details>
    </div>
  );
}

registerModSection({
  id: 'security-lock',
  title: 'Kilit',
  icon: 'lock',
  order: 705,
  render: () => <LockSection />,
});
