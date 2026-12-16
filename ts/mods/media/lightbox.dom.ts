// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Signal'in Lightbox'ına (ts/components/Lightbox.dom.tsx) Signal dosyasına
// dokunmadan eklenenler. Signal'de: tıkla-2x yakınlaştır + fareyle kaydır,
// ok tuşlarıyla gezinme, videoda yerleşik kontroller.
// 126: tekerlekle imlece doğru zoom, sürükleyerek kaydırma, çift tık sığdır/%100
//      (açıkken Signal'in tıkla-yakınlaştır davranışı devre dışı kalır).
// 127: slayt gösterisi (Signal'in "sonraki" düğmesine basar).
// 128: duraklatılmış videoda , ve . ile kare kare.
// 129: video oynatma hızı 0.5x-2x.
import type { Mod } from '../runner.std.ts';
import {
  getModSetting,
  setModSetting,
  subscribeModSettings,
} from '../settings.sandbox.ts';
import {
  FRAME_STEP_SECONDS,
  SETTINGS,
  SLIDESHOW_INTERVALS,
  VIDEO_RATES,
  ZOOM_IDENTITY,
  formatPlaybackRate,
  parseSlideshowInterval,
  parseVideoRate,
  zoomAt,
} from './media.std.ts';
import type { ZoomState } from './media.std.ts';

const IMAGE_SELECTOR = '#lightbox img.Lightbox__object';
const ZOOM_BUTTON_SELECTOR = '#lightbox .Lightbox__zoom-button';

const on = (key: string): boolean => getModSetting(key, false);

// --- 126: yakınlaştırma ---

const zoomStates = new WeakMap<
  HTMLImageElement,
  { src: string; state: ZoomState }
>();

function getZoom(img: HTMLImageElement): ZoomState {
  const entry = zoomStates.get(img);
  return entry && entry.src === img.src ? entry.state : ZOOM_IDENTITY;
}

function setZoom(img: HTMLImageElement, state: ZoomState): void {
  zoomStates.set(img, { src: img.src, state });
  if (state.scale === 1) {
    img.style.removeProperty('transform');
    img.style.removeProperty('transform-origin');
    img.classList.remove('ModsLightbox--zoomed');
    return;
  }
  img.style.setProperty('transform-origin', '0 0');
  img.style.setProperty(
    'transform',
    `translate(${state.x}px, ${state.y}px) scale(${state.scale})`
  );
  img.classList.add('ModsLightbox--zoomed');
}

/** İmlecin, görselin dönüşümsüz sol üst köşesine göre konumu. */
function localPoint(
  img: HTMLImageElement,
  state: ZoomState,
  event: MouseEvent
): [number, number] {
  // transform-origin 0 0 ve ölçek > 0 iken rect.left = layoutLeft + x
  const rect = img.getBoundingClientRect();
  return [
    event.clientX - (rect.left - state.x),
    event.clientY - (rect.top - state.y),
  ];
}

function zoomImage(event: Event): HTMLImageElement | undefined {
  if (!on(SETTINGS.lightboxZoom)) {
    return undefined;
  }
  const { target } = event;
  return target instanceof HTMLImageElement && target.matches(IMAGE_SELECTOR)
    ? target
    : undefined;
}

function onWheel(event: WheelEvent): void {
  const img = zoomImage(event);
  if (!img) {
    return;
  }
  event.preventDefault();
  const state = getZoom(img);
  const [cx, cy] = localPoint(img, state, event);
  setZoom(img, zoomAt(state, Math.exp(-event.deltaY * 0.002), cx, cy));
}

function onDoubleClick(event: MouseEvent): void {
  const img = zoomImage(event);
  if (!img) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const state = getZoom(img);
  if (state.scale !== 1) {
    setZoom(img, ZOOM_IDENTITY);
    return;
  }
  // %100: görselin gerçek pikseli. Zaten tam boyutsa 2x.
  const natural = img.naturalWidth / img.offsetWidth;
  const [cx, cy] = localPoint(img, state, event);
  setZoom(img, zoomAt(state, natural > 1.01 ? natural : 2, cx, cy));
}

