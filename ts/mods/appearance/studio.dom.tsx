// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
// oxlint-disable signal-desktop/enforce-file-suffix -- ayar köprüsü
import { useEffect, useState, useRef } from 'react';
import type { JSX } from 'react';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  getModSetting,
  subscribeModSettings,
  whenModSettingsReady,
  invokeMod,
  onMod,
  sendMod,
} from '../settings.sandbox.ts';
import { setMediaPolicy, batteryPolicy } from './battery.std.ts';
import { getPowerState } from './layout/power.dom.ts';
import { setHoldSend, setStudioCalm } from './hooks.std.ts';
import { bindMotion } from './motion.dom.ts';
import {
  allowed,
  animate,
  curve,
  fluid,
  handoff,
  installCalmScroll,
  motion,
  motionSchema as schema,
  readMotion as read,
  stop,
} from './transition.dom.ts';
import { bindListMotion, setNextDrawerDuration } from './listMotion.dom.ts';
import { bindReorder } from './reorder.dom.ts';
import {
  SUN_CITIES,
  SUN_KEY,
  getSunTimes,
  getWarmth,
  readSunLocation,
} from './sun.std.ts';
import { formatMiB, readMemory, type MemoryReading } from './memory.std.ts';
const key = 'studio.motion';
export function flyMessage(): void {
  if (
    motion.config.mode !== 'Akıcı' ||
    !allowed() ||
    performance.now() < motion.pausedUntil
  )
    return;
  const before = document
    .querySelector('.ConversationView__composition-area')
    ?.getBoundingClientRect();
  const old = document.querySelectorAll('.module-message__container--outgoing');
  if (!before) return;
  const start = performance.now();
  function frame(): void {
    const next = Array.from(
      document.querySelectorAll('.module-message__container--outgoing')
    ).at(-1);
    if (next && !Array.from(old).includes(next) && before) {
      const box = next.getBoundingClientRect();
      if (box.bottom > 0 && box.top < innerHeight)
        animate(
          next,
          [
            {
              transform:
                'translate(' +
                (before.left + before.width / 2 - (box.left + box.width / 2)) +
                'px,' +
                (before.top - box.top) +
                'px) scale(.8)',
              opacity: 0.3,
            },
            { transform: 'none', opacity: 1 },
          ],
          motion.config
        );
    } else if (performance.now() - start < 450) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
let themeTransition: ViewTransition | undefined;
let origin: { x: number; y: number; time: number } | undefined;
export function paintTheme(paint: () => void): void {
  const point = origin;
  origin = undefined;
  if (
    !point ||
    performance.now() - point.time > 1500 ||
    !allowed() ||
    motion.config.mode !== 'Akıcı' ||
    !document.startViewTransition ||
    performance.now() < motion.pausedUntil
  ) {
    paint();
    return;
  }
  themeTransition?.skipTransition();
  const transition = document.startViewTransition(paint);
  themeTransition = transition;
  void (async () => {
    try {
      await transition.ready;
      const pos = ' at ' + point.x + 'px ' + point.y + 'px)';
      document.documentElement.animate(
        {
          clipPath: [
            'circle(0px' + pos,
            'circle(' + Math.hypot(innerWidth, innerHeight) + 'px' + pos,
          ],
        },
        {
          duration: motion.config.duration * 1.5,
          pseudoElement: '::view-transition-new(root)',
          easing: 'ease-out',
        }
      );
    } catch {
      /* Yeni seçim eski geçişi kesebilir. */
    }
  })();
}
function bindStudioGestures(): void {
  const enabled = fluid;
  let edge: { x: number; y: number; t: number; id: number } | undefined;
  document.addEventListener(
    'pointerdown',
    e => {
      if (
        e.isPrimary &&
        e.button === 0 &&
        enabled() &&
        e.clientX <= 12 &&
        !document.querySelector('[role="dialog"]')
      )
        edge = {
          x: e.clientX,
          y: e.clientY,
          t: performance.now(),
          id: e.pointerId,
        };
    },
    true
  );
  document.addEventListener(
    'pointercancel',
    () => {
      edge = undefined;
    },
    true
  );
  document.addEventListener(
    'pointerup',
    e => {
      if (!edge || edge.id !== e.pointerId) return;
      const { x, y, t } = edge;
      edge = undefined;
      const dx = e.clientX - x;
      if (
        !enabled() ||
        dx < 50 ||
        Math.abs(e.clientY - y) > dx / 2 ||
        document.querySelector('[role="dialog"]')
      )
        return;
      const speed = dx / Math.max(1, performance.now() - t);
      // Açılış geçişi listMotion'da (kesilebilir); süre hıza göre.
      setNextDrawerDuration(Math.max(120, Math.min(360, 240 / speed)));
      document
        .querySelector<HTMLButtonElement>('.ModsDrawer__NavButton')
        ?.click();
    },
    true
  );
  let swipe: { panel: HTMLElement; x: number; t: number } | undefined;
  document.addEventListener(
    'pointerdown',
    e => {
      if (
        !enabled() ||
        !(e.target instanceof Element) ||
        !e.target.closest('.ModsDrawer__Header') ||
        e.target.closest('button')
      )
        return;
      const panel = e.target.closest<HTMLElement>('.ModsDrawer');
      if (!panel) return;
      // Süren açılış/kapanış geçişi yakalanır: panel olduğu yerden sürüklenir.
      const offset = Math.min(0, panel.getBoundingClientRect().left);
      stop(panel);
      panel.style.translate = offset + 'px 0px';
      panel.setPointerCapture(e.pointerId);
      swipe = { panel, x: e.clientX - offset, t: performance.now() };
    },
    true
  );
  document.addEventListener(
    'pointermove',
    e => {
      if (swipe)
        swipe.panel.style.translate =
          Math.min(0, e.clientX - swipe.x) + 'px 0px';
    },
    true
  );
  function release(e: PointerEvent): void {
    if (!swipe) return;
    const { panel, x, t } = swipe;
    swipe = undefined;
    const dx = Math.max(0, x - e.clientX);
    const speed = dx / Math.max(1, performance.now() - t);
    const close =
      e.type === 'pointerup' &&
      (dx > panel.clientWidth * 0.35 || (dx > 24 && speed > 0.55));
    panel.style.removeProperty('translate');
    const shut = () =>
      panel.querySelector<HTMLButtonElement>('.ModsDrawer__Close')?.click();
    const animation = handoff(
      'drawer',
      panel,
      [
        { translate: -dx + 'px 0px' },
        { translate: (close ? -panel.offsetWidth : 0) + 'px 0px' },
      ],
      {
        duration: Math.max(80, motion.config.duration / (1 + speed)),
        easing: 'ease-out',
      }
    );
    if (!animation) {
      if (close) shut();
      return;
    }
    animation.onfinish = () => {
      if (close) shut();
    };
  }
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
}
let battery: { level: number; charging: boolean } | undefined;
export async function startStudio(): Promise<void> {
  await whenModSettingsReady();
  const root = document.documentElement;
  function updateLight(): void {
    const warmth = getWarmth(
      new Date(),
      readSunLocation(getModSetting<unknown>(SUN_KEY, null))
    );
    root.style.setProperty('--studio-warmth', Math.round(warmth * 100) + '%');
  }
  updateLight();
  setInterval(updateLight, 60000);
  bindStudioGestures();
  bindMotion({
    active: () => motion.config.mode !== 'Kapalı',
    fluent: fluid,
    // Medya efektleri fill: 'forwards' kullanır; ortak Timing bunu taşımaz.
    animate: (el, frames, extra) =>
      allowed() && performance.now() >= motion.pausedUntil
        ? el.animate(frames, {
            duration: motion.config.duration,
            easing: curve(motion.config),
            ...extra,
          })
        : undefined,
    duration: () => motion.config.duration,
  });
  bindListMotion();
  bindReorder();
  installCalmScroll();
  const cover = document.createElement('div');
  cover.className = 'StudioCover';
  cover.textContent = 'SigNull';
  cover.setAttribute('role', 'status');
  const hint = document.createElement('small');
  hint.textContent = 'Vazgeçmek için tıkla veya Esc tuşuna bas';
  cover.append(hint);
  // 106: hedef hesap takılırsa kullanıcı geçişten vazgeçebilir.
  const cancelSwitch = () => {
    if (!cover.isConnected) return;
    cover.remove();
    sendMod('mods:profiles:cancel-switch');
  };
  cover.addEventListener('click', cancelSwitch);
  document.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape' && cover.isConnected) {
        event.stopPropagation();
        cancelSwitch();
      }
    },
    true
  );
  onMod('mods:studio:switch', busy => {
    if (busy === true) document.body.append(cover);
    else cover.remove();
  });
  setMediaPolicy(() =>
    batteryPolicy(
      getModSetting('studio.battery', 0),
      battery,
      getPowerState().onBattery
    )
  );
  if ('getBattery' in navigator && typeof navigator.getBattery === 'function') {
    void (async () => {
      try {
        const api = navigator as Navigator & {
          getBattery: () => Promise<{ level: number; charging: boolean }>;
        };
        battery = await api.getBattery();
      } catch {
        battery = undefined;
      }
    })();
  }
  document.addEventListener('visibilitychange', () =>
    root.toggleAttribute(
      'data-studio-asleep',
      document.hidden && getModSetting('studio.sleep', false)
    )
  );
  let sharing = false;
  function applyPresentation(): void {
    root.toggleAttribute(
      'data-studio-present',
      getModSetting<unknown>('studio.present', false) === true ||
        (sharing &&
          getModSetting<unknown>('studio.auto-present', false) === true)
    );
  }
  function bindCalls(): void {
    const store = window.reduxStore;
    if (!store) {
      setTimeout(bindCalls, 500);
      return;
    }
    const sync = () => {
      const call = store.getState().calling.activeCallState;
      const next = call?.state === 'Active' && call.presentingSource != null;
      if (next !== sharing) {
        sharing = next;
        applyPresentation();
      }
    };
    store.subscribe(sync);
    sync();
  }
  bindCalls();
  function refresh(): void {
    setHoldSend(getModSetting<unknown>('studio.hold', false) === true);
    root.toggleAttribute(
      'data-studio-asleep',
      document.hidden && getModSetting('studio.sleep', false)
    );
    motion.config = read(getModSetting(key, null));
    root.dataset.studio = motion.config.mode;
    setStudioCalm(motion.config.mode === 'Sade');
    root.toggleAttribute('data-studio-corners', motion.config.corners);
    applyPresentation();
    root.dataset.studioTheme = getModSetting('theme', 'none');
    for (const field of ['first', 'middle', 'last'] as const)
      root.style.setProperty('--studio-' + field, motion.config[field] + 'px');
    root.style.setProperty('--studio-speed', motion.config.duration + 'ms');
    root.style.setProperty('--studio-curve', curve(motion.config));
    if (!motion.config.parallax) root.style.removeProperty('--studio-y');
  }
  refresh();
  subscribeModSettings(refresh);
  subscribeModSettings(updateLight);
  const mark = document.createElement('span');
  mark.className = 'StudioTabMark';
  mark.setAttribute('aria-hidden', 'true');
  let last: DOMRect | undefined;
  const observer = new MutationObserver(() => {
    const tab = document.querySelector(
      '.NavTabs__Item[aria-selected=true] .NavTabs__ItemButton'
    );
    if (!tab) return;
    const box = tab.getBoundingClientRect();
    if (
      last &&
      motion.config.mode === 'Akıcı' &&
      performance.now() > motion.pausedUntil
    ) {
      const dx = last.left - box.left;
      const dy = last.top - box.top;
      if ((dx || dy) && allowed()) {
        const bar = tab.closest<HTMLElement>('.NavTabs');
        if (!bar) return;
        bar.append(mark);
        mark.style.left = box.left + 'px';
        mark.style.top = box.top + 'px';
        mark.style.width = box.width + 'px';
        mark.style.height = box.height + 'px';
        animate(
          mark,
          [
            {
              transform: 'translate(' + dx + 'px,' + dy + 'px)',
              opacity: 0.85,
            },
            { transform: 'none', opacity: 0 },
          ],
          motion.config
        );
      }
    }
    last = box;
  });
  function connect(): void {
    const tabs = document.querySelector('.NavTabs__TabList');
    if (!tabs) return;
    observer.observe(tabs, {
      attributes: true,
      attributeFilter: ['aria-selected'],
      subtree: true,
    });
    last = tabs
      .querySelector('[aria-selected=true] .NavTabs__ItemButton')
      ?.getBoundingClientRect();
  }
  const wait = setInterval(() => {
    if (document.querySelector('.NavTabs__TabList')) {
      clearInterval(wait);
      connect();
    }
  }, 1000);
  document.addEventListener(
    'click',
    event => {
      if (
        event.target instanceof Element &&
        event.target.closest('.ModsThemeCard')
      )
        origin = {
          x: event.clientX,
          y: event.clientY,
          time: performance.now(),
        };
    },
    true
  );
  let lastScroll = 0;
  let lastTime = 0;
  let settle: ReturnType<typeof setTimeout> | undefined;
  document.addEventListener(
    'scroll',
    event => {
      if (
        motion.config.parallax &&
        motion.config.mode === 'Akıcı' &&
        performance.now() >= motion.pausedUntil &&
        allowed() &&
        event.target instanceof HTMLElement &&
        event.target.matches('.ConversationView__timeline')
      ) {
        const now = performance.now();
        const top = event.target.scrollTop;
        const speed =
          now - lastTime < 160
            ? (top - lastScroll) / Math.max(8, now - lastTime)
            : 0;
        lastTime = now;
        lastScroll = top;
        root.style.setProperty(
          '--studio-y',
          Math.min(20, Math.max(-20, -speed * 4)) + 'px'
        );
        clearTimeout(settle);
        settle = setTimeout(() => root.style.removeProperty('--studio-y'), 130);
      }
    },
    { capture: true, passive: true }
  );
  if (
    PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')
  ) {
    let reset: ReturnType<typeof setTimeout> | undefined;
    new PerformanceObserver(records => {
      if (
        !motion.config.budget ||
        motion.config.mode !== 'Akıcı' ||
        !records.getEntries().some(e => e.duration > 85)
      )
        return;
      motion.pausedUntil = performance.now() + 3000;
      root.setAttribute('data-studio-rest', '');
      clearTimeout(reset);
      reset = setTimeout(() => root.removeAttribute('data-studio-rest'), 3000);
    }).observe({ type: 'long-animation-frame' });
  }
}
function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
function SunPicker(): JSX.Element {
  const [raw, save] = useModSetting<unknown>(SUN_KEY, null);
  const saved = readSunLocation(raw);
  const [lat, setLat] = useState(saved ? String(saved.lat) : '');
  const [lon, setLon] = useState(saved ? String(saved.lon) : '');
  const [note, setNote] = useState('');
  const [now] = useState(() => new Date());
  const city =
    SUN_CITIES.find(c => c.lat === saved?.lat && c.lon === saved?.lon)?.name ??
    (saved ? 'elle' : '');
  async function store(value: unknown, message: string): Promise<void> {
    try {
      await save(value);
      setNote(message);
    } catch {
      setNote('Kaydedilemedi');
    }
  }
  let summary = 'Konum yok: 16-19 arası ısınır, 05-07 arası soğur.';
  if (saved) {
    const sun = getSunTimes(now, saved);
    if (sun.kind === 'normal')
      summary =
        'Bugün gün doğumu ' +
        formatTime(sun.sunrise) +
        ', gün batımı ' +
        formatTime(sun.sunset) +
        ' (bu bilgisayarın saatiyle).';
    else
      summary =
        sun.kind === 'polar-day'
          ? 'Bugün güneş batmıyor.'
          : 'Bugün güneş doğmuyor.';
  }
  return (
    <section>
      <strong>Akşamüstü teması</strong>
      <label>
        Şehir
        <select
          value={city}
          onChange={e => {
            const next = SUN_CITIES.find(c => c.name === e.target.value);
            if (!e.target.value) {
              void store(null, 'Konum silindi');
            } else if (next) {
              setLat(String(next.lat));
              setLon(String(next.lon));
              void store({ lat: next.lat, lon: next.lon }, 'Kaydedildi');
            }
          }}
        >
          <option value="">Konum yok (saate göre)</option>
          {SUN_CITIES.map(c => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
          {city === 'elle' && <option value="elle">Elle girilen</option>}
        </select>
      </label>
      <label>
        Enlem
        <input
          inputMode="decimal"
          value={lat}
          onChange={e => setLat(e.currentTarget.value)}
        />
      </label>
      <label>
        Boylam
        <input
          inputMode="decimal"
          value={lon}
          onChange={e => setLon(e.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          const next = readSunLocation({
            lat: Number(lat.replace(',', '.')),
            lon: Number(lon.replace(',', '.')),
          });
          if (!lat.trim() || !lon.trim() || !next) {
            setNote('Enlem -90 ile 90, boylam -180 ile 180 arasında olmalı.');
            return;
          }
          void store(next, 'Kaydedildi');
        }}
      >
        Konumu kaydet
      </button>
      <p>
        {summary} Gün doğumu ve batımı bu cihazda hesaplanır; konum ağa veya
        işletim sistemine sorulmaz.
      </p>
      <span role="status">{note}</span>
    </section>
  );
}
function MemoryMeter(): JSX.Element {
  const [reading, setReading] = useState<MemoryReading>();
  useEffect(() => {
    let alive = true;
    async function poll(): Promise<void> {
      try {
        const next = await readMemory();
        if (alive) setReading(next);
      } catch {
        if (alive) setReading(undefined);
      }
    }
    void poll();
    const timer = setInterval(poll, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  if (!reading) return <p role="status">Bellek ölçülemiyor.</p>;
  return (
    <p role="status">
      Anlık bellek: pencere {formatMiB(reading.privateKiB * 1024)} · görsel
      önbellek {formatMiB(reading.imageBytes)} / bütçe{' '}
      {formatMiB(reading.budgetBytes)}
      {reading.trims > 0 &&
        reading.lastTrimAt != null &&
        ' · son temizlik ' + formatTime(reading.lastTrimAt)}
    </p>
  );
}
function Studio(): JSX.Element {
  const [raw, save] = useModSetting<unknown>(key, null);
  const [p, set] = useState(() => read(raw));
  const [recipient, setRecipient] = useModSetting('studio.recipient', false);
  const [identity, setIdentity] = useModSetting('studio.identity', false);
  const [level, setLevel] = useModSetting('studio.battery', 0);
  const [split, setSplit] = useModSetting('studio.split', false);
  const [hold, setHold] = useModSetting('studio.hold', false);
  const [cache, setCache] = useModSetting('studio.cache', false);
  const [sleep, setSleep] = useModSetting('studio.sleep', false);
  const [batch, setBatch] = useModSetting('studio.batch', false);
  const [links, setLinks] = useModSetting('studio.links', false);
  const [invites, setInvites] = useModSetting('studio.invites', false);
  const [autoPresent, setAutoPresent] = useModSetting(
    'studio.auto-present',
    false
  );
  const [present, show] = useModSetting('studio.present', false);
  const [hide, mask] = useModSetting('studio.hide-profiles', false);
  const [status, message] = useState('');
  const preview = useRef<HTMLSpanElement>(null);
  return (
    <div className="ModsSection LayoutEditor">
      <section>
        <strong>SigNull · Hareket stüdyosu</strong>
        <label>
          Hareket profili
          <select
            value={p.mode}
            onChange={e =>
              set({ ...p, mode: schema.shape.mode.parse(e.target.value) })
            }
          >
            {schema.shape.mode.removeDefault().options.map(v => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <div className="LayoutSample">
          <span ref={preview}>SigNull</span>
          <button
            type="button"
            onClick={() => {
              if (preview.current)
                animate(
                  preview.current,
                  [
                    { transform: 'translateY(36px) scale(.65)', opacity: 0.2 },
                    { transform: 'none', opacity: 1 },
                  ],
                  p
                );
            }}
          >
            Tekrar oynat
          </button>
        </div>
        {(
          [
            ['duration', 'Süre (ms)', 120, 650],
            ['tension', 'Yay sertliği', 1, 10],
            ['damping', 'Sönümleme', 1, 10],
            ['first', 'İlk balon', 0, 32],
            ['middle', 'Ara balon', 0, 32],
            ['last', 'Son balon', 0, 32],
          ] as const
        ).map(([id, label, min, max]) => (
          <label key={id}>
            {label} · {p[id]}
            <input
              type="range"
              min={min}
              max={max}
              value={p[id]}
              onChange={e => set({ ...p, [id]: e.target.valueAsNumber })}
            />
          </label>
        ))}
        {(
          [
            ['budget', 'Uzun karelerde efektlere ara ver'],
            ['parallax', 'Desenli arka planda paralaks'],
            ['corners', 'Balon geometrisini uygula'],
          ] as const
        ).map(([id, label]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={p[id]}
              onChange={() => set({ ...p, [id]: !p[id] })}
            />
            {label}
          </label>
        ))}
        <button
          type="button"
          onClick={async () => {
            try {
              await save(p);
              message('Kaydedildi');
            } catch {
              message('Kaydedilemedi');
            }
          }}
        >
          Uygula
        </button>
      </section>
      <SunPicker />
      <section>
        <strong>Kaynak kullanımı</strong>
        <label>
          Medya indirmeyi durdur
          <select
            value={level}
            onChange={e => setLevel(Number(e.target.value))}
          >
            <option value="0">Kapalı</option>
            <option value="20">Pil %20 ve altındayken</option>
            <option value="40">Pil %40 ve altındayken</option>
            <option value="100">Pilde çalışırken</option>
          </select>
        </label>
        <p>
          Pil yüzdesi alınamıyorsa pildeyken tüm otomatik indirmeler durur. Elle
          indirme kullanılabilir.
        </p>
        <label>
          <input
            type="checkbox"
            checked={sleep}
            onChange={() => setSleep(!sleep)}
          />
          Gizlenen profilin çizimini durdur
        </label>
        <label>
          <input
            type="checkbox"
            checked={cache}
            onChange={() => setCache(!cache)}
          />{' '}
          Görsel bellek bütçesini boş RAM’e uyarla
        </label>
        <p>
          Bütçe aşılırsa Chromium görsel önbelleği boşaltılır; pencere
          görünürken ayrıca ekrandan uzak mesaj görsellerinin çizimi atlanır.
          Görseller gerektiğinde yeniden yüklenir. Kesin bir üst sınır değildir.
        </p>
        <MemoryMeter />
        <label>
          <input
            type="checkbox"
            checked={hold}
            onChange={() => setHold(!hold)}
          />{' '}
          Normal mesajı göndermeden önce onay iste
        </label>
        <label>
          <input
            type="checkbox"
            checked={split}
            onChange={() => setSplit(!split)}
          />{' '}
          Geniş pencerede ikinci sohbet önizlemesi
        </label>
        <strong>Sunum ve hesaplar</strong>
        <label>
          <input
            type="checkbox"
            checked={recipient}
            onChange={() => setRecipient(!recipient)}
          />
          Benzer adlarda mesaj göndermeden önce alıcıyı doğrula
        </label>
        <label>
          <input
            type="checkbox"
            checked={identity}
            onChange={() => setIdentity(!identity)}
          />
          Mesaj kutusunda gönderen hesabı göster
        </label>
        <label>
          <input
            type="checkbox"
            checked={batch}
            onChange={() => setBatch(!batch)}
          />
          Mesaj bildirimlerini içeriksiz tek kartta topla
        </label>
        <label>
          <input
            type="checkbox"
            checked={links}
            onChange={() => setLinks(!links)}
          />
          Tarayıcıda açmadan önce alan adını göster
        </label>
        <label>
          <input
            type="checkbox"
            checked={invites}
            onChange={() => setInvites(!invites)}
          />
          Grup davetlerinde kaynak ve hesap seçimi
        </label>
        <label>
          <input
            type="checkbox"
            checked={present}
            onChange={() => show(!present)}
          />
          Sohbet listesini, başlığı, mesajları ve arama sonuçlarını maskele
        </label>
        <label>
          <input
            type="checkbox"
            checked={autoPresent}
            onChange={() => setAutoPresent(!autoPresent)}
          />
          SigNull aramasında ekran paylaşırken otomatik maskele
        </label>
        <p>
          Mesaj metni üstüne gelince veya tıklayınca geçici açılır. Gelen arama
          bildiriminde arayan gizlenir; görüşme ekranı görünür kalır. Ekran
          paylaşmadan önce kontrol et.
        </p>
        <label>
          <input type="checkbox" checked={hide} onChange={() => mask(!hide)} />
          Yan menüde diğer profilleri gizle
        </label>
        <button
          type="button"
          onClick={async () => {
            try {
              message(await invokeMod<string>('mods:studio:links'));
            } catch {
              message('Bağlantı durumu okunamadı.');
            }
          }}
        >
          Windows bağlantılarını kontrol et
        </button>
        <span role="status">{status}</span>
      </section>
    </div>
  );
}
registerModSection({
  id: 'studio',
  title: 'SigNull stüdyosu',
  icon: 'appearance',
  order: 107,
  render: () => <Studio />,
});
