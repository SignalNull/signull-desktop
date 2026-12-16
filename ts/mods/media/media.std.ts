// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'media' grubunun saf mantığı (DOM/Electron yok); testler:
// ts/test-node/mods/media/media_test.std.ts
import type { AttachmentType } from '../../types/Attachment.std.ts';
import {
  isGif as isGifMime,
  isHeic,
  stringToMIMEType,
} from '../../types/MIME.std.ts';
import { isImageTypeSupported } from '../../util/GoogleChrome.std.ts';
import { isFileDangerous } from '../../util/isFileDangerous.std.ts';

export const SETTINGS = {
  playbackRates: 'media.playback-rates',
  noise: 'media.noise',
  imageTargetKb: 'media.image-target-kb',
  bulkSave: 'media.bulk-save',
  screenshot: 'media.screenshot',
  gifLibrary: 'media.gif-library',
  tts: 'media.tts',
  lightboxZoom: 'media.lightbox-zoom',
  slideshow: 'media.slideshow',
  slideshowInterval: 'media.slideshow-interval',
  frameStep: 'media.frame-step',
  videoRate: 'media.video-rate',
  videoRateValue: 'media.video-rate-value',
  exifInfo: 'media.exif-info',
} as const;

// --- 63: oynatma hızı ---

export const EXTENDED_PLAYBACK_RATES: ReadonlyArray<number> = [
  1, 1.25, 1.5, 1.75, 2, 2.5, 3, 0.5, 0.75,
];

export function nextPlaybackRate(
  rates: ReadonlyArray<number>,
  current: number
): number {
  const next = rates[(rates.indexOf(current) + 1) % rates.length];
  if (next == null) {
    throw new Error('nextPlaybackRate: boş hız listesi');
  }
  return next;
}

export function formatPlaybackRate(rate: number): string {
  return `${rate}×`;
}

// --- 62: gürültü azaltma ---

export type NoiseMode = 'default' | 'on' | 'off';
export const NOISE_MODES: ReadonlyArray<NoiseMode> = ['default', 'on', 'off'];

/** 'default' Signal/Chromium davranışını değiştirmez. */
export function recordingConstraints(mode: unknown): MediaTrackConstraints {
  if (mode !== 'on' && mode !== 'off') {
    return {};
  }
  const enabled = mode === 'on';
  return {
    noiseSuppression: enabled,
    echoCancellation: enabled,
    autoGainControl: enabled,
  };
}

// --- 66: görsel sıkıştırma hedefi ---

export const IMAGE_TARGET_KB_MIN = 50;
export const IMAGE_TARGET_KB_MAX = 5000;

export function parseImageTargetKb(value: unknown): number | undefined {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < IMAGE_TARGET_KB_MIN ||
    value > IMAGE_TARGET_KB_MAX
  ) {
    return undefined;
  }
  return value;
}

/** Signal'in kalite seviyesini, hedef daha küçükse hedefe indirir. */
export function applyImageTarget<
  T extends Readonly<{ size: number; thresholdSize: number }>,
>(level: T, targetKb: unknown): T {
  const kb = parseImageTargetKb(targetKb);
  if (kb == null) {
    return level;
  }
  const target = kb * 1024;
  return {
    ...level,
    size: Math.min(level.size, target),
    thresholdSize: Math.min(level.thresholdSize, target),
  };
}

// --- 58: toplu indirme, dosya adı ---

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const MAX_FILE_NAME = 180;

/**
 * Diskte güvenli dosya adı: yol ayırıcı, sürücü/ADS ":" ve kontrol
 * karakterleri atılır. Boş kalırsa undefined (Signal kendi adını üretir).
 */
export function sanitizeFileName(name: unknown): string | undefined {
  if (typeof name !== 'string') {
    return undefined;
  }
  let clean = name
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*‪-‮⁦-⁩]/g, '_')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  if (WINDOWS_RESERVED.test(clean)) {
    clean = `_${clean}`;
  }
  if (clean.length > MAX_FILE_NAME) {
    const dot = clean.lastIndexOf('.');
    const ext = dot > 0 && clean.length - dot <= 16 ? clean.slice(dot) : '';
    clean = clean.slice(0, MAX_FILE_NAME - ext.length) + ext;
  }
  return clean.replace(/^_+$/, '') === '' ? undefined : clean;
}

export type BulkSavePlan = Readonly<{
  attachments: ReadonlyArray<AttachmentType>;
  notDownloaded: number;
  dangerous: number;
}>;

export function planBulkSave(
  items: ReadonlyArray<Readonly<{ attachment: AttachmentType }>>
): BulkSavePlan {
  const attachments: Array<AttachmentType> = [];
  let notDownloaded = 0;
  let dangerous = 0;
  for (const { attachment } of items) {
    if (!attachment.path || !attachment.localKey) {
      notDownloaded += 1;
      continue;
    }
    const fileName = sanitizeFileName(attachment.fileName);
    if (fileName && isFileDangerous(fileName)) {
      dangerous += 1;
      continue;
    }
    attachments.push({ ...attachment, fileName });
  }
  return { attachments, notDownloaded, dangerous };
}

// --- 61: GIF kitaplığı ---

export const GIF_MAX_BYTES = 8 * 1024 * 1024;
export const GIF_MAX_COUNT = 60;
export const GIF_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.gif$/;

export function isGif(bytes: Uint8Array<ArrayBuffer>): boolean {
  // "GIF87a" veya "GIF89a"
  const head = String.fromCharCode(...bytes.subarray(0, 6));
  return head === 'GIF87a' || head === 'GIF89a';
}

