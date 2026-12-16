// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
// oxlint-disable signal-desktop/enforce-file-suffix -- ana pencere
import { useEffect, useState, useRef, useLayoutEffect } from 'react';
import type { JSX } from 'react';
import { Dialog } from 'radix-ui';
import { AxoSymbol } from '../../axo/AxoSymbol.dom.tsx';
import { matchesSettingPattern } from '../core/core.std.ts';
import { useModSections, useModSettingsHistory } from '../registry.dom.ts';
import type { ModSection } from '../registry.dom.ts';
import {
  invokeMod,
  startSettingsRecording,
  undoSettingChanges,
} from '../settings.sandbox.ts';
import { SettingsPreview } from './SettingsPreview.dom.tsx';

function AddAccount(): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const options = [
    {
      id: 'qr',
      icon: 'scan-qrcode',
      title: 'QR koduyla bağla',
      hint: 'Telefonundaki Signal hesabını bu bilgisayara bağla.',
    },
    {
      id: 'phone',
      icon: 'device-phone',
      title: 'Yeni hesap oluştur',
      hint: 'Yeni bir telefon numarasıyla kayıt ol ve doğrulama kodunu gir.',
    },
  ] as const;
  return (
    <div className="ModsSetup">
      <p>Her hesabın sohbetleri, teması ve ayarları ayrı tutulur.</p>
      {options.map(option => (
        <button
          key={option.id}
          className="ModsSetup__Option"
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            try {
              await invokeMod('mods:profiles:add', option.id);
            } catch {
              setFailed(true);
            }
            setBusy(false);
          }}
        >
          <span className="ModsSetup__Icon">
            <AxoSymbol.Icon size={24} symbol={option.icon} label={null} />
          </span>
          <span>
            <strong>{option.title}</strong>
            <span>{option.hint}</span>
          </span>
          <AxoSymbol.Icon size={18} symbol="chevron-[end]" label={null} />
        </button>
      ))}
      {busy && <p role="status">Hesap hazırlanıyor…</p>}
      {failed && (
        <p role="alert" className="ModsDrawer__Error">
          Kurulum açılamadı. Tekrar dene.
        </p>
      )}
      <p>
        Numaran zaten telefonunda kayıtlıysa QR koduyla bağla. Aynı numarayla
        yeniden kayıt olmak telefonundaki oturumu kapatabilir.
      </p>
    </div>
  );
}

/** Son değişiklikleri geri alma çubuğu; canlı uygulanamayanları işaretler. */
function UndoBar(): JSX.Element | null {
  const history = useModSettingsHistory();
  const sections = useModSections();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!history.length) {
    return null;
  }
  const restartKeys = sections.flatMap(s => s.requiresRestart ?? []);
  const needsRestart = (key: string) => matchesSettingPattern(key, restartKeys);
  const last = history.at(-1);
  const pendingRestart = history.some(change => needsRestart(change.key));
  const undo = async (count: number) => {
    setBusy(true);
    setFailed(false);
    try {
      await undoSettingChanges(count);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  return (
    <div
      className="ModsPage__UndoBar"
      role="region"
      aria-label="Son değişiklikler"
    >
      <span className="ModsPage__UndoText" role="status">
        {history.length} değişiklik
        {last && (
          <>
            {' · son: '}
            <code>{last.key}</code>
            {needsRestart(last.key) && ' (yeniden başlatınca geçerli)'}
          </>
        )}
      </span>
      {failed && (
        <span className="ModsDrawer__Error" role="alert">
          Geri alınamadı.
        </span>
      )}
      {pendingRestart && (
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            await invokeMod('mods:core:restart');
          }}
        >
          Yeniden başlat
        </button>
      )}
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        disabled={busy}
        onClick={() => undo(1)}
      >
        Son değişikliği geri al
      </button>
      {history.length > 1 && (
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={busy}
          onClick={() => undo(history.length)}
        >
          Tümünü geri al
        </button>
      )}
    </div>
  );
}