function onPointerDown(event: PointerEvent): void {
  const img = zoomImage(event);
  if (!img || event.button !== 0 || getZoom(img).scale === 1) {
    return;
  }
  event.preventDefault();
  const start = getZoom(img);
  const { clientX, clientY, pointerId } = event;
  img.setPointerCapture(pointerId);
  const move = (e: PointerEvent) => {
    setZoom(img, {
      scale: start.scale,
      x: start.x + e.clientX - clientX,
      y: start.y + e.clientY - clientY,
    });
  };
  const end = () => {
    img.removeEventListener('pointermove', move);
    img.removeEventListener('pointerup', end);
    img.removeEventListener('pointercancel', end);
  };
  img.addEventListener('pointermove', move);
  img.addEventListener('pointerup', end);
  img.addEventListener('pointercancel', end);
}

function blockSignalZoom(event: Event): void {
  if (!on(SETTINGS.lightboxZoom)) {
    return;
  }
  const { target } = event;
  if (target instanceof Element && target.closest(ZOOM_BUTTON_SELECTOR)) {
    // Signal'in tıkla-2x yakınlaştırması ve arka plana tıklayınca kapanma
    // React'e ulaşmadan durdurulur.
    event.stopPropagation();
    event.preventDefault();
  }
}

// --- 127 + 129: araç çubuğu ---

let toolbar: HTMLElement | undefined;
let slideTimer: ReturnType<typeof setInterval> | undefined;
let playButton: HTMLButtonElement | undefined;
let slidesGroup: HTMLElement | undefined;
let rateGroup: HTMLElement | undefined;
let rateSelect: HTMLSelectElement | undefined;
const ratedVideos = new WeakSet<HTMLVideoElement>();

function stopSlideshow(): void {
  if (slideTimer !== undefined) {
    clearInterval(slideTimer);
    slideTimer = undefined;
  }
  if (playButton) {
    playButton.textContent = 'Oynat';
    playButton.setAttribute('aria-label', 'Slayt gösterisini başlat');
    playButton.setAttribute('aria-pressed', 'false');
  }
}

function startSlideshow(
  seconds = parseSlideshowInterval(
    getModSetting(SETTINGS.slideshowInterval, undefined)
  )
): void {
  stopSlideshow();
  slideTimer = setInterval(() => {
    const next = document.querySelector<HTMLButtonElement>(
      '#lightbox .Lightbox__button--next'
    );
    if (next) {
      next.click();
    } else {
      stopSlideshow();
    }
  }, seconds * 1000);
  if (playButton) {
    playButton.textContent = 'Durdur';
    playButton.setAttribute('aria-label', 'Slayt gösterisini durdur');
    playButton.setAttribute('aria-pressed', 'true');
  }
}

function select(
  label: string,
  values: ReadonlyArray<number>,
  format: (value: number) => string,
  current: number,
  onChange: (value: number) => void
): HTMLLabelElement {
  const wrapper = document.createElement('label');
  wrapper.className = 'ModsLightbox__Field';
  wrapper.append(label);
  const input = document.createElement('select');
  for (const value of values) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = format(value);
    input.append(option);
  }
  input.value = String(current);
  input.addEventListener('change', () => onChange(Number(input.value)));
  wrapper.append(input);
  return wrapper;
}

function applyRate(video: HTMLVideoElement, rate: number): void {
  // defaultPlaybackRate: yeni kaynak yüklenince hız buna döner.
  Object.assign(video, { defaultPlaybackRate: rate, playbackRate: rate });
}

