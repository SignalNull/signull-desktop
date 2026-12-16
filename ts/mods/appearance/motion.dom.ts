// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod

// Hareket stüdyosu: kayıt kilidi (88), fotoğraf açılışı (89), spoiler
// çözülmesi (94), paylaşılan avatar (102), yüzen oynatıcı (114). Profil,
// bütçe ve azaltılmış hareket kararları studio.dom.tsx'ten gelir.
import { useEffect, useSyncExternalStore } from 'react';
import { _getAxoSymbolIcon } from '../../axo/_internal/AxoSymbolDefs.generated.std.ts';
import type { ActiveAudioPlayerStateType } from '../../state/ducks/audioPlayer.preload.ts';
import { RecordingState } from '../../types/AudioRecorder.std.ts';
import {
  cropFlight,
  farthestCorner,
  MIC_CANCEL,
  MIC_LOCK,
  micStep,
  playerShown,
} from './motion.std.ts';
import type { Box } from './motion.std.ts';

export type MotionContext = {
  /** Profil açık (Akıcı veya Sade): davranışlar. */
  active(): boolean;
  /** Akıcı, azaltılmış hareket yok, bütçe molası yok: efektler. */
  fluent(): boolean;
  animate(
    el: Element,
    frames: Array<Keyframe>,
    extra?: KeyframeAnimationOptions
  ): Animation | undefined;
  duration(): number;
};

let ctx: MotionContext | undefined;
let bound = false;

export function bindMotion(next: MotionContext): void {
  ctx = next;
  if (bound) return;
  bound = true;
  bindMic();
  bindSpoilers();
  bindFlights();
}

function fluent(): boolean {
  return ctx?.fluent() === true;
}

/** Yeni DOM düğümünü bekler; süre dolarsa undefined. */
function waitFor<T>(
  find: () => T | undefined,
  ms: number
): Promise<T | undefined> {
  return new Promise(resolve => {
    const first = find();
    if (first !== undefined) {
      resolve(first);
      return;
    }
    const observer = new MutationObserver(() => {
      const found = find();
      if (found === undefined) return;
      done(found);
    });
    const timer = setTimeout(() => done(undefined), ms);
    function done(value: T | undefined): void {
      observer.disconnect();
      clearTimeout(timer);
      resolve(value);
    }
    observer.observe(document.body, { subtree: true, childList: true });
  });
}

// --- 88. Kayıt kilidi -------------------------------------------------------
// Basılı tut: kayıt başlar. Yukarı çek: kilitlenir, bırakınca sürer. Sola çek:
// iptal. Kısa dokunuş Signal'in eller serbest kaydı olarak kalır.

const HOLD_MS = 220;

function recordingState(): RecordingState | undefined {
  return window.reduxStore?.getState().audioRecorder.recordingState;
}

/** Kayıt çubuğu belirince düğmesine basar; kayıt hiç başlamazsa vazgeçer. */
function whenRecording(action: 'send' | 'cancel'): void {
  const start = performance.now();
  const tick = () => {
    const buttons = document.querySelectorAll<HTMLButtonElement>(
      '.RecordingComposer > button'
    );
    if (buttons.length === 2) {
      buttons[action === 'send' ? 1 : 0]?.click();
      return;
    }
    if (
      recordingState() !== RecordingState.Idle &&
      performance.now() - start < 5000
    )
      requestAnimationFrame(tick);
  };
  tick();
}

function micBadge(mic: DOMRect): HTMLElement {
  const badge = document.createElement('div');
  badge.className = 'StudioMicLock';
  badge.setAttribute('role', 'status');
  badge.style.left = mic.left + mic.width / 2 + 'px';
  badge.style.top = mic.top + 'px';
  const lock = document.createElement('span');
  lock.className = 'StudioMicLock__lock';
  const glyph = document.createElement('span');
  glyph.className = 'axo-symbol-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.dataset.axoSymbolGlyph = _getAxoSymbolIcon('lock', 'ltr');
  lock.append(glyph);
  const hint = document.createElement('span');
  hint.className = 'StudioMicLock__hint';
  hint.textContent = 'Kilitlemek için yukarı, iptal için sola kaydır';
  badge.append(lock, hint);
  return badge;
}