// --- 60: ekran görüntüsü bölgesi ---

export type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;

/**
 * Ekrandaki (CSS px) iki köşeden, görüntü pikseline ölçekli ve sınırlara
 * kırpılmış dikdörtgen. Çok küçükse undefined.
 */
export function selectionToImageRect(
  a: Readonly<{ x: number; y: number }>,
  b: Readonly<{ x: number; y: number }>,
  view: Readonly<{ width: number; height: number }>,
  image: Readonly<{ width: number; height: number }>
): Rect | undefined {
  const sx = image.width / view.width;
  const sy = image.height / view.height;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const x1 = clamp(Math.min(a.x, b.x) * sx, image.width);
  const y1 = clamp(Math.min(a.y, b.y) * sy, image.height);
  const x2 = clamp(Math.max(a.x, b.x) * sx, image.width);
  const y2 = clamp(Math.max(a.y, b.y) * sy, image.height);
  const w = Math.round(x2 - x1);
  const h = Math.round(y2 - y1);
  if (w < 4 || h < 4) {
    return undefined;
  }
  return { x: Math.round(x1), y: Math.round(y1), w, h };
}

// --- 126: Lightbox yakınlaştırma ---

export type ZoomState = Readonly<{ scale: number; x: number; y: number }>;
export const ZOOM_IDENTITY: ZoomState = { scale: 1, x: 0, y: 0 };
export const ZOOM_MAX = 8;

/**
 * (cx, cy) noktası (görselin dönüşümsüz sol üst köşesine göre, CSS px)
 * ekranda sabit kalacak şekilde ölçeği factor ile çarpar. Ölçek 1'e
 * inerse sığdırılmış hâle döner.
 */
export function zoomAt(
  state: ZoomState,
  factor: number,
  cx: number,
  cy: number
): ZoomState {
  const scale = Math.min(Math.max(state.scale * factor, 1), ZOOM_MAX);
  if (scale === 1) {
    return ZOOM_IDENTITY;
  }
  const px = (cx - state.x) / state.scale;
  const py = (cy - state.y) / state.scale;
  return { scale, x: cx - scale * px, y: cy - scale * py };
}

// --- 127: slayt gösterisi ---

export const SLIDESHOW_INTERVALS: ReadonlyArray<number> = [2, 3, 5, 10];
export const SLIDESHOW_DEFAULT_INTERVAL = 3;

export function parseSlideshowInterval(value: unknown): number {
  return typeof value === 'number' && SLIDESHOW_INTERVALS.includes(value)
    ? value
    : SLIDESHOW_DEFAULT_INTERVAL;
}

// --- 128 + 129: video ---

// shortcut: kare hızı videodan okunmuyor, 30 fps varsayılıyor; gerekirse
// requestVideoFrameCallback ile gerçek kare süresi ölçülebilir.
export const FRAME_STEP_SECONDS = 1 / 30;

export const VIDEO_RATES: ReadonlyArray<number> = [
  0.5, 0.75, 1, 1.25, 1.5, 1.75, 2,
];

export function parseVideoRate(value: unknown): number {
  return typeof value === 'number' && VIDEO_RATES.includes(value) ? value : 1;
}

// --- 130: EXIF konum verisi ---

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"
const GPS_IFD_TAG = 0x8825;

function tiffHasGps(tiff: Uint8Array<ArrayBuffer>): boolean {
  if (tiff.length < 8) {
    return false;
  }
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) {
    return false;
  }
  const le = order === 0x4949;
  if (view.getUint16(2, le) !== 42) {
    return false;
  }
  const ifd = view.getUint32(4, le);
  if (ifd + 2 > tiff.length) {
    return false;
  }
  const count = view.getUint16(ifd, le);
  for (let n = 0; n < count; n += 1) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > tiff.length) {
      return false;
    }
    if (view.getUint16(entry, le) === GPS_IFD_TAG) {
      return true;
    }
  }
  return false;
}

/**
 * Dosyada "Exif\0\0" + TIFF başlığı arar ve IFD0'da GPS işaretçisi var mı
 * bakar (JPEG APP1, HEIC ve WebP EXIF bloklarını kapsar).
 * shortcut: PNG eXIf (önek yok) ve XMP konumu aranmıyor; PNG zaten yeniden
 * kodlanıyor, gerekirse eklenebilir.
 */
export function hasExifGps(bytes: Uint8Array<ArrayBuffer>): boolean {
  for (
    let i = bytes.indexOf(0x45);
    i !== -1 && i + 14 <= bytes.length;
    i = bytes.indexOf(0x45, i + 1)
  ) {
    if (
      EXIF_HEADER.every((b, k) => bytes[i + k] === b) &&
      tiffHasGps(bytes.subarray(i + 6))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Signal gönderimde bu türü canvas üzerinden yeniden kodlar mı (EXIF silinir)?
 * Signal'in kendi kuralı: processAttachment -> handleImageAttachment ->
 * autoScale (canBeTranscoded: desteklenen görsel, GIF hariç; HEIC önce
 * JPEG'e çevrilir) -> scaleImageToLevel her zaman canvasToBlob.
 */
export function signalStripsExif(type: string, fileName: string): boolean {
  if (isHeic(type, fileName)) {
    return true;
  }
  return isImageTypeSupported(stringToMIMEType(type)) && !isGifMime(type);
}