function createToolbar(): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'ModsLightbox__Toolbar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Galeri araçları');
  // Lightbox arka planına tıklama sayılmasın
  bar.addEventListener('click', e => e.stopPropagation());

  slidesGroup = document.createElement('div');
  slidesGroup.className = 'ModsLightbox__Group';
  playButton = document.createElement('button');
  playButton.type = 'button';
  playButton.className = 'ModsLightbox__Button';
  playButton.addEventListener('click', () => {
    if (slideTimer === undefined) {
      startSlideshow();
    } else {
      stopSlideshow();
    }
  });
  slidesGroup.append(
    playButton,
    select(
      'Aralık',
      SLIDESHOW_INTERVALS,
      s => `${s} sn`,
      parseSlideshowInterval(
        getModSetting(SETTINGS.slideshowInterval, undefined)
      ),
      value => {
        void setModSetting(SETTINGS.slideshowInterval, value);
        if (slideTimer !== undefined) {
          startSlideshow(value);
        }
      }
    )
  );

  rateGroup = document.createElement('div');
  rateGroup.className = 'ModsLightbox__Group';
  const rateField = select(
    'Hız',
    VIDEO_RATES,
    formatPlaybackRate,
    parseVideoRate(getModSetting(SETTINGS.videoRateValue, 1)),
    value => {
      void setModSetting(SETTINGS.videoRateValue, value);
      const video = document.querySelector<HTMLVideoElement>('#lightbox video');
      if (video) {
        applyRate(video, value);
      }
    }
  );
  rateSelect = rateField.querySelector('select') ?? undefined;
  rateGroup.append(rateField);

  bar.append(slidesGroup, rateGroup);
  stopSlideshow();
  return bar;
}

function removeToolbar(): void {
  stopSlideshow();
  toolbar?.remove();
  toolbar = undefined;
  playButton = undefined;
  slidesGroup = undefined;
  rateGroup = undefined;
  rateSelect = undefined;
}

function sync(): void {
  const lightbox = document.getElementById('lightbox');
  const video = lightbox?.querySelector('video') ?? null;
  const showSlides = lightbox != null && on(SETTINGS.slideshow);
  const showRate = video != null && on(SETTINGS.videoRate);
  if (!showSlides && !showRate) {
    removeToolbar();
    return;
  }
  if (!toolbar) {
    toolbar = createToolbar();
    document.body.append(toolbar);
  }
  if (slidesGroup && rateGroup) {
    slidesGroup.hidden = !showSlides;
    rateGroup.hidden = !showRate;
  }
  if (!showSlides) {
    stopSlideshow();
  }
  if (video && showRate && !ratedVideos.has(video)) {
    ratedVideos.add(video);
    const rate = parseVideoRate(getModSetting(SETTINGS.videoRateValue, 1));
    if (rateSelect) {
      rateSelect.value = String(rate);
    }
    applyRate(video, rate);
  }
}

// --- 128: kare kare ---

function onKeyDown(event: KeyboardEvent): void {
  if (
    (event.key !== ',' && event.key !== '.') ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !on(SETTINGS.frameStep)
  ) {
    return;
  }
  const video = document.querySelector<HTMLVideoElement>('#lightbox video');
  if (!video || !video.paused) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const step = event.key === '.' ? FRAME_STEP_SECONDS : -FRAME_STEP_SECONDS;
  const end = Number.isFinite(video.duration) ? video.duration : Infinity;
  video.currentTime = Math.min(Math.max(video.currentTime + step, 0), end);
}

// --- başlatma ---

let observer: MutationObserver | undefined;
let scheduled = false;

function schedule(): void {
  if (scheduled) {
    return;
  }
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    sync();
  });
}

/** DOM'u sadece bir araç çubuğu özelliği açıkken izle. */
function updateObserver(): void {
  const needed = on(SETTINGS.slideshow) || on(SETTINGS.videoRate);
  if (needed && !observer) {
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
  } else if (!needed && observer) {
    observer.disconnect();
    observer = undefined;
  }
  schedule();
}

export const lightboxMod: Mod = {
  id: 'media.lightbox',
  start() {
    window.addEventListener('wheel', onWheel, {
      capture: true,
      passive: false,
    });
    window.addEventListener('dblclick', onDoubleClick, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('click', blockSignalZoom, true);
    window.addEventListener('keydown', onKeyDown, true);
    // Signal <img>'i sonraki görsel için yeniden kullanır: yeni görselde sıfırla.
    document.addEventListener(
      'load',
      e => {
        if (e.target instanceof HTMLImageElement && zoomImage(e)) {
          setZoom(e.target, ZOOM_IDENTITY);
        }
      },
      true
    );
    document.addEventListener(
      'dragstart',
      e => {
        if (zoomImage(e)) {
          e.preventDefault();
        }
      },
      true
    );
    subscribeModSettings(updateObserver);
    updateObserver();
  },
};
