// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
const ids = new Map<string, number>();
export function studioAlias(id: string | undefined): string {
  if (!id) return 'Sohbet';
  let n = ids.get(id);
  if (n === undefined) {
    n = ids.size + 1;
    ids.set(id, n);
  }
  return 'Sohbet ' + String(n).padStart(2, '0');
}

function normalize(input: string): string {
  return input
    .toLocaleLowerCase('tr')
    .normalize('NFKD')
    .replaceAll(/[^\p{L}\p{N}]/gu, '');
}
export function isSimilarName(a: string, b: string): boolean {
  const name = normalize(a);
  const candidate = normalize(b);
  return (
    name.length > 0 &&
    (name === candidate ||
      (Math.min(name.length, candidate.length) >= 5 &&
        (name.startsWith(candidate) || candidate.startsWith(name))))
  );
}
