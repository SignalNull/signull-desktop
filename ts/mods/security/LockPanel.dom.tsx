// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 69 ve 70: uygulama kilidi ayarları. Parola sadece main'e gönderilir.
import { useEffect, useState } from 'react';
import type { FormEvent, JSX } from 'react';

import { useModSetting } from '../registry.dom.ts';
import { invokeMod, onMod } from '../settings.sandbox.ts';
import { AUTOLOCK_CHOICES, AUTOLOCK_KEY } from './types.std.ts';
import { REUSE_ERROR } from './lock/model.std.ts';
import { PasswordStrengthMeter } from './lock/PasswordStrength.dom.tsx';
import type { LockState } from './types.std.ts';

export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    ''
  );
}

function useLockState(): LockState | undefined {
  const [state, setState] = useState<LockState>();
  useEffect(() => {
    let alive = true;
    void (async () => {
      const next = await invokeMod<LockState>('mods:security:lock-state');
      if (alive) {
        setState(next);
      }
    })();
    const off = onMod('mods:security:lock-changed', next =>
      setState(next as LockState)
    );
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
}): JSX.Element {
  return (
    <>
      <label className="ModsSection__Label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="ModsDrawer__Input"
        type="password"
        autoComplete={autoComplete}
        maxLength={256}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </>
  );
}

export function LockPanel(): JSX.Element {
  const state = useLockState();
  const [autoLock, setAutoLock] = useModSetting<number>(AUTOLOCK_KEY, 0);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!state) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }

  const reset = (message: string) => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
    setNotice(message);
  };

  const run = async (action: () => Promise<unknown>, message: string) => {
    setNotice('');
    try {
      await action();
      reset(message);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const onSetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) {
      setError('Yeni parolalar eşleşmiyor');
      return;
    }
    // 10: eski parola uyarısı; ikinci gönderimde kullanıcı onaylamış sayılır.
    const allowReuse = error === REUSE_ERROR;
    await run(
      () =>
        invokeMod(
          'mods:security:lock-set-password',
          state.enabled ? current : null,
          next,
          allowReuse
        ),
      state.enabled ? 'Parola değiştirildi' : 'Uygulama kilidi açıldı'
    );
  };

  return (
    <div className="ModsSection">
      <h3 className="ModsSecurity__Heading">Uygulama kilidi</h3>
      <p className="ModsDrawer__Hint">
        {state.enabled
          ? 'Kilit etkin. Signal açılışta ve istediğinde parola ister.'
          : 'Kapalı. Parola belirleyince Signal açılışta kilitli başlar.'}
      </p>

      {state.enabled && (
        <>
          <div className="ModsDrawer__AddFormRow">
            <button
              type="button"
              className="ModsDrawer__Button"
              onClick={() => invokeMod('mods:security:lock-now')}
            >
              Şimdi kilitle
            </button>
          </div>
          <label
            className="ModsSection__Label"
            htmlFor="ModsSecurity__AutoLock"
          >
            Hareketsizlikte otomatik kilit
          </label>
          <select
            id="ModsSecurity__AutoLock"
            className="ModsDrawer__Input"
            value={autoLock}
            onChange={e => setAutoLock(Number(e.target.value))}
          >
            {AUTOLOCK_CHOICES.map(minutes => (
              <option key={minutes} value={minutes}>
                {minutes === 0 ? 'Kapalı' : `${minutes} dakika`}
              </option>
            ))}
          </select>
          <p className="ModsDrawer__Hint">
            Açıkken bilgisayar kilitlenince veya uykuya geçince de kilitlenir.
          </p>
          <p className="ModsDrawer__Hint">
            Windows Hello, desen, sahte parola ve diğer kilit seçenekleri
            “Kilit” bölümünde.
          </p>
        </>
      )}

      <form className="ModsDrawer__AddForm" onSubmit={onSetPassword}>
        {state.enabled && (
          <PasswordField
            id="ModsSecurity__Current"
            label="Mevcut parola"
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
        )}
        <PasswordField
          id="ModsSecurity__New"
          label={state.enabled ? 'Yeni parola' : 'Parola (en az 6 karakter)'}
          value={next}
          onChange={setNext}
          autoComplete="new-password"
        />
        <PasswordStrengthMeter value={next} />
        <PasswordField
          id="ModsSecurity__Confirm"
          label="Parola tekrar"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
        />
        <div className="ModsDrawer__AddFormRow">
          <button type="submit" className="ModsDrawer__Button">
            {state.enabled ? 'Parolayı değiştir' : 'Kilidi etkinleştir'}
          </button>
          {state.enabled && (
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              onClick={() =>
                run(
                  () => invokeMod('mods:security:lock-disable', current),
                  'Uygulama kilidi kaldırıldı'
                )
              }
            >
              Kilidi kaldır
            </button>
          )}
        </div>
      </form>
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
    </div>
  );
}
