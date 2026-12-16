// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// SQL worker tarafı: Signal'in okuma kanalına tek fonksiyon olarak eklenir
// (bkz. MOD HOOK, ts/sql/Server.node.ts). Renderer'dan gelen sorgu burada
// yeniden doğrulanır.
import type { ReadableDB } from '../../sql/Interface.std.ts';
import {
  advancedSearchQuerySchema,
  buildAdvancedSearchSql,
  toFtsMatch,
} from './query.std.ts';
import type { AdvancedSearchRow } from './query.std.ts';

export function modsAdvancedSearch(
  db: ReadableDB,
  input: unknown
): Array<AdvancedSearchRow> {
  const query = advancedSearchQuerySchema.parse(input);
  const ftsMatch = query.text ? toFtsMatch(db.signalTokenize(query.text)) : '';
  if (query.text && !ftsMatch) {
    // Metin sadece ayraçlardan oluşuyorsa FTS hiçbir şeyle eşleşmez.
    return [];
  }
  const [sqlQuery, params] = buildAdvancedSearchSql(query, ftsMatch);
  return db.prepare(sqlQuery).all<AdvancedSearchRow>(params);
}
