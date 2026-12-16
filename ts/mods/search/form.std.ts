// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Arama formu -> sorgu dönüşümü ve kayıtlı aramalar (52, 53, 55, 56).
import { z } from 'zod';

import { FILE_KINDS, MAX_RESULTS, MAX_SCAN } from './query.std.ts';
import type { AdvancedSearchQuery, FileKind } from './query.std.ts';
import { compileSafeRegex } from './regex.std.ts';

export const SAVED_SEARCHES_KEY = 'search.saved';
export const FIND_IN_CHAT_KEY = 'search.find-in-chat';
export const MAX_SAVED_SEARCHES = 50;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const searchFormSchema = z.object({
  text: z.string().max(500),
  regex: z.string().max(200),
  caseSensitive: z.boolean(),
  /** '' herkes, 'me' ben, aksi halde gönderenin serviceId'si */
  sender: z.string().max(100),
  from: z.union([z.literal(''), z.string().regex(DATE)]),
  to: z.union([z.literal(''), z.string().regex(DATE)]),
  fileKind: z.union([
    z.literal(''),
    z.enum(Object.keys(FILE_KINDS) as [FileKind, ...Array<FileKind>]),
  ]),
});

export type SearchForm = z.infer<typeof searchFormSchema>;

export const EMPTY_FORM: SearchForm = {
  text: '',
  regex: '',
  caseSensitive: false,
  sender: '',
  from: '',
  to: '',
  fileKind: '',
};

const savedSearchSchema = z.object({
  name: z.string().min(1).max(60),
  form: searchFormSchema,
});

export type SavedSearch = z.infer<typeof savedSearchSchema>;

/** Ayar deposundan gelen değeri doğrular; bozuk girdileri atar. */
export function parseSavedSearches(value: unknown): ReadonlyArray<SavedSearch> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map(item => savedSearchSchema.safeParse(item))
    .filter(result => result.success)
    .map(result => result.data)
    .slice(0, MAX_SAVED_SEARCHES);
}

/** Aynı adlı kaydı değiştirir, yenisini başa koyar. */
export function upsertSavedSearch(
  list: ReadonlyArray<SavedSearch>,
  item: SavedSearch
): ReadonlyArray<SavedSearch> {
  const parsed = savedSearchSchema.parse(item);
  return [parsed, ...list.filter(s => s.name !== parsed.name)].slice(
    0,
    MAX_SAVED_SEARCHES
  );
}

export function removeSavedSearch(
  list: ReadonlyArray<SavedSearch>,
  name: string
): ReadonlyArray<SavedSearch> {
  return list.filter(s => s.name !== name);
}

/** 'YYYY-AA-GG' -> yerel gece yarısı (ms). */
export function localDayStart(date: string): number {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export type FormToQueryResult =
  | Readonly<{ ok: true; query: AdvancedSearchQuery; regex?: RegExp }>
  | Readonly<{ ok: false; error: string }>;

export function formToQuery(input: SearchForm): FormToQueryResult {
  const parsed = searchFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Geçersiz arama alanı' };
  }
  const form = parsed.data;
  const text = form.text.trim();
  const pattern = form.regex.trim();

  let regex: RegExp | undefined;
  if (pattern) {
    const compiled = compileSafeRegex(pattern, form.caseSensitive);
    if (!compiled.ok) {
      return { ok: false, error: compiled.error };
    }
    regex = compiled.regex;
  }

  const fromMs = form.from ? localDayStart(form.from) : undefined;
  // Bitiş günü dahil: ertesi günün başına kadar.
  const toMs = form.to
    ? localDayStart(form.to) + 24 * 60 * 60 * 1000
    : undefined;
  if (fromMs != null && toMs != null && fromMs >= toMs) {
    return { ok: false, error: 'Başlangıç tarihi bitişten sonra olamaz' };
  }

  if (
    !text &&
    !regex &&
    !form.sender &&
    !form.fileKind &&
    !form.from &&
    !form.to
  ) {
    return { ok: false, error: 'En az bir arama ölçütü gir' };
  }

  let sender: AdvancedSearchQuery['sender'];
  if (form.sender === 'me') {
    sender = { kind: 'me' };
  } else if (form.sender) {
    sender = { kind: 'serviceId', serviceId: form.sender };
  }

  return {
    ok: true,
    regex,
    query: {
      text: text || undefined,
      sender,
      fromMs,
      toMs,
      fileKind: form.fileKind || undefined,
      needsBody: regex ? true : undefined,
      // Regex JS'te süzülür: FTS ön filtresi yoksa sınırlı tarama yap.
      limit: regex ? MAX_SCAN : MAX_RESULTS,
    },
  };
}
