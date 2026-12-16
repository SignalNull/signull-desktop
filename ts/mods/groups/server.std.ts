// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// SQL worker tarafı: Signal'in okuma kanalına eklenir (bkz. MOD HOOK,
// ts/sql/Server.node.ts). Renderer'dan gelen sorgu burada yeniden doğrulanır.
import type { ReadableDB } from '../../sql/Interface.std.ts';
import {
  buildGroupActivitySql,
  buildMemberMessagesSql,
  groupActivityQuerySchema,
  memberMessagesQuerySchema,
} from './query.std.ts';
import type { GroupActivityRow, MemberMessageRow } from './query.std.ts';

export function modsGroupActivity(
  db: ReadableDB,
  input: unknown
): Array<GroupActivityRow> {
  const [query, params] = buildGroupActivitySql(
    groupActivityQuerySchema.parse(input)
  );
  return db.prepare(query).all<GroupActivityRow>(params);
}

export function modsGroupMemberMessages(
  db: ReadableDB,
  input: unknown
): Array<MemberMessageRow> {
  const [query, params] = buildMemberMessagesSql(
    memberMessagesQuerySchema.parse(input)
  );
  return db.prepare(query).all<MemberMessageRow>(params);
}
