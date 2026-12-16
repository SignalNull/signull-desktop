// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// "Görünüm ve tema": tema mağazası (önizleme kartları, kaynak rozeti), imzalı
// topluluk kataloğu, canlı düzenleyici, içe/dışa aktarma ve başlık çubuğu rengi. Stiller satır içi: kart renkleri
// zaten temadan geliyor ve çekirdek mods.scss'e dokunmuyoruz.
import { useEffect, useId, useState } from 'react';
import type { CSSProperties, JSX } from 'react';

import { ExperimentalAxoSegmentedControl } from '../../axo/AxoSegmentedControl.dom.tsx';
import { AxoSymbol } from '../../axo/AxoSymbol.dom.tsx';
import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { invokeMod, onMod } from '../settings.sandbox.ts';
import { COLOR_FIELDS, compileThemeCss, themeSchema } from '../theme.std.ts';
import type { ColorKey, ColorsType, ThemeType } from '../theme.std.ts';

type ThemeSource = 'builtin' | 'catalog' | 'local';
type ThemeEntry = Readonly<{
  id: string;
  name: string;
  author?: string;
  source: ThemeSource;
  theme: ThemeType;
}>;
type CatalogEntry = Readonly<{
  id: string;
  name: string;
  author: string;
  version: string;
  description?: string;
  preview: Readonly<{ light?: ColorsType; dark?: ColorsType }>;
  installedVersion?: string;
  updateAvailable: boolean;
  publisherFingerprint?: string;
  publisherChanged: boolean;
}>;
type CatalogResult = Readonly<{
  ok: boolean;
  name?: string;
  themes?: ReadonlyArray<CatalogEntry>;
  error?: string;
}>;

const SOURCE_LABEL: Readonly<Record<ThemeSource, string>> = {
  builtin: 'Yerleşik',
  catalog: 'Doğrulanmış (katalog)',
  local: 'Yerel (doğrulanmamış)',
};
const FILTERS: ReadonlyArray<{ value: 'all' | ThemeSource; label: string }> = [
  { value: 'all', label: 'Tümü' },
  { value: 'builtin', label: 'Yerleşik' },
  { value: 'catalog', label: 'Doğrulanmış (katalog)' },
  { value: 'local', label: 'Yerel (doğrulanmamış)' },
];

function SourceBadge({ source }: { source: ThemeSource }): JSX.Element {
  return (
    <span
      data-source={source}
      style={{
        alignSelf: 'flex-start',
        padding: '1px 6px',
        borderRadius: 6,
        fontSize: 11,
        fontWeight: 500,
        color:
          source === 'local'
            ? 'var(--axo-color-label-primary)'
            : 'var(--axo-color-label-accent)',
        background:
          source === 'local'
            ? 'var(--axo-color-surface-quaternary)'
            : 'var(--axo-color-fill-accent-tint)',
        boxShadow:
          source === 'local'
            ? 'inset 0 0 0 1px var(--axo-color-border-secondary)'
            : undefined,
      }}
    >
      {SOURCE_LABEL[source]}
    </span>
  );
}
type ThemeList = Readonly<{
  active: string;
  themes: ReadonlyArray<ThemeEntry>;
  errors: ReadonlyArray<string>;
}>;
type ActionResult = Readonly<{ ok: boolean; id?: string; error?: string }>;
type Mode = 'light' | 'dark';

const PREVIEW_STYLE_ID = 'signal-mods-theme-preview';

function currentMode(): Mode {
  return document.body.classList.contains('dark-theme') ? 'dark' : 'light';
}

// Tema alanı boşsa Signal'in o anki token'ı görünsün.
function pick(colors: ColorsType | undefined, key: ColorKey, fallback: string) {
  return colors?.[key] ?? fallback;
}

