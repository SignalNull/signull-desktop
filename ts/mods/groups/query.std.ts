// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// En aktif üyeler (161) ve kişi bazlı mesaj listesi (162): şema + parametreli
// SQL. Kullanıcı değeri SQL metnine asla girmez; hepsi `?` parametresi olur.
import { z } from 'zod';

import { sql, sqlFragment } from '../../sql/util.std.ts';
import type { QueryTemplate } from '../../sql/util.std.ts';

const conversationIdSchema = z.string().min(1).max(100);

export const groupActivityQuerySchema = z
  .object({
    conversationId: conversationIdSchema,
    sinceMs: z.number().int().nonnegative(),
    limit: z.number().int().min(1).max(50),
  })
  .strict();

export type GroupActivityQuery = z.infer<typeof groupActivityQuerySchema>;

/** author: 'me' (giden) veya gönderenin serviceId'si. */
export type GroupActivityRow = Readonly<{
  author: string | null;
  count: number;
}>;

export const MAX_MEMBER_MESSAGES = 200;

export const memberMessagesQuerySchema = z
  .object({
    conversationId: conversationIdSchema,
    author: z.union([
      z.object({ kind: z.literal('me') }).strict(),
      z
        .object({
          kind: z.literal('serviceId'),
          serviceId: z.string().min(1).max(100),
        })
        .strict(),
    ]),
    limit: z.number().int().min(1).max(MAX_MEMBER_MESSAGES),
  })
  .strict();

export type MemberMessagesQuery = z.infer<typeof memberMessagesQuerySchema>;

export type MemberMessageRow = Readonly<{
  id: string;
  body: string | null;
  sentAt: number | null;
}>;

export function buildGroupActivitySql(
  query: GroupActivityQuery
): QueryTemplate {
  return sql`
    SELECT
      CASE WHEN type = 'outgoing' THEN 'me' ELSE sourceServiceId END AS author,
      COUNT(*) AS count
    FROM messages
    WHERE
      conversationId = ${query.conversationId}
      AND type IN ('incoming', 'outgoing')
      AND storyId IS NULL
      AND sent_at >= ${query.sinceMs}
    GROUP BY author
    ORDER BY count DESC
    LIMIT ${query.limit};
  `;
}

export function buildMemberMessagesSql(
  query: MemberMessagesQuery
): QueryTemplate {
  const author =
    query.author.kind === 'me'
      ? sqlFragment`type = 'outgoing'`
      : sqlFragment`type = 'incoming' AND sourceServiceId = ${query.author.serviceId}`;
  return sql`
    SELECT id, body, sent_at AS sentAt
    FROM messages
    WHERE
      conversationId = ${query.conversationId}
      AND (${author})
      AND storyId IS NULL
      AND isViewOnce IS NOT 1
    ORDER BY received_at DESC, sent_at DESC
    LIMIT ${query.limit};
  `;
}
