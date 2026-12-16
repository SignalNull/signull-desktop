// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod

// "Navigasyon ve düzen" bölümü (yan panel) ve çift tıklama tepkisi kancası.
// Mantık ve şema: layout/ (model.std.ts saf, *.dom.ts Signal'e uygulama).
import { useEffect, useRef, useState } from 'react';
import type { JSX, KeyboardEvent, ReactNode } from 'react';
import { Emoji } from '../../axo/emoji.std.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  DEFAULT_LAYOUT,
  HIDEABLE,
  ICONS,
  LOADING,
  NARROW,
  NAV_LOCKED,
  POWER,
  SIDES,
  THEME_ICON_DEFAULTS,
  WALLS,
  iconPack,
  move,
  moveNav,
} from './layout/model.std.ts';
import type {
  ChatMenuId,
  HideId,
  IconPack,
  Layout,
  MessageMenuId,
  NavId,
} from './layout/model.std.ts';
import { NAV_NAMES } from './layout/nav.dom.tsx';
import { isLowPower } from './layout/apply.dom.ts';
import {
  acquireMonitor,
  benchmark,
  usePowerState,
} from './layout/power.dom.ts';
import type { Benchmark } from './layout/power.dom.ts';
import { currentLayout, useLayout } from './layout/state.dom.ts';

/** 10. MOD HOOK (TimelineMessage): çift tıklamada gönderilecek tepki. */
export function quickReaction(): Emoji.Variant | undefined {
  const value = currentLayout().reaction;
  return Emoji.isEmoji(value)
    ? Emoji.ignorePreferredSkinTone(value)
    : undefined;
}

const MENU_NAMES: Readonly<Record<MessageMenuId, string>> = {
  download: 'İndir',
  reply: 'Yanıtla',
  sticker: 'Çıkartma favorisi',
  react: 'Tepki ver',
  replyPrivately: 'Özelden yanıtla',
  endPoll: 'Anketi bitir',
  forward: 'İlet',
  edit: 'Düzenle',
  select: 'Seç',
  copy: 'Kopyala',
  speak: 'Sesli oku',
  pin: 'Sabitle',
  star: 'Yıldızla',
  info: 'Bilgi',
  delete: 'Sil',
  retry: 'Yeniden dene',
};
const CHAT_NAMES: Readonly<Record<ChatMenuId, string>> = {
  read: 'Okundu/okunmadı',
  pin: 'Sohbeti sabitle',
  mute: 'Sessize al',
  folder: 'Klasöre ekle/çıkar',
  archive: 'Arşivle',
  delete: 'Sohbeti sil',
};
const HIDE_GROUPS: ReadonlyArray<
  readonly [string, ReadonlyArray<readonly [HideId, string]>]
> = [
  [
    'Navigasyon ve liste',
    [
      ['toggle', 'Çubuğu daraltma düğmesi'],
      ['badges', 'Sekme rozetleri'],
      ['avatars', 'Liste avatarları'],
      ['chatFolders', 'Sohbet klasörü sekmeleri'],
      ['chatSearch', 'Sohbet listesi arama kutusu'],
      ['compose', 'Yeni sohbet düğmesi'],
    ],
  ],
  [
    'Sohbet başlığı',
    [
      ['headerCall', 'Sesli arama düğmesi'],
      ['headerVideo', 'Görüntülü arama düğmesi'],
      ['headerSearch', 'Sohbette ara düğmesi'],
    ],
  ],
  [
    'Mesajlar ve yazma alanı',
    [
      ['times', 'Mesaj saatleri'],
      ['reactions', 'Mesaj altındaki tepkiler'],
      ['typing', '"Yazıyor" balonu'],
      ['fun', 'Emoji/çıkartma/GIF düğmesi'],
      ['attach', 'Ek (+) düğmesi'],
      ['mic', 'Sesli mesaj düğmesi'],
    ],
  ],
];

type OrderProps<T extends string> = Readonly<{
  label: string;
  order: ReadonlyArray<T>;
  hidden: ReadonlyArray<T>;
  names: Readonly<Record<T, string>>;
  locked?: ReadonlyArray<T>;
  onChange: (order: Array<T>, hidden: Array<T>) => void;
  reorder?: (order: ReadonlyArray<T>, from: number, to: number) => Array<T>;
}>;

