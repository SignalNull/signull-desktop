// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Gelişmiş arama: sorgu şeması ve parametreli SQL oluşturucu (52, 53, 56).
// SQL metnine kullanıcı değeri asla girmez; hepsi `?` parametresi olur.
import { z } from 'zod';

import { sql, sqlFragment } from '../../sql/util.std.ts';
import type { QueryFragment, QueryTemplate } from '../../sql/util.std.ts';

export const FILE_KINDS = {
  image: { label: 'Resim', patterns: ['image/%'] },
  video: { label: 'Video', patterns: ['video/%'] },
  audio: { label: 'Ses', patterns: ['audio/%'] },
  pdf: { label: 'PDF', patterns: ['application/pdf'] },
  document: {
    label: 'Belge',
    patterns: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.%',
      'application/vnd.oasis.opendocument.%',
      'application/vnd.ms-%',
      'application/rtf',
      'text/%',
    ],
  },
  archive: {
    label: 'Arşiv',
    patterns: [
      'application/zip',
      'application/x-zip-compressed',
      'application/x-7z-compressed',
      'application/x-rar-compressed',
      'application/vnd.rar',
      'application/gzip',
      'application/x-tar',
    ],
  },
} as const;

export type FileKind = keyof typeof FILE_KINDS;

const fileKindSchema = z.enum(
  Object.keys(FILE_KINDS) as [FileKind, ...Array<FileKind>]
);

export const MAX_RESULTS = 200;
/** Regex için FTS ön filtresi yoksa taranacak en fazla mesaj sayısı. */
export const MAX_SCAN = 5000;

export const advancedSearchQuerySchema = z
  .object({
    text: z.string().max(500).optional(),
    sender: z
      .union([
        z.object({ kind: z.literal('me') }),
        z.object({
          kind: z.literal('serviceId'),
          serviceId: z.string().max(100),
        }),
      ])
      .optional(),
    fromMs: z.number().int().nonnegative().optional(),
    toMs: z.number().int().nonnegative().optional(),
    fileKind: fileKindSchema.optional(),
    /** Regex taraması için: gövdesi olan mesajları getir, limit MAX_SCAN. */
    needsBody: z.boolean().optional(),
    limit: z.number().int().min(1).max(MAX_SCAN),
  })
  .strict();

export type AdvancedSearchQuery = z.infer<typeof advancedSearchQuerySchema>;

export type AdvancedSearchRow = Readonly<{
  id: string;
  conversationId: string;
  body: string | null;
  sentAt: number | null;
  receivedAt: number | null;
  sourceServiceId: string | null;
  type: string;
}>;

/** Signal'in searchMessages'ıyla aynı FTS5 biçimi: her token önek eşleşmesi. */
export function toFtsMatch(tokens: ReadonlyArray<string>): string {
  return tokens
    .filter(token => token.length > 0)
    .map(token => `"${token.replace(/"/g, '""')}"*`)
    .join(' ');
}

const TRUE = sqlFragment`1`;

export function buildAdvancedSearchSql(
  query: AdvancedSearchQuery,
  ftsMatch: string
): QueryTemplate {
  const fts = ftsMatch
    ? sqlFragment`messages.rowid IN (
        SELECT rowid FROM messages_fts WHERE messages_fts.body MATCH ${ftsMatch}
      )`
    : TRUE;

  let sender: QueryFragment = TRUE;
  if (query.sender?.kind === 'me') {
    sender = sqlFragment`messages.type = 'outgoing'`;
  } else if (query.sender?.kind === 'serviceId') {
    sender = sqlFragment`messages.type = 'incoming' AND messages.sourceServiceId = ${query.sender.serviceId}`;
  }

  const from =
    query.fromMs != null
      ? sqlFragment`messages.sent_at >= ${query.fromMs}`
      : TRUE;
  const to =
    query.toMs != null ? sqlFragment`messages.sent_at < ${query.toMs}` : TRUE;

  const file = query.fileKind
    ? sqlFragment`EXISTS (
        SELECT 1 FROM message_attachments
        WHERE message_attachments.messageId = messages.id
          AND message_attachments.attachmentType = 'attachment'
          AND (${sqlJoinOr(
            FILE_KINDS[query.fileKind].patterns.map(
              pattern =>
                sqlFragment`message_attachments.contentType LIKE ${pattern}`
            )
          )})
      )`
    : TRUE;

  const body = query.needsBody
    ? sqlFragment`messages.body IS NOT NULL AND messages.body != ''`
    : TRUE;

  return sql`
    SELECT
      messages.id AS id,
      messages.conversationId AS conversationId,
      messages.body AS body,
      messages.sent_at AS sentAt,
      messages.received_at AS receivedAt,
      messages.sourceServiceId AS sourceServiceId,
      messages.type AS type
    FROM messages
    WHERE
      messages.type IN ('incoming', 'outgoing')
      AND messages.isViewOnce IS NOT 1
      AND messages.storyId IS NULL
      AND (${fts})
      AND (${sender})
      AND (${from})
      AND (${to})
      AND (${file})
      AND (${body})
    ORDER BY messages.received_at DESC, messages.sent_at DESC
    LIMIT ${query.limit};
  `;
}

function sqlJoinOr(items: ReadonlyArray<QueryFragment>): QueryFragment {
  // Signal'in sqlJoin'i virgülle birleştirir; OR için parçaları elle bağla.
  return items.reduce((acc, item, index) =>
    index === 0 ? item : sqlFragment`${acc} OR ${item}`
  );
}
