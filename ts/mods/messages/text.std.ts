// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Saf metin yardımcıları: telefon/e-posta bulma (33), sayaç (61), tepki veren
// listesi (38). Regex'lerin hepsi sınırlı tekrarlı; iç içe belirsiz
// niceleyici yok, girdi uzunluğu da sınırlı (ReDoS yok).

export type TextPart = Readonly<{
  kind: 'text' | 'phone' | 'email';
  text: string;
}>;

/** Bundan uzun metinde arama yapılmaz (Signal zaten 800'de keser). */
export const MAX_SCAN_LENGTH = 20_000;

const EMAIL =
  /(?<![\w.%+-])[\w.%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,8}/g;
const PHONE = /(?<![\w+])(?:\+|\()?\d(?:[ ().-]{0,2}\d){6,16}(?!\w)/g;
const DATE_LIKE =
  /^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})/;

type Match = { start: number; end: number; kind: 'phone' | 'email' };

function isEmail(text: string): boolean {
  const tld = text.slice(text.lastIndexOf('.') + 1);
  return /^[A-Za-z]{2,24}$/.test(tld);
}

function isPhone(text: string): boolean {
  if (DATE_LIKE.test(text)) {
    return false;
  }
  const digits = text.replace(/\D/g, '').length;
  return text.startsWith('+')
    ? digits >= 8 && digits <= 15
    : digits >= 10 && digits <= 15;
}

export function findContacts(text: string): Array<TextPart> {
  if (text.length > MAX_SCAN_LENGTH || !/\d|@/.test(text)) {
    return [{ kind: 'text', text }];
  }
  const matches: Array<Match> = [];
  for (const m of text.matchAll(EMAIL)) {
    if (isEmail(m[0])) {
      matches.push({
        start: m.index,
        end: m.index + m[0].length,
        kind: 'email',
      });
    }
  }
  for (const m of text.matchAll(PHONE)) {
    if (isPhone(m[0])) {
      matches.push({
        start: m.index,
        end: m.index + m[0].length,
        kind: 'phone',
      });
    }
  }
  matches.sort((a, b) => a.start - b.start);

  const parts: Array<TextPart> = [];
  let offset = 0;
  for (const m of matches) {
    if (m.start < offset) {
      continue; // çakışan eşleşme (e-posta önce eklendi, o kazanır)
    }
    if (m.start > offset) {
      parts.push({ kind: 'text', text: text.slice(offset, m.start) });
    }
    parts.push({ kind: m.kind, text: text.slice(m.start, m.end) });
    offset = m.end;
  }
  if (offset < text.length || parts.length === 0) {
    parts.push({ kind: 'text', text: text.slice(offset) });
  }
  return parts;
}

const segmenter = new Intl.Segmenter('tr', { granularity: 'grapheme' });

export function countText(text: string): { chars: number; words: number } {
  const chars = Array.from(segmenter.segment(text)).length;
  const trimmed = text.trim();
  return { chars, words: trimmed ? trimmed.split(/\s+/).length : 0 };
}

export const MAX_REACTION_NAMES = 15;

/** "Ali, Sen ve 3 kişi daha" biçiminde başlık. */
export function reactionTitle(
  people: ReadonlyArray<Readonly<{ isMe?: boolean; title: string }>>
): string {
  const names = people.map(p => (p.isMe ? 'Sen' : p.title));
  if (names.length <= MAX_REACTION_NAMES) {
    return names.join(', ');
  }
  const rest = names.length - MAX_REACTION_NAMES;
  return `${names.slice(0, MAX_REACTION_NAMES).join(', ')} ve ${rest} kişi daha`;
}
