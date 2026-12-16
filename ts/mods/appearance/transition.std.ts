// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Hareket stüdyosunun DOM'a bağlı olmayan hesapları: kesilen geçişin o anki
// değeri, sürüklemede hedef sıra ve süzülmüş listede sıra yazma.

const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

/** İki CSS değeri aynı biçimdeyse (yalnız sayılar farklı) aradaki değer. */
export function lerpValue(
  from: string | number,
  to: string | number,
  progress: number
): string | number | undefined {
  if (typeof from === 'number' && typeof to === 'number') {
    return from + (to - from) * progress;
  }
  const a = String(from);
  const b = String(to);
  if (a.replace(NUMBER, '#') !== b.replace(NUMBER, '#')) {
    return undefined;
  }
  const ends = b.match(NUMBER) ?? [];
  let i = 0;
  return a.replace(NUMBER, start => {
    const end = Number(ends[i]);
    i += 1;
    return String(
      Math.round((Number(start) + (end - Number(start)) * progress) * 100) / 100
    );
  });
}

/** Kesilen animasyonun bulunduğu kare: ortak özelliklerde ara değer. */
export function lerpFrame(
  from: Keyframe,
  to: Keyframe,
  progress: number
): Keyframe {
  const frame: Keyframe = {};
  for (const [prop, start] of Object.entries(from)) {
    const end = to[prop];
    if (
      prop === 'offset' ||
      prop === 'easing' ||
      prop === 'composite' ||
      (typeof start !== 'string' && typeof start !== 'number') ||
      (typeof end !== 'string' && typeof end !== 'number')
    ) {
      continue;
    }
    const value = lerpValue(start, end, progress);
    if (value !== undefined) frame[prop] = value;
  }
  return frame;
}

/** getComputedStyle(...).translate değerinden [x, y] (px). */
export function parseTranslate(value: string): [number, number] {
  if (!value || value === 'none') return [0, 0];
  const [x, y] = value.trim().split(/\s+/);
  return [Number.parseFloat(x) || 0, Number.parseFloat(String(y)) || 0];
}

/**
 * Sürüklenen öğenin yeni sırası: ileri giderken arka kenarı, geri giderken ön
 * kenarı komşunun merkezini geçince yer değişir (boyları farklı öğelerde de).
 */
export function dropIndex(
  centers: ReadonlyArray<number>,
  from: number,
  start: number,
  end: number
): number {
  let index = from;
  centers.forEach((center, i) => {
    if (i > from && end > center) index += 1;
    if (i < from && start < center) index -= 1;
  });
  return index;
}

export function moveItem<T>(
  list: ReadonlyArray<T>,
  from: number,
  to: number
): Array<T> {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return next;
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item);
  return next;
}

/**
 * Listenin yalnız bir kısmı görünürken (etiket filtresi) görünenlerin yeni
 * sırasını tam listeye yazar: gizli öğeler yerinde kalır.
 */
export function reorderSubset(
  full: ReadonlyArray<string>,
  visible: ReadonlyArray<string>
): Array<string> {
  const shown = new Set(visible);
  let k = 0;
  return full.map(id => {
    if (!shown.has(id)) return id;
    const next = visible[k] ?? id;
    k += 1;
    return next;
  });
}

/** Kenara yaklaşınca kaydırma hızı (px/kare); kenardan uzaktaysa 0. */
export function edgeSpeed(
  pointer: number,
  start: number,
  end: number,
  zone = 40,
  max = 14
): number {
  if (pointer < start + zone) {
    return -Math.ceil(max * Math.min(1, (start + zone - pointer) / zone));
  }
  if (pointer > end - zone) {
    return Math.ceil(max * Math.min(1, (pointer - (end - zone)) / zone));
  }
  return 0;
}