export function SettingsPage({
  id,
  groups,
  onSelect,
  onClose,
}: Readonly<{
  id?: string;
  groups: ReadonlyArray<{ title: string; items: ReadonlyArray<ModSection> }>;
  onSelect: (id: string) => void;
  onClose: () => void;
}>): JSX.Element | null {
  const [stack, setStack] = useState<Array<{ id: string; top: number }>>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const restore = useRef(0);
  function visit(next: string): void {
    if (id === next) return;
    if (id)
      setStack([
        ...stack.slice(-19),
        { id, top: scroll.current?.scrollTop ?? 0 },
      ]);
    onSelect(next);
  }
  function back(): void {
    const entry = stack.at(-1);
    setStack(stack.slice(0, -1));
    if (entry) {
      restore.current = entry.top;
      onSelect(entry.id);
    } else onClose();
  }
  useLayoutEffect(() => {
    if (!id) return;
    if (scroll.current) scroll.current.scrollTop = restore.current;
    restore.current = 0;
  }, [id, restore, scroll]);
  const [query, setQuery] = useState('');
  const [previewOpen, setPreviewOpen] = useState(true);
  const filtered = groups
    .map(g => ({
      ...g,
      items: g.items.filter(item =>
        (item.title + ' ' + g.title)
          .toLocaleLowerCase('tr')
          .includes(query.trim().toLocaleLowerCase('tr'))
      ),
    }))
    .filter(g => g.items.length);
  const current = groups
    .flatMap(group => group.items)
    .find(item => item.id === id);
  const open = current != null || id === 'add-account';
  // Sayfa açıkken yapılan ayar değişiklikleri geri alınabilir kaydedilir.
  useEffect(() => (open ? startSettingsRecording() : undefined), [open]);
  if (!open) return null;
  return (
    <Dialog.Root
      open
      onOpenChange={visible => {
        if (!visible) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Content className="ModsPage" aria-describedby={undefined}>
          <nav className="ModsPage__Rail" aria-label="Mod bölümleri">
            <Dialog.Close className="ModsPage__Back">
              <AxoSymbol.Icon symbol="arrow-[start]" size={20} label={null} />
              Sohbetlere dön
            </Dialog.Close>
            <input
              className="ModsDrawer__Input LayoutSearch"
              type="search"
              placeholder="Ayarlarda ara"
              aria-label="Ayarlarda ara"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <div className="ModsPage__Links">
              {!filtered.length && <p>Sonuç bulunamadı</p>}
              {filtered.map(group => (
                <section key={group.title}>
                  <h3>{group.title}</h3>
                  {group.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={item.id === id ? 'page' : undefined}
                      onClick={() => visit(item.id)}
                    >
                      <AxoSymbol.Icon
                        symbol={item.icon}
                        size={20}
                        label={null}
                      />
                      {item.title}
                    </button>
                  ))}
                </section>
              ))}
            </div>
          </nav>
          <div className="ModsPage__Main">
            <header className="ModsPage__Top">
              <Dialog.Close className="ModsPage__CompactBack" aria-label="Geri">
                <AxoSymbol.Icon symbol="arrow-[start]" size={20} label={null} />
              </Dialog.Close>
              <select
                className="LayoutJump"
                aria-label="Bölüm seç"
                value={id}
                onChange={e => visit(e.target.value)}
              >
                {!current && <option value="add-account">Hesap Ekle</option>}
                {groups.flatMap(g =>
                  g.items.map(i => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))
                )}
              </select>
              {stack.length > 0 && (
                <button
                  type="button"
                  className="StudioBack"
                  aria-label="Önceki bölüm"
                  onClick={back}
                >
                  ←
                </button>
              )}
              <Dialog.Title>{current?.title ?? 'Hesap Ekle'}</Dialog.Title>
              <Dialog.Close className="ModsPage__Exit" aria-label="Kapat">
                <AxoSymbol.Icon symbol="x" size={20} label={null} />
              </Dialog.Close>
            </header>
            <div className="ModsPage__Body">
              <div ref={scroll} key={id} className="ModsPage__Scroll">
                <div className="ModsDrawer__SectionBody">
                  {current?.requiresRestart?.length ? (
                    <p className="ModsDrawer__Hint ModsPage__RestartNote">
                      Bu bölümdeki bazı ayarlar yeniden başlatınca geçerli olur;
                      diğerleri anında uygulanır.
                    </p>
                  ) : null}
                  {current ? current.render() : <AddAccount />}
                </div>
              </div>
              {current && (
                <SettingsPreview open={previewOpen} onToggle={setPreviewOpen} />
              )}
            </div>
            <UndoBar />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