function ChatMockup({
  colors,
}: {
  colors: ColorsType | undefined;
}): JSX.Element {
  const bubble: CSSProperties = {
    maxWidth: '94%',
    padding: '3px 8px',
    borderRadius: 10,
    fontSize: 14,
    lineHeight: 1.4,
  };
  const incomingText = pick(
    colors,
    'incomingText',
    'var(--axo-color-label-primary)'
  );
  const outgoingText = pick(colors, 'outgoingText', '#ffffff');
  return (
    <div
      aria-hidden
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        overflow: 'hidden',
        borderRadius: 8,
        background: pick(
          colors,
          'background',
          'var(--axo-color-surface-primary)'
        ),
        boxShadow: 'inset 0 0 0 1px var(--axo-color-border-primary)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '7px 10px',
          fontSize: 14,
          background: pick(
            colors,
            'header',
            'var(--axo-color-surface-secondary)'
          ),
          color: pick(colors, 'headerText', 'var(--axo-color-label-primary)'),
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            background: pick(colors, 'accent', 'var(--axo-color-fill-accent)'),
          }}
        />
        Ayşe
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          padding: '4px 8px 8px',
        }}
      >
        <span
          style={{
            ...bubble,
            alignSelf: 'flex-start',
            borderEndStartRadius: 3,
            background: pick(
              colors,
              'incomingBubble',
              'var(--axo-color-surface-message-incoming)'
            ),
            color: incomingText,
            boxShadow: colors?.incomingBorder
              ? `inset 0 0 0 1px ${colors.incomingBorder}`
              : undefined,
          }}
        >
          Selam!{' '}
          <span
            style={{
              fontSize: 12,
              color: pick(colors, 'incomingMeta', incomingText),
              opacity: colors?.incomingMeta ? 1 : 0.7,
            }}
          >
            10:24
          </span>
        </span>
        <span
          style={{
            ...bubble,
            alignSelf: 'flex-end',
            borderEndEndRadius: 3,
            background: pick(
              colors,
              'outgoingBubble',
              'var(--axo-color-surface-message-outgoing)'
            ),
            color: outgoingText,
          }}
        >
          Nasılsın?{' '}
          <span
            style={{
              fontSize: 12,
              color: pick(colors, 'outgoingMeta', outgoingText),
              opacity: colors?.outgoingMeta ? 1 : 0.7,
            }}
          >
            10:25
          </span>
        </span>
      </div>
    </div>
  );
}

async function shareCard(theme: ThemeType): Promise<boolean> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  function panel(
    x: number,
    y: number,
    width: number,
    height: number,
    r: number,
    color: string
  ): void {
    if (!ctx) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  panel(0, 0, 1200, 720, 0, '#101722');
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 46px system-ui';
  ctx.fillText(theme.name, 62, 90, 833);
  ctx.font = '500 28px system-ui';
  ctx.fillText('SigNull', 1020, 84);
  for (const mode of ['light', 'dark'] as const) {
    const dark = mode === 'dark';
    const x = dark ? 616 : 60;
    const c = theme[mode] ?? {};
    const text = c.text ?? (dark ? '#ffffff' : '#172130');
    panel(x, 144, 524, 516, 30, c.background ?? (dark ? '#192433' : '#edf3fa'));
    panel(
      x + 18,
      164,
      488,
      76,
      20,
      c.header ?? c.surface ?? (dark ? '#263443' : '#ffffff')
    );
    ctx.fillStyle = c.headerText ?? text;
    ctx.font = '600 25px system-ui';
    ctx.fillText(dark ? 'Koyu görünüm' : 'Açık görünüm', x + 44, 212);
    for (let row = 0; row < 3; row += 1) {
      const outgoing = row === 1;
      const left = x + (outgoing ? 146 : 26);
      const y = 280 + row * 110;
      panel(
        left,
        y,
        352,
        78,
        theme.radius?.bubble ?? 18,
        outgoing
          ? (c.outgoingBubble ?? '#2368b8')
          : (c.incomingBubble ?? (dark ? '#263443' : '#ffffff'))
      );
      ctx.fillStyle = outgoing
        ? (c.outgoingText ?? '#ffffff')
        : (c.incomingText ?? text);
      ctx.font = '24px system-ui';
      ctx.fillText(
        ['Sahilde buluşalım mı?', 'Beşte oradayım.', 'Görüşürüz!'][row] ?? '',
        left + 20,
        y + 48
      );
    }
  }
  return invokeMod<boolean>(
    'mods:themes:share-card',
    canvas.toDataURL('image/png')
  );
}

