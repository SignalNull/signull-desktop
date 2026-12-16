// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Sohbet içinde bul (57): metindeki eşleşme aralıkları. Sorgu düz metindir,
// regex'e çevrilirken tüm özel karakterler kaçırılır.

export const MAX_FIND_QUERY_LENGTH = 200;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Sorgudaki her kelimeyi (büyük/küçük harf duyarsız) bulan regex. */
export function buildFindRegex(query: string): RegExp | undefined {
  const terms = query
    .slice(0, MAX_FIND_QUERY_LENGTH)
    .split(/\s+/)
    .filter(term => term.length > 0)
    // Uzun terimler önce: "ab" ve "abc" varsa "abc" tam vurgulansın.
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  if (terms.length === 0) {
    return undefined;
  }
  return new RegExp(terms.join('|'), 'giu');
}

export function findTextRanges(
  text: string,
  regex: RegExp
): Array<readonly [number, number]> {
  const ranges: Array<readonly [number, number]> = [];
  for (const match of text.matchAll(regex)) {
    if (match[0].length > 0) {
      ranges.push([match.index, match.index + match[0].length]);
    }
  }
  return ranges;
}
