// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod

// Hareket stüdyosunun DOM'a bağlı olmayan hesapları (bkz. motion.dom.ts).

export type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Kırpılmış küçük görselden (object-fit: cover) tam görsele geçişin ilk
 * karesi. Hedef, kaynağı kaplayacak kadar tek oranla küçültülür ve kaynağın
 * gösterdiği orta bölgeye kırpılır; oran farkı bozulma yapmaz.
 */
export function cropFlight(
  from: Box,
  to: Box,
  radius = 0
): { transform: string; clipPath: string } | undefined {
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0))
    return undefined;
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const insetX = Math.max(0, (to.width - from.width / scale) / 2);
  const insetY = Math.max(0, (to.height - from.height / scale) / 2);
  return {
    transform: `translate(${round(dx)}px, ${round(dy)}px) scale(${round(scale, 4)})`,
    clipPath: `inset(${round(insetY)}px ${round(insetX)}px round ${round(radius / scale)}px)`,
  };
}

/** Basılı tutulan mikrofonun sürükleme durumu. dx sola, dy yukarı pozitif. */
export const MIC_LOCK = 44;
export const MIC_CANCEL = 90;
export type MicStep = 'hold' | 'lock' | 'cancel';
export function micStep(dx: number, dy: number): MicStep {
  if (dx >= MIC_CANCEL && dx > dy) return 'cancel';
  if (dy >= MIC_LOCK && dy >= dx) return 'lock';
  return 'hold';
}

/** Dokunma noktasından kutunun en uzak köşesine uzaklık (açılma yarıçapı). */
export function farthestCorner(x: number, y: number, box: Box): number {
  const w = Math.max(
    Math.abs(x - box.left),
    Math.abs(box.left + box.width - x)
  );
  const h = Math.max(Math.abs(y - box.top), Math.abs(box.top + box.height - y));
  return Math.hypot(w, h);
}

/**
 * Mini oynatıcı görünsün mü? Mesaj DOM'da yoksa (başka sohbet, yüklenmemiş)
 * veya tamamen dışarıdaysa görünür; yarısı içerideyse gizli. Arada önceki
 * durum korunur: başlık yüksekliği değişince titreme olmaz.
 */
export function playerShown(
  previous: boolean,
  ratio: number | undefined
): boolean {
  if (ratio === undefined || ratio <= 0) return true;
  if (ratio >= 0.5) return false;
  return previous;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
