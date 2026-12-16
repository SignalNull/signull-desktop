// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Kullanıcı regex'i için ReDoS koruması (53). V8'de zaman aşımlı regex yok;
// bu yüzden felaket geri izlemeye yol açan kalıpları baştan reddediyoruz,
// girdi uzunluğunu kısıtlıyoruz ve toplam süreye bütçe koyuyoruz.

export const MAX_PATTERN_LENGTH = 200;
export const MAX_INPUT_LENGTH = 2000;
export const MAX_UNBOUNDED_QUANTIFIERS = 3;
export const DEFAULT_BUDGET_MS = 500;

export type SafeRegexResult =
  | Readonly<{ ok: true; regex: RegExp }>
  | Readonly<{ ok: false; error: string }>;

type GroupState = { quantified: boolean; alternation: boolean };

/**
 * Kalıbı çözümler ve şunları reddeder: geri referans, iç içe niceleyici
 * (`(a+)+`, `(a|b)*`), çok sayıda sınırsız niceleyici, aşırı uzunluk.
 */
export function checkRegexSafety(pattern: string): string | undefined {
  if (pattern.length === 0) {
    return 'Regex boş olamaz';
  }
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return `Regex en fazla ${MAX_PATTERN_LENGTH} karakter olabilir`;
  }

  const root: GroupState = { quantified: false, alternation: false };
  const stack: Array<GroupState> = [root];
  const top = (): GroupState => stack.at(-1) ?? root;
  let unbounded = 0;
  // Son atomun türü: niceleyici neye uygulanıyor?
  let lastAtom: 'none' | 'simple' | 'group' | 'quantifier' = 'none';
  let lastGroup: GroupState | undefined;

  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];

    if (ch === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) {
        return 'Regex ters eğik çizgiyle bitemez';
      }
      if (/[1-9]/.test(next) || next === 'k') {
        return 'Geri referans (\\1, \\k<ad>) desteklenmiyor';
      }
      i += 1;
      lastAtom = 'simple';
      continue;
    }

    if (ch === '[') {
      let j = i + 1;
      if (pattern[j] === '^') {
        j += 1;
      }
      if (pattern[j] === ']') {
        j += 1;
      }
      while (j < pattern.length && pattern[j] !== ']') {
        j += pattern[j] === '\\' ? 2 : 1;
      }
      if (j >= pattern.length) {
        return 'Kapanmamış karakter sınıfı';
      }
      i = j;
      lastAtom = 'simple';
      continue;
    }

    if (ch === '(') {
      if (pattern[i + 1] === '?') {
        // (?: (?= (?! (?<= (?<! (?<ad>
        const rest = pattern.slice(i + 2);
        const match = /^(?::|=|!|<=|<!|<[A-Za-z_][A-Za-z0-9_]*>)/.exec(rest);
        if (!match) {
          return 'Desteklenmeyen grup sözdizimi';
        }
        i += 1 + match[0].length;
      }
      stack.push({ quantified: false, alternation: false });
      lastAtom = 'none';
      continue;
    }

    if (ch === ')') {
      const group = stack.length > 1 ? stack.pop() : undefined;
      if (!group) {
        return 'Eşleşmeyen kapanış parantezi';
      }
      top().quantified ||= group.quantified;
      lastGroup = group;
      lastAtom = 'group';
      continue;
    }

    if (ch === '|') {
      top().alternation = true;
      lastAtom = 'none';
      continue;
    }

    const quantifier = readQuantifier(pattern, i);
    if (quantifier) {
      if (lastAtom === 'quantifier' && quantifier.text === '?') {
        // Tembel niceleyici eki: a+?
        i += quantifier.text.length - 1;
        continue;
      }
      if (lastAtom === 'none' || lastAtom === 'quantifier') {
        return 'Niceleyici bir şeye uygulanmalı';
      }
      if (quantifier.unbounded) {
        unbounded += 1;
        if (unbounded > MAX_UNBOUNDED_QUANTIFIERS) {
          return `En fazla ${MAX_UNBOUNDED_QUANTIFIERS} sınırsız niceleyici (*, +, {n,}) kullanılabilir`;
        }
      }
      if (
        lastAtom === 'group' &&
        lastGroup &&
        quantifier.repeats &&
        (lastGroup.quantified || lastGroup.alternation)
      ) {
        return 'İç içe niceleyici veya tekrarlanan alternasyon yavaşlığa yol açar, desteklenmiyor';
      }
      top().quantified = true;
      i += quantifier.text.length - 1;
      lastAtom = 'quantifier';
      continue;
    }

    lastAtom = 'simple';
  }

  if (stack.length !== 1) {
    return 'Kapanmamış parantez';
  }
  return undefined;
}

function readQuantifier(
  pattern: string,
  i: number
): { text: string; unbounded: boolean; repeats: boolean } | undefined {
  const ch = pattern[i];
  if (ch === '*' || ch === '+') {
    return { text: ch, unbounded: true, repeats: true };
  }
  if (ch === '?') {
    return { text: ch, unbounded: false, repeats: false };
  }
  if (ch === '{') {
    const match = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i));
    if (!match) {
      return undefined;
    }
    const hasComma = match[2] !== undefined;
    const max = hasComma ? match[3] : match[1];
    const unbounded = hasComma && max === '';
    return {
      text: match[0],
      unbounded,
      repeats: unbounded || Number(max) > 1,
    };
  }
  return undefined;
}

export function compileSafeRegex(
  pattern: string,
  caseSensitive = false
): SafeRegexResult {
  const error = checkRegexSafety(pattern);
  if (error) {
    return { ok: false, error };
  }
  try {
    return { ok: true, regex: new RegExp(pattern, caseSensitive ? 'u' : 'iu') };
  } catch {
    return { ok: false, error: 'Geçersiz regex' };
  }
}

export type RegexFilterResult<T> = Readonly<{
  matches: ReadonlyArray<T>;
  /** Süre bütçesi dolduğu için tarama yarıda kaldı. */
  truncated: boolean;
}>;

/**
 * Satırları regex ile süzer. Her girdi MAX_INPUT_LENGTH ile kısaltılır,
 * toplam süre budgetMs'i aşarsa durur ve truncated döner.
 */
export function filterByRegex<T>(
  rows: ReadonlyArray<T>,
  getText: (row: T) => string | null | undefined,
  regex: RegExp,
  {
    budgetMs = DEFAULT_BUDGET_MS,
    maxResults = Infinity,
    now = () => performance.now(),
  }: { budgetMs?: number; maxResults?: number; now?: () => number } = {}
): RegexFilterResult<T> {
  // g/y bayrakları lastIndex durumu taşır; test() tutarsız olur.
  const safe = new RegExp(regex.source, regex.flags.replace(/[gy]/g, ''));
  const start = now();
  const matches: Array<T> = [];
  for (const row of rows) {
    if (now() - start > budgetMs) {
      return { matches, truncated: true };
    }
    const text = getText(row);
    if (text && safe.test(text.slice(0, MAX_INPUT_LENGTH))) {
      matches.push(row);
      if (matches.length >= maxResults) {
        break;
      }
    }
  }
  return { matches, truncated: false };
}