function bindMic(): void {
  let gesture:
    | {
        id: number;
        x: number;
        y: number;
        phase: 'press' | 'hold' | 'lock' | 'done';
        timer: ReturnType<typeof setTimeout>;
        badge?: HTMLElement;
      }
    | undefined;
  let suppressClick = false;
  const root = document.documentElement;

  function dropBadge(fade: boolean): void {
    const badge = gesture?.badge;
    if (!gesture || !badge) return;
    gesture.badge = undefined;
    const out = fade
      ? ctx?.animate(badge, [{ opacity: 1 }, { opacity: 0 }], {
          fill: 'forwards',
        })
      : undefined;
    if (out) out.onfinish = () => badge.remove();
    else badge.remove();
  }

  function finish(): void {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    dropBadge(gesture.phase === 'lock');
    const { phase } = gesture;
    gesture = undefined;
    root.removeAttribute('data-studio-mic');
    // Bırakmanın ürettiği tıklama Signal'e ulaşmasın.
    suppressClick = phase !== 'press';
    setTimeout(() => {
      suppressClick = false;
    }, 0);
  }

  document.addEventListener(
    'pointerdown',
    e => {
      if (
        gesture ||
        !ctx?.active() ||
        e.button !== 0 ||
        !e.isPrimary ||
        !(e.target instanceof Element)
      )
        return;
      const button = e.target.closest<HTMLButtonElement>(
        '.AudioCapture button'
      );
      if (!button || button.disabled) return;
      const id = e.pointerId;
      const timer = setTimeout(() => {
        if (gesture?.id !== id || gesture.phase !== 'press') return;
        if (recordingState() !== RecordingState.Idle) return;
        gesture.phase = 'hold';
        // Signal'in kendi tıklaması: ek varsa uyarı, yoksa kayıt başlar.
        button.click();
        try {
          root.setPointerCapture(id);
        } catch {
          // İşaretçi bırakılmışsa yakalama yok; pointerup zaten gelir.
        }
        root.setAttribute('data-studio-mic', '');
        if (recordingState() === RecordingState.Idle) {
          // Kayıt başlamadı (ör. ek var); bırakılana kadar jest sessiz kalır.
          gesture.phase = 'done';
          return;
        }
        const badge = micBadge(button.getBoundingClientRect());
        gesture.badge = badge;
        document.body.append(badge);
      }, HOLD_MS);
      gesture = { id, x: e.clientX, y: e.clientY, phase: 'press', timer };
    },
    true
  );

  document.addEventListener(
    'pointermove',
    e => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const dx = gesture.x - e.clientX;
      const dy = gesture.y - e.clientY;
      if (gesture.phase === 'press') {
        // Basılıyken kaydırma (ör. metin seçimi) jest değildir.
        if (Math.hypot(dx, dy) > 12) {
          clearTimeout(gesture.timer);
          gesture = undefined;
        }
        return;
      }
      if (gesture.phase !== 'hold') return;
      const { badge } = gesture;
      badge?.style.setProperty(
        '--studio-lock',
        String(Math.min(1, Math.max(0, dy / MIC_LOCK)))
      );
      badge?.style.setProperty(
        '--studio-cancel',
        String(Math.min(1, Math.max(0, dx / MIC_CANCEL)))
      );
      const step = micStep(dx, dy);
      if (step === 'lock') {
        gesture.phase = 'lock';
        badge?.classList.add('StudioMicLock--locked');
        const hint = badge?.querySelector('.StudioMicLock__hint');
        if (hint) hint.textContent = 'Kayıt kilitlendi';
      } else if (step === 'cancel') {
        gesture.phase = 'done';
        whenRecording('cancel');
        dropBadge(false);
      }
    },
    true
  );

  function release(e: PointerEvent): void {
    if (!gesture || gesture.id !== e.pointerId) return;
    if (gesture.phase === 'hold') {
      // pointercancel (sistem kesti) kaydı silmez: eller serbest sürer.
      if (e.type === 'pointerup') whenRecording('send');
      else gesture.phase = 'lock';
    }
    finish();
  }
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  document.addEventListener(
    'click',
    e => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
}

// --- 94. Spoiler: dokunulan noktadan açılır --------------------------------

function revealFrom(spoiler: Element, x: number, y: number): void {
  if (!fluent()) return;
  const text =
    spoiler.closest('.module-message__text') ?? spoiler.parentElement;
  if (!text) return;
  const all = Array.from(text.querySelectorAll('[data-spoiler]'));
  // Aynı spoiler biçim değişiminde birkaç parçaya bölünür; hepsi açılır.
  const hidden = all.flatMap((el, i) =>
    el.getAttribute('aria-expanded') === 'false' ? [i] : []
  );
  requestAnimationFrame(() => {
    if (!text.isConnected) return;
    const now = text.querySelectorAll('[data-spoiler]');
    for (const index of hidden) {
      const el = now[index];
      if (!el || el.hasAttribute('aria-expanded')) continue;
      // Satır kıran satır içi öğede kırpma kutusu tüm satırları kapsar
      // (getBoundingClientRect ile aynı); merkez ona göre hesaplanır.
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const at = ` at ${x - box.left}px ${y - box.top}px)`;
      ctx?.animate(el, [
        { clipPath: 'circle(0px' + at },
        { clipPath: `circle(${farthestCorner(x, y, box) + 2}px` + at },
      ]);
    }
  });
}