/** Sıralanabilir liste: sürükle, ↑/↓ düğmeleri veya satırda Alt+Ok. */
function OrderList<T extends string>({
  label,
  order,
  hidden,
  names,
  locked = [],
  onChange,
  reorder = move,
}: OrderProps<T>): JSX.Element {
  const drag = useRef<T | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const [live, setLive] = useState('');
  function shift(from: number, to: number, focus?: string): void {
    const id = order[from];
    if (id === undefined || to < 0 || to >= order.length) return;
    const next = reorder(order, from, to);
    onChange(next, [...hidden]);
    setLive(`${names[id]} ${next.indexOf(id) + 1}. sırada`);
    if (focus) {
      requestAnimationFrame(() =>
        list.current
          ?.querySelector<HTMLElement>(`[data-id="${id}"] ${focus}`)
          ?.focus()
      );
    }
  }
  function onKey(e: KeyboardEvent, index: number): void {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    shift(index, index + (e.key === 'ArrowUp' ? -1 : 1), 'input,button');
  }
  return (
    <>
      <ul className="LayoutList" aria-label={label} ref={list}>
        {order.map((id, i) => (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Alt+Ok kısayolu, içteki denetimler odaklanır
          <li
            key={id}
            data-id={id}
            className="LayoutRow"
            draggable
            onDragStart={() => {
              drag.current = id;
            }}
            onDragEnd={() => {
              drag.current = null;
            }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              if (drag.current) shift(order.indexOf(drag.current), i);
              drag.current = null;
            }}
            onKeyDown={e => onKey(e, i)}
          >
            <span aria-hidden="true">⠿</span>
            {locked.includes(id) ? (
              <span>{names[id]} (her zaman görünür)</span>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={!hidden.includes(id)}
                  onChange={() =>
                    onChange(
                      [...order],
                      hidden.includes(id)
                        ? hidden.filter(x => x !== id)
                        : [...hidden, id]
                    )
                  }
                />
                {names[id]}
              </label>
            )}
            <button
              type="button"
              aria-label={names[id] + ' yukarı'}
              disabled={!i}
              onClick={() => shift(i, i - 1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={names[id] + ' aşağı'}
              disabled={i === order.length - 1}
              onClick={() => shift(i, i + 1)}
            >
              ↓
            </button>
          </li>
        ))}
      </ul>
      <span className="LayoutLive" role="status">
        {live}
      </span>
    </>
  );
}

function Select<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<T>;
  onChange: (value: T) => void;
}): JSX.Element {
  return (
    <label>
      {props.label}
      <select
        value={props.value}
        onChange={e => props.onChange(e.target.value as T)}
      >
        {props.options.map(v => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}

function Check(props: {
  label: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <label>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={() => props.onChange(!props.checked)}
      />
      {props.label}
    </label>
  );
}

function Range(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  text: string;
  onChange: (next: number) => void;
}): JSX.Element {
  return (
    <label>
      {props.label} · {props.text}
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={e => props.onChange(e.target.valueAsNumber)}
      />
    </label>
  );
}

function PowerPanel({ layout }: { layout: Layout }): JSX.Element {
  const power = usePowerState();
  const [runs, setRuns] = useState<Array<[string, Benchmark]>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Panel açıkken canlı ölçüm (kapalıyken sadece "Uyarlanabilir" modda).
  useEffect(() => acquireMonitor(), []);
  const low = isLowPower(layout);
  const s = power.sample;
  return (
    <>
      <p role="status">
        {`Durum: ${low ? 'tasarruf açık' : 'normal'} · ${power.onBattery ? 'pilde' : 'prizde'}`}
        {s
          ? ` · gecikme p95 ${s.lagP95} ms · uzun görev ${s.longTaskMs} ms/10 sn · yavaş kare %${Math.round(s.dropRatio * 100)} · bellek %${Math.round(s.heapRatio * 100)}`
          : ' · ilk ölçüm 10 sn içinde'}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await benchmark();
            setRuns(prev => [
              ...prev.slice(-3),
              [low ? 'Tasarruf' : 'Normal', result],
            ]);
            setError('');
          } catch {
            setError('Ölçüm alınamadı');
          }
          setBusy(false);
        }}
      >
        {busy ? 'Ölçülüyor…' : '3 sn ölç'}
      </button>
      {error && <p role="alert">{error}</p>}
      {runs.length > 0 && (
        <table className="LayoutBench">
          <caption>Ölçümler (bu pencere)</caption>
          <thead>
            <tr>
              <th scope="col">Mod</th>
              <th scope="col">Arayüz CPU</th>
              <th scope="col">GPU CPU</th>
              <th scope="col">Animasyon</th>
              <th scope="col">Gecikme p95</th>
            </tr>
          </thead>
          <tbody>
            {runs.map(([mode, r], i) => (
              // oxlint-disable-next-line react/no-array-index-key -- ölçüm geçmişi sabit sıralı
              <tr key={i} data-mode={mode}>
                <td>{mode}</td>
                <td data-cpu={r.rendererCpu}>%{r.rendererCpu}</td>
                <td>%{r.gpuCpu}</td>
                <td data-animations={r.animations}>{r.animations}</td>
                <td>{r.lagP95} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function LayoutSection(): JSX.Element {
  const [saved, save] = useLayout();
  const [theme] = useModSetting('theme', 'none');
  const [draft, setDraft] = useState<Layout | null>(null);
  const p = draft ?? saved;
  const [status, setStatus] = useState('');
  function change(patch: Partial<Layout>): void {
    setStatus('');
    setDraft({ ...p, ...patch });
  }
  const invalid = p.reaction !== '' && !Emoji.isEmoji(p.reaction);
  return (
    <div className="ModsSection LayoutEditor">
      <div className="LayoutSave">
        <button
          type="button"
          disabled={!draft || invalid}
          onClick={async () => {
            try {
              await save(p);
              setDraft(null);
              setStatus('Kaydedildi');
            } catch {
              setStatus('Kaydedilemedi');
            }
          }}
        >
          Uygula
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(null);
            setStatus('');
          }}
        >
          Vazgeç
        </button>
        <button type="button" onClick={() => setDraft(DEFAULT_LAYOUT)}>
          Sıfırla
        </button>
        <span role="status">{status}</span>
      </div>
      <section aria-label="Canlı önizleme">
        <strong>Canlı önizleme</strong>
        <div
          className="LayoutSample"
          data-wall={p.wall}
          data-side={p.side}
          style={{
            flexDirection: (
              { Alt: 'column-reverse', Sağ: 'row-reverse', Sol: 'row' } as const
            )[p.side],
          }}
        >
          <div>
            {p.nav
              .filter(n => !p.navHidden.includes(n))
              .map(n => (
                <small key={n}>{NAV_NAMES[n]}</small>
              ))}
          </div>
          <span
            style={{
              opacity: p.opacity / 100,
              border: p.border + 'px solid currentColor',
              boxShadow: '0 3px ' + p.shadow + 'px #0003',
            }}
          >
            Örnek mesaj
          </span>
        </div>
      </section>
      <section aria-label="Ana navigasyon">
        <strong>Ana navigasyon</strong>
        <p>
          Sürükle, ↑/↓ düğmelerini kullan veya satırda Alt+Ok. Sol çubukta bir
          sekme odaktayken Alt+Shift+Ok da sıralar. İşareti kaldırarak gizle.
        </p>
        <OrderList<NavId>
          label="Navigasyon sırası"
          order={p.nav}
          hidden={p.navHidden}
          names={NAV_NAMES}
          locked={NAV_LOCKED}
          reorder={moveNav}
          onChange={(nav, navHidden) => change({ nav, navHidden })}
        />
        <Select
          label="Konum"
          value={p.side}
          options={SIDES}
          onChange={side => change({ side })}
        />
        <Check
          label="Sekme adları"
          checked={p.labels}
          onChange={labels => change({ labels })}
        />
        <Check
          label="Geniş ekranda hızlı erişim sütunu"
          checked={p.wide}
          onChange={wide => change({ wide })}
        />
        <Select
          label="Dar pencere görünümü"
          value={p.narrow}
          options={NARROW}
          onChange={narrow => change({ narrow })}
        />
      </section>
      <section aria-label="Simgeler">
        <strong>Simgeler</strong>
        <Select
          label="Simge stili"
          value={p.icons}
          options={ICONS as ReadonlyArray<IconPack>}
          onChange={icons => change({ icons })}
        />
        <label>
          Bu temanın simgeleri
          <select
            value={p.packs[theme] ?? ''}
            onChange={e => {
              const packs = { ...p.packs };
              if (e.target.value) packs[theme] = e.target.value as IconPack;
              else delete packs[theme];
              change({ packs });
            }}
          >
            <option value="">Genel stili kullan</option>
            {ICONS.map(v => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <Check
          label={`Yerleşik temanın önerdiği simgeler${THEME_ICON_DEFAULTS[theme] ? ` (${THEME_ICON_DEFAULTS[theme]})` : ''}`}
          checked={p.themeIcons}
          onChange={themeIcons => change({ themeIcons })}
        />
        <p>Şu an: {iconPack(p, theme)}</p>
      </section>
      <section aria-label="Mesaj sağ tık menüsü">
        <strong>Mesaj sağ tık menüsü</strong>
        <OrderList<MessageMenuId>
          label="Mesaj menüsü sırası"
          order={p.menu}
          hidden={p.menuHidden}
          names={MENU_NAMES}
          onChange={(menu, menuHidden) => change({ menu, menuHidden })}
        />
      </section>
      <section aria-label="Sohbet listesi sağ tık menüsü">
        <strong>Sohbet listesi sağ tık menüsü</strong>
        <OrderList<ChatMenuId>
          label="Sohbet menüsü sırası"
          order={p.chatMenu}
          hidden={p.chatMenuHidden}
          names={CHAT_NAMES}
          onChange={(chatMenu, chatMenuHidden) =>
            change({ chatMenu, chatMenuHidden })
          }
        />
      </section>
      <section aria-label="Arayüz bileşenleri">
        <strong>Arayüz bileşenleri</strong>
        <p>
          İşareti kaldırılan bileşen gizlenir. Gönder düğmesi, yazma alanı ve
          kilit gizlenemez; kısayollar çalışmaya devam eder.
        </p>
        {HIDE_GROUPS.map(([title, items]) => (
          <fieldset key={title}>
            <legend>{title}</legend>
            {items.map(([id, label]) => (
              <Check
                key={id}
                label={label}
                checked={!p.hide.includes(id)}
                onChange={show =>
                  change({
                    hide: show
                      ? p.hide.filter(x => x !== id)
                      : HIDEABLE.filter(x => x === id || p.hide.includes(x)),
                  })
                }
              />
            ))}
          </fieldset>
        ))}
      </section>
      <section aria-label="Sohbet görünümü">
        <strong>Sohbet görünümü</strong>
        <Range
          label="Azami genişlik"
          value={p.width}
          min={0}
          max={1600}
          step={50}
          text={p.width ? p.width + ' px' : 'Otomatik'}
          onChange={width => change({ width })}
        />
        <Range
          label="Gölge"
          value={p.shadow}
          min={0}
          max={24}
          text={p.shadow + ' px'}
          onChange={shadow => change({ shadow })}
        />
        <Range
          label="Çerçeve"
          value={p.border}
          min={0}
          max={4}
          text={p.border + ' px'}
          onChange={border => change({ border })}
        />
        <Range
          label="Opaklık"
          value={p.opacity}
          min={60}
          max={100}
          text={p.opacity + '%'}
          onChange={opacity => change({ opacity })}
        />
        <label>
          Çift tıklamayla gönderilecek tepki
          <input
            value={p.reaction}
            maxLength={32}
            placeholder="Tek emoji gir veya boş bırak"
            onChange={e => change({ reaction: e.target.value.trim() })}
          />
        </label>
        {invalid && <p role="alert">Geçerli bir emoji gir.</p>}
      </section>
      <section aria-label="Duvar kâğıdı">
        <strong>Duvar kâğıdı</strong>
        <Select
          label="Desen"
          value={p.wall}
          options={WALLS}
          onChange={wall => change({ wall })}
        />
        <Range
          label="Yoğunluk"
          value={p.wallScale}
          min={50}
          max={200}
          step={10}
          text={`%${p.wallScale} boyut`}
          onChange={wallScale => change({ wallScale })}
        />
        <Range
          label="Desen opaklığı"
          value={p.wallOpacity}
          min={2}
          max={40}
          text={`%${p.wallOpacity}`}
          onChange={wallOpacity => change({ wallOpacity })}
        />
        <Check
          label="Hareketli (tasarrufta durur)"
          checked={p.wallMotion}
          onChange={wallMotion => change({ wallMotion })}
        />
      </section>
      <section aria-label="Yükleme ekranı">
        <strong>Yükleme ekranı</strong>
        <Select
          label="Yükleme ekranı"
          value={p.loading}
          options={LOADING}
          onChange={loading => change({ loading })}
        />
        <p>
          Açılış ve “Mesajlar yükleniyor” ekranı tema renkleriyle boyanır; ayrı
          “Uygulama iyileştiriliyor” penceresi son görülen tema renklerini
          kullanır.
        </p>
      </section>
      <section aria-label="Performans ve güç">
        <strong>Performans ve güç</strong>
        <Select
          label="Performans"
          value={p.power}
          options={POWER}
          onChange={power => change({ power })}
        />
        <Check
          label="Pilde otomatik tasarruf"
          checked={p.batterySaver}
          onChange={batterySaver => change({ batterySaver })}
        />
        <Check
          label="Sayfa geçişleri"
          checked={p.motion}
          onChange={motion => change({ motion })}
        />
        <p>
          Tasarruf: animasyon, geçiş, bulanıklık, hareketli duvar kâğıdı ve GIF
          otomatik oynatma kapanır. Uyarlanabilir: gecikme veya uzun görev eşiği
          iki ölçüm penceresi aşılınca açılır, üç sakin pencerede kapanır.
        </p>
        <PowerPanel layout={saved} />
      </section>
    </div>
  );
}

registerModSection({
  id: 'layout',
  title: 'Navigasyon ve düzen',
  icon: 'appearance',
  order: 105,
  render: () => <LayoutSection />,
});