function ThemeCard({
  label,
  author,
  source,
  colors,
  active,
  onSelect,
}: {
  label: string;
  author?: string;
  source?: ThemeSource;
  colors: ColorsType | undefined;
  active: boolean;
  onSelect: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={[label, author, source && SOURCE_LABEL[source]]
        .filter(Boolean)
        .join(', ')}
      onClick={onSelect}
      className="ModsThemeCard"
    >
      <ChatMockup colors={colors} />
      <span className="ModsThemeCard__Label">
        <span>{label}</span>
        {active && <AxoSymbol.Icon size={16} symbol="check" label={null} />}
      </span>
      {source && <SourceBadge source={source} />}
    </button>
  );
}

// İmzalı topluluk kataloğu. Ağ isteği sadece "Kataloğu aç/Yenile" ile, main'de.
function CatalogStore({ mode }: { mode: Mode }): JSX.Element {
  const [url, setUrl] = useModSetting<unknown>('themes.catalog-url', '');
  const [rawFollows, saveFollows] = useModSetting<unknown>(
    'themes.follow',
    null
  );
  const follows: Array<string> = Array.isArray(rawFollows)
    ? rawFollows
        .filter((v): v is string => typeof v === 'string' && v.length <= 2100)
        .slice(0, 25)
    : [];
  const [only, setOnly] = useState(false);
  const publisher = (author: string) => JSON.stringify([url, author]);
  const [draftUrl, setDraftUrl] = useState(typeof url === 'string' ? url : '');
  const [result, setResult] = useState<CatalogResult>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const urlId = useId();

  const load = async () => {
    setBusy(true);
    setMessage(undefined);
    let next: CatalogResult;
    try {
      if (draftUrl.trim() !== url) {
        await setUrl(draftUrl.trim());
      }
      next = await invokeMod<CatalogResult>('mods:themes:catalog');
    } catch {
      next = { ok: false, error: 'Katalog alınamadı.' };
    }
    setResult(next);
    setBusy(false);
  };
  const act = async (
    channel: 'catalog-install' | 'catalog-remove',
    entry: CatalogEntry
  ) => {
    setBusy(true);
    let res: ActionResult;
    try {
      res = await invokeMod<ActionResult>(
        `mods:themes:${channel}`,
        entry.id,
        // 63: düğme zaten "yeni anahtarı onayla" diyorsa onay verilmiş sayılır.
        channel === 'catalog-install' && entry.publisherChanged
      );
    } catch {
      res = { ok: false };
    }
    setBusy(false);
    if (!res.ok) {
      setMessage({ error: true, text: res.error ?? 'İşlem başarısız.' });
      return;
    }
    const installed = channel === 'catalog-install';
    setMessage({
      error: false,
      text: installed
        ? `${entry.name} ${entry.version} kuruldu ve uygulandı.`
        : `${entry.name} kaldırıldı.`,
    });
    setResult(prev => ({
      ...prev,
      ok: true,
      themes: prev?.themes?.map(t =>
        t.id === entry.id
          ? {
              ...t,
              installedVersion: installed ? t.version : undefined,
              updateAvailable: false,
              publisherChanged: false,
            }
          : t
      ),
    }));
  };

  return (
    <div
      role="group"
      aria-labelledby="ModsSection__Catalog"
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <span className="ModsSection__Label" id="ModsSection__Catalog">
        Topluluk kataloğu
      </span>
      <label htmlFor={urlId} style={{ fontSize: 13 }}>
        Katalog adresi (HTTPS veya yerel dosya yolu)
      </label>
      <div className="ModsDrawer__AddFormRow">
        <input
          id={urlId}
          className="ModsDrawer__Input"
          value={draftUrl}
          maxLength={2048}
          placeholder="https://…/catalog.json"
          spellCheck={false}
          onChange={e => setDraftUrl(e.target.value)}
        />
        <button
          type="button"
          className="ModsDrawer__Button"
          disabled={busy || !draftUrl.trim()}
          onClick={load}
        >
          {result?.ok ? 'Yenile' : 'Kataloğu aç'}
        </button>
      </div>
      <p className="ModsDrawer__Hint">
        Gizlilik: kataloğu açmak veya tema kurmak, katalog sunucusuna IP
        adresini gösterir. İstek sadece bu düğmeye basınca yapılır. Sadece
        imzası uygulamadaki anahtarla doğrulanan katalog kabul edilir; temalar
        kod değil, doğrulanmış JSON dosyasıdır.
      </p>
      {busy && <p className="ModsDrawer__Hint">Yükleniyor…</p>}
      {result && !result.ok && (
        <p className="ModsDrawer__Error" role="alert">
          {result.error}
        </p>
      )}
      {message && (
        <p
          className={message.error ? 'ModsDrawer__Error' : 'ModsDrawer__Hint'}
          role="status"
        >
          {message.text}
        </p>
      )}
      {result?.ok && (
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={() => setOnly(!only)}
          />
          Yalnızca takip ettiğim yayıncılar
        </label>
      )}
      {result?.ok && result.themes && (
        <ul
          aria-label={`Katalog: ${result.name ?? ''}`}
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fill, minmax(min(100%, 156px), 1fr))',
            gap: 12,
            margin: 0,
            padding: 0,
            listStyle: 'none',
          }}
        >
          {result.themes.length === 0 && <li>Katalog boş.</li>}
          {only &&
            !result.themes.some(t => follows.includes(publisher(t.author))) && (
              <li>Bu katalogda takip edilen yayıncı yok.</li>
            )}
          {result.themes
            .filter(t => !only || follows.includes(publisher(t.author)))
            .map(entry => (
              <li
                key={entry.id}
                aria-label={entry.name}
                className="ModsThemeCard"
                style={{ cursor: 'default' }}
              >
                <ChatMockup colors={entry.preview[mode]} />
                <span className="ModsThemeCard__Label">
                  <span>{entry.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 400 }}>
                    {entry.version}
                  </span>
                </span>
                <span className="ModsDrawer__Hint">
                  {entry.author}
                  {entry.description ? ` · ${entry.description}` : ''}
                </span>
                <span className="ModsDrawer__Hint">
                  {entry.publisherFingerprint
                    ? `Yayıncı imzalı · ${entry.publisherFingerprint}`
                    : 'Yayıncı imzası yok (yalnızca katalog imzası)'}
                </span>
                {entry.publisherChanged && (
                  <p className="ModsDrawer__Error" role="alert">
                    Yayıncı anahtarı, kurduğun sürümdekinden farklı. Yayıncı
                    anahtarını değiştirmiş olabilir ya da tema başka biri
                    tarafından yayımlanıyor olabilir.
                  </p>
                )}
                <div
                  className="ModsDrawer__AddFormRow"
                  style={{ flexWrap: 'wrap' }}
                >
                  <button
                    type="button"
                    className="ModsDrawer__Button ModsDrawer__Button--secondary"
                    aria-pressed={follows.includes(publisher(entry.author))}
                    disabled={
                      busy ||
                      (!follows.includes(publisher(entry.author)) &&
                        follows.length >= 25)
                    }
                    onClick={() =>
                      saveFollows(
                        follows.includes(publisher(entry.author))
                          ? follows.filter(v => v !== publisher(entry.author))
                          : [...follows, publisher(entry.author)]
                      )
                    }
                  >
                    {follows.includes(publisher(entry.author))
                      ? 'Takip ediliyor'
                      : 'Yayıncıyı takip et'}
                  </button>
                  {entry.installedVersion === undefined ? (
                    <button
                      type="button"
                      className="ModsDrawer__Button"
                      disabled={busy}
                      aria-label={`${entry.name} kur`}
                      onClick={() => act('catalog-install', entry)}
                    >
                      Kur
                    </button>
                  ) : (
                    <>
                      {entry.updateAvailable && (
                        <button
                          type="button"
                          className="ModsDrawer__Button"
                          disabled={busy}
                          aria-label={`${entry.name} güncelle`}
                          onClick={() => act('catalog-install', entry)}
                        >
                          {entry.publisherChanged
                            ? 'Yeni yayıncı anahtarını onayla ve güncelle'
                            : 'Güncelle'}{' '}
                          ({entry.installedVersion} → {entry.version})
                        </button>
                      )}
                      <button
                        type="button"
                        className="ModsDrawer__Button ModsDrawer__Button--secondary"
                        disabled={busy}
                        aria-label={`${entry.name} kaldır`}
                        onClick={() => act('catalog-remove', entry)}
                      >
                        Kaldır
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

function ColorRow({
  field,
  value,
  onChange,
}: {
  field: (typeof COLOR_FIELDS)[number];
  value: string | undefined;
  onChange: (next: string | undefined) => void;
}): JSX.Element {
  const id = useId();
  // <input type=color> sadece #rrggbb anlar; diğer biçimler değiştirilene kadar korunur.
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}
    >
      <label htmlFor={id} style={{ fontSize: 13 }}>
        {field.label}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {value === undefined ? (
          <span className="ModsDrawer__Hint">Signal</span>
        ) : (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            aria-label={`${field.label} sıfırla`}
            onClick={() => onChange(undefined)}
          >
            Sıfırla
          </button>
        )}
        <input
          id={id}
          type="color"
          value={hex}
          onChange={e => onChange(e.target.value)}
          style={{ width: 36, height: 24, padding: 0, border: 'none' }}
        />
      </div>
    </div>
  );
}

function ThemeEditor({
  initial,
  onClose,
}: {
  initial: ThemeType;
  onClose: () => void;
}): JSX.Element {
  const [draft, setDraft] = useState<ThemeType>(initial);
  const [mode, setMode] = useState<Mode>(currentMode);
  const [error, setError] = useState('');
  const nameId = useId();
  const validation = themeSchema.safeParse(draft);

  // Canlı önizleme: aktif temanın stilinden sonra eklenir, eşit özgüllükte kazanır.
  useEffect(() => {
    let style = document.getElementById(PREVIEW_STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = PREVIEW_STYLE_ID;
    }
    const parsed = themeSchema.safeParse(draft);
    style.textContent = parsed.success ? compileThemeCss(parsed.data) : '';
    document.head.append(style);
  }, [draft]);
  useEffect(
    () => () => document.getElementById(PREVIEW_STYLE_ID)?.remove(),
    []
  );

  const colors = draft[mode];
  const setColor = (key: ColorKey, value: string | undefined) => {
    setDraft(prev => {
      const next: ColorsType = { ...prev[mode] };
      if (value === undefined) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return { ...prev, [mode]: next };
    });
  };

  return (
    <div
      role="group"
      aria-label="Tema düzenleyici"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <label className="ModsSection__Label" htmlFor={nameId}>
        Tema adı
      </label>
      <input
        id={nameId}
        className="ModsDrawer__Input"
        value={draft.name}
        maxLength={64}
        onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
      />
      <ExperimentalAxoSegmentedControl.Root
        label="Düzenlenen mod"
        variant="track"
        width="full"
        itemWidth="equal"
        value={mode}
        onValueChange={next => {
          if (next === 'light' || next === 'dark') {
            setMode(next);
          }
        }}
      >
        <ExperimentalAxoSegmentedControl.Item value="light">
          <ExperimentalAxoSegmentedControl.ItemText>
            Açık
          </ExperimentalAxoSegmentedControl.ItemText>
        </ExperimentalAxoSegmentedControl.Item>
        <ExperimentalAxoSegmentedControl.Item value="dark">
          <ExperimentalAxoSegmentedControl.ItemText>
            Koyu
          </ExperimentalAxoSegmentedControl.ItemText>
        </ExperimentalAxoSegmentedControl.Item>
      </ExperimentalAxoSegmentedControl.Root>
      <ChatMockup colors={colors} />
      {mode !== currentMode() && (
        <p className="ModsDrawer__Hint">
          Uygulama şu an diğer modda; canlı önizleme kartta görünür.
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {COLOR_FIELDS.map(field => (
          <ColorRow
            key={field.key}
            field={field}
            value={colors?.[field.key]}
            onChange={value => setColor(field.key, value)}
          />
        ))}
      </div>
      {!validation.success && (
        <p className="ModsDrawer__Error">
          {validation.error.issues[0]?.path.join('.') === 'name'
            ? 'Tema adı 1-64 karakter olmalı.'
            : 'Tema geçersiz.'}
        </p>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
      <div className="ModsDrawer__AddFormRow">
        <button
          type="button"
          className="ModsDrawer__Button"
          disabled={!validation.success}
          onClick={async () => {
            const result = await invokeMod<ActionResult>(
              'mods:themes:save',
              draft
            );
            if (result.ok) {
              onClose();
            } else {
              setError(result.error ?? 'Kaydedilemedi.');
            }
          }}
        >
          Kaydet ve uygula
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={onClose}
        >
          Vazgeç
        </button>
      </div>
    </div>
  );
}

function ThemeSection(): JSX.Element {
  const [filter, setFilter] = useState<'all' | ThemeSource>('all');
  const [list, setList] = useState<ThemeList>();
  const [editing, setEditing] = useState<ThemeType>();
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const [titleBar, setTitleBar] = useModSetting<unknown>(
    'themes.titlebar',
    true
  );
  const mode = currentMode();

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const next = await invokeMod<ThemeList>('mods:themes:list');
      if (alive) {
        setList(next);
      }
    };
    void refresh();
    const off = onMod('mods:themes:changed', refresh);
    return () => {
      alive = false;
      off();
    };
  }, []);

  if (!list) {
    return <p className="ModsDrawer__Hint">Yükleniyor…</p>;
  }
  if (editing) {
    return (
      <div className="ModsSection">
        <ThemeEditor initial={editing} onClose={() => setEditing(undefined)} />
      </div>
    );
  }

  const active = list.themes.find(t => t.id === list.active);
  const report = (result: ActionResult, success: string) => {
    if (result.ok) {
      setMessage({ error: false, text: success });
    } else if (result.error) {
      setMessage({ error: true, text: result.error });
    }
  };

  return (
    <div className="ModsSection">
      {/* Hızlı seçim (klavye); kartlarla aynı değer. "Tema" etiketi tekil kalmalı. */}
      <label className="ModsSection__Label" htmlFor="ModsSection__Theme">
        Tema
      </label>
      <select
        id="ModsSection__Theme"
        className="ModsDrawer__Input"
        value={list.active}
        onChange={e => invokeMod('mods:themes:set', e.target.value)}
      >
        <option value="none">Signal varsayılanı</option>
        {list.themes.map(t => (
          <option key={t.id} value={t.id}>
            {t.author ? `${t.name} — ${t.author}` : t.name}
          </option>
        ))}
      </select>
      <span className="ModsSection__Label" id="ModsSection__ThemeStore">
        Mağaza
      </span>
      <label>
        Kaynak{' '}
        <select
          aria-label="Tema kaynağı"
          value={filter}
          onChange={e => {
            const next = FILTERS.find(f => f.value === e.target.value);
            if (next) {
              setFilter(next.value);
            }
          }}
        >
          {FILTERS.map(f => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <p className="ModsDrawer__Hint">
        Doğrulanmış temalar imzalı katalogdan kurulur ve içerikleri katalogdaki
        SHA-256 ile eşleşir. Klasöre bırakılan veya içe aktarılan temalar da
        çalışır, ama yerel (doğrulanmamış) olarak işaretlenir.
      </p>
      {filter !== 'all' && !list.themes.some(t => t.source === filter) && (
        <p>Bu kaynaktan tema yok.</p>
      )}
      <div
        role="group"
        aria-labelledby="ModsSection__ThemeStore"
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fill, minmax(min(100%, 156px), 1fr))',
          gap: 12,
        }}
      >
        {filter === 'all' && (
          <ThemeCard
            label="Signal varsayılanı"
            colors={
              mode === 'dark'
                ? {
                    background: '#191919',
                    header: '#1e1e1e',
                    headerText: '#ffffff',
                    incomingBubble: '#323232',
                    incomingText: '#ffffff',
                    outgoingBubble: '#2267f5',
                    accent: '#6776ff',
                  }
                : {
                    background: '#fafafa',
                    header: '#f5f5f5',
                    headerText: '#191919',
                    incomingBubble: '#ebebeb',
                    incomingText: '#191919',
                    outgoingBubble: '#2267f5',
                    accent: '#3b45fd',
                  }
            }
            active={list.active === 'none'}
            onSelect={() => invokeMod('mods:themes:set', 'none')}
          />
        )}
        {list.themes
          .filter(t => filter === 'all' || t.source === filter)
          .map(t => (
            <ThemeCard
              key={t.id}
              label={t.name}
              author={t.author}
              source={t.source}
              colors={t.theme[mode]}
              active={t.id === list.active}
              onSelect={() => invokeMod('mods:themes:set', t.id)}
            />
          ))}
      </div>
      <div className="ModsDrawer__AddFormRow" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="ModsDrawer__Button"
          onClick={() =>
            setEditing(
              active
                ? {
                    ...active.theme,
                    name: `${active.name} (düzenleme)`.slice(0, 64),
                  }
                : { name: 'Yeni tema' }
            )
          }
        >
          {active ? 'Düzenle' : 'Yeni tema'}
        </button>
        {active && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={async () => {
              try {
                if (await shareCard(active.theme))
                  setMessage({
                    error: false,
                    text: 'Paylaşım kartı kaydedildi.',
                  });
              } catch {
                setMessage({ error: true, text: 'Kart kaydedilemedi.' });
              }
            }}
          >
            Paylaşım kartı
          </button>
        )}
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={!active}
          onClick={async () => {
            report(
              await invokeMod<ActionResult>('mods:themes:export', list.active),
              'Tema dışa aktarıldı.'
            );
          }}
        >
          Dışa aktar
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            report(
              await invokeMod<ActionResult>('mods:themes:import'),
              'Tema içe aktarıldı ve uygulandı.'
            );
          }}
        >
          İçe aktar
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={async () => {
            await invokeMod('mods:themes:open-folder');
          }}
        >
          Klasörü aç
        </button>
        {list.active.startsWith('catalog:') && (
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={async () => {
              report(
                await invokeMod<ActionResult>(
                  'mods:themes:catalog-remove',
                  list.active.slice('catalog:'.length)
                ),
                'Katalog teması kaldırıldı.'
              );
            }}
          >
            Kaldır
          </button>
        )}
      </div>
      <CatalogStore mode={mode} />
      {message && (
        <p
          className={message.error ? 'ModsDrawer__Error' : 'ModsDrawer__Hint'}
          role="status"
        >
          {message.text}
        </p>
      )}
      {navigator.userAgent.includes('Windows') && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 13 }}>Başlık çubuğu rengi (Windows 11)</span>
          <AxoSwitch.Root
            label="Başlık çubuğu rengi"
            checked={titleBar === true}
            onCheckedChange={next => setTitleBar(next)}
          />
        </div>
      )}
      <p className="ModsDrawer__Hint">
        Klasöre .json tema bırak; kaydettiğin an uygulanır. Biçim:
        ts/mods/README.md
      </p>
      {list.errors.map(error => (
        <p key={error} className="ModsDrawer__Error">
          {error}
        </p>
      ))}
    </div>
  );
}

registerModSection({
  id: 'theme',
  title: 'Görünüm ve tema',
  icon: 'palette',
  order: 10,
  render: () => <ThemeSection />,
});