function bindSpoilers(): void {
  document.addEventListener(
    'click',
    e => {
      if (!fluent() || !(e.target instanceof Element)) return;
      const spoiler = e.target.closest('[data-spoiler][aria-expanded=false]');
      if (spoiler) revealFrom(spoiler, e.clientX, e.clientY);
    },
    true
  );
  document.addEventListener(
    'keydown',
    e => {
      if (
        (e.key !== 'Enter' && e.key !== ' ') ||
        !fluent() ||
        !(e.target instanceof Element) ||
        !e.target.matches('[data-spoiler][aria-expanded=false]')
      )
        return;
      const box = e.target.getBoundingClientRect();
      revealFrom(e.target, box.left + box.width / 2, box.top + box.height / 2);
    },
    true
  );
}

// --- 89. Fotoğraf açılışı ve 102. paylaşılan avatar -------------------------

function toBox(rect: DOMRect): Box {
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

/** Görsel veya video boyutu belli olana kadar bekler (en fazla 800 ms). */
function whenSized(el: Element): Promise<void> {
  const media = el as HTMLImageElement | HTMLVideoElement;
  let ready = true;
  if (el instanceof HTMLImageElement)
    ready = el.complete && el.naturalWidth > 0;
  else if (el instanceof HTMLVideoElement) ready = el.readyState >= 1;
  if (ready) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      media.removeEventListener('load', done);
      media.removeEventListener('loadedmetadata', done);
      media.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, 800);
    media.addEventListener('load', done);
    media.addEventListener('loadedmetadata', done);
    media.addEventListener('error', done);
  });
}

async function openPhoto(tile: Element): Promise<void> {
  const source = toBox(tile.getBoundingClientRect());
  const radius = parseFloat(getComputedStyle(tile).borderTopLeftRadius) || 0;
  const target = await waitFor(
    () =>
      document.querySelector(
        '.Lightbox__object:is(img, video):not(.Lightbox__unsupported)'
      ) ?? undefined,
    1500
  );
  if (!target) return;
  await whenSized(target);
  if (!target.isConnected || !fluent()) return;
  const first = cropFlight(
    source,
    toBox(target.getBoundingClientRect()),
    radius
  );
  if (!first) return;
  ctx?.animate(target, [
    first,
    { transform: 'none', clipPath: 'inset(0px 0px round 0px)' },
  ]);
}

const DESTINATIONS = '.ConversationPanel, [role=dialog], .StoryViewer';
const AVATAR_TARGET = '.ConversationDetailsHeader .module-Avatar';

/** Panel kayarken hedefin varacağı yer (Signal paneli left: 100% → 0 kaydırır). */
function finalBox(target: Element): DOMRect {
  const box = target.getBoundingClientRect();
  const panel = target.closest<HTMLElement>('.ConversationPanel');
  const holder = panel?.offsetParent;
  if (!panel || !holder) return box;
  const now = panel.getBoundingClientRect();
  const area = holder.getBoundingClientRect();
  const left =
    getComputedStyle(panel).direction === 'rtl'
      ? area.right - now.width
      : area.left;
  return new DOMRect(
    box.left - now.left + left,
    box.top,
    box.width,
    box.height
  );
}

