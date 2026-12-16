// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Sohbet arka planı için resim türünü uzantıya değil içeriğe (magic bytes) göre belirler.

export const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024;

export type ImageKind = Readonly<{
  ext: 'png' | 'jpg' | 'webp' | 'gif';
  mime: string;
}>;

function startsWith(
  bytes: Uint8Array<ArrayBuffer>,
  sig: ReadonlyArray<number>,
  at = 0
) {
  return sig.every((b, i) => bytes[at + i] === b);
}

export function sniffImage(bytes: Uint8Array<ArrayBuffer>): ImageKind | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // RIFF....WEBP
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  // GIF87a / GIF89a
  if (
    startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  return null;
}

// --- 14. Uygulama/tepsi ikonu -------------------------------------------------

export const MAX_ICON_BYTES = 1024 * 1024;
export const ICON_MIN_SIZE = 16;
export const ICON_MAX_SIZE = 1024;

/** PNG veya ICO (00 00 01 00, en az bir görüntü); içerikten belirlenir. */
export function sniffIcon(
  bytes: Uint8Array<ArrayBuffer>
): 'png' | 'ico' | null {
  if (sniffImage(bytes)?.ext === 'png') {
    return 'png';
  }
  if (
    bytes.length >= 22 &&
    startsWith(bytes, [0x00, 0x00, 0x01, 0x00]) &&
    (bytes[4] ?? 0) + (bytes[5] ?? 0) * 256 > 0
  ) {
    return 'ico';
  }
  return null;
}

export function isValidIconSize(size: {
  width: number;
  height: number;
}): boolean {
  const ok = (n: number) => n >= ICON_MIN_SIZE && n <= ICON_MAX_SIZE;
  return ok(size.width) && ok(size.height);
}