async function flyAvatar(source: Element): Promise<void> {
  const from = source.getBoundingClientRect();
  const before = new Set(document.querySelectorAll(DESTINATIONS));
  const fresh = () =>
    Array.from(document.querySelectorAll(DESTINATIONS)).find(
      el => !before.has(el)
    );
  const opened = await waitFor(() => fresh(), 1200);
  if (!opened || !fluent()) return;
  // Panel içeriği aynı karede gelmeyebilir: iki kare bekle.
  await new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
  const target = opened.querySelector<HTMLElement>(AVATAR_TARGET);
  if (!target || !from.width) {
    // Eşleşen hedef yok (hikâye, iletişim kutusu): sade solma.
    ctx?.animate(opened, [{ opacity: 0 }, { opacity: 1 }]);
    return;
  }
  const to = finalBox(target);
  if (!to.width) return;
  const ghost = target.cloneNode(true) as HTMLElement;
  ghost.classList.add('StudioAvatarGhost');
  ghost.setAttribute('aria-hidden', 'true');
  const place = (box: DOMRect) =>
    Object.assign(ghost.style, {
      left: box.left + 'px',
      top: box.top + 'px',
      width: box.width + 'px',
      height: box.height + 'px',
    });
  place(to);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const flight = ctx?.animate(
    ghost,
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})`,
      },
      { transform: 'none' },
    ],
    { fill: 'forwards' }
  );
  if (!flight) return;
  document.body.append(ghost);
  target.style.visibility = 'hidden';
  const panel = target.closest('.ConversationPanel');
  let landed = false;
  const land = () => {
    landed = true;
    target.style.visibility = '';
    ghost.remove();
  };
  // Panel içeriği uçuş sırasında değişebilir (ör. ortak gruplar yüklenip
  // kaydırma çubuğu çıkar): varış noktası her karede yeniden ölçülür.
  const follow = () => {
    if (landed || !target.isConnected) return;
    place(finalBox(target));
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  const guard = setTimeout(land, 2000);
  try {
    await flight.finished;
    // Panel hâlâ kayıyorsa hedef yerine oturunca değiştir.
    await Promise.all(
      (panel?.getAnimations() ?? []).map(a => a.finished.catch(() => undefined))
    );
  } catch {
    // İptal edilen uçuş: hedefi hemen göster.
  } finally {
    clearTimeout(guard);
    land();
  }
}

function bindFlights(): void {
  document.addEventListener(
    'click',
    e => {
      if (!fluent() || !(e.target instanceof Element)) return;
      const header = e.target.closest('.module-ConversationHeader__header');
      if (header) {
        const avatar = header.querySelector(
          '.module-ConversationHeader__header__avatar .module-Avatar'
        );
        if (avatar) void flyAvatar(avatar);
        return;
      }
      // Tıklama görselin üstündeki kaplama düğmesine düşer, görsele değil.
      const tile = e.target.closest('.module-image');
      if (
        tile &&
        !e.target.closest(
          '.module-image__close-button, .module-image__overlay-circle--undownloadable'
        )
      )
        void openPhoto(tile);
    },
    true
  );
}

// --- 114. Yüzen oynatıcı ----------------------------------------------------
// Oynatılan sesli mesaj görünürken başlıktaki mini oynatıcı gizlenir.

let shown = true;
let leaving: Animation | undefined;
const listeners = new Set<() => void>();

function commit(next: boolean): void {
  if (next === shown) return;
  shown = next;
  listeners.forEach(fn => fn());
}

function setShown(next: boolean): void {
  if (next) {
    leaving?.cancel();
    leaving = undefined;
    commit(true);
    return;
  }
  if (!shown || leaving) return;
  const player = document.querySelector('.MiniPlayer--flow');
  const out =
    player && fluent()
      ? ctx?.animate(
          player,
          [
            { opacity: 1, translate: '0 0' },
            { opacity: 0, translate: '0 -100%' },
          ],
          { fill: 'forwards' }
        )
      : undefined;
  if (!out) {
    commit(false);
    return;
  }
  leaving = out;
  out.onfinish = () => {
    if (leaving !== out) return;
    leaving = undefined;
    commit(false);
  };
}

function watchMessage(id: string): () => void {
  let io: IntersectionObserver | undefined;
  let target: Element | null = null;
  const attach = () => {
    const el = document.querySelector(`[data-message-id="${CSS.escape(id)}"]`);
    if (el === target) return;
    io?.disconnect();
    io = undefined;
    target = el;
    if (!el) {
      setShown(true);
      return;
    }
    io = new IntersectionObserver(
      entries => {
        const entry = entries.at(-1);
        setShown(
          playerShown(
            shown,
            entry?.isIntersecting ? entry.intersectionRatio : 0
          )
        );
      },
      { threshold: [0, 0.5, 1] }
    );
    io.observe(el);
  };
  // Mesaj sonradan yüklenebilir veya zaman çizelgesi yeniden kurulabilir.
  const mutations = new MutationObserver(() => {
    if (!target?.isConnected) attach();
  });
  mutations.observe(document.body, { subtree: true, childList: true });
  attach();
  return () => {
    mutations.disconnect();
    io?.disconnect();
    setShown(true);
  };
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Signal'in shouldShowMiniPlayer değeri; profil kapalıysa Signal davranışı. */
export function useStudioMiniPlayer(
  player: ActiveAudioPlayerStateType | undefined
): boolean {
  const content = player?.content;
  const id =
    content && 'current' in content && ctx?.active()
      ? content.current.id
      : undefined;
  const visible = useSyncExternalStore(subscribe, () => shown);
  useEffect(() => (id ? watchMessage(id) : undefined), [id]);
  return player != null && (id === undefined || visible);
}
