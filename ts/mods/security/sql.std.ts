// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'security' grubunun SQL fonksiyonları. Signal'in DataWriter'ına tek satırlık
// kancayla eklenir (bkz. ts/sql/Server.node.ts, MOD HOOK). Renderer'dan
// DataWriter.<ad>() ile çağrılır; argümanlar IPC'den geldiği için burada
// doğrulanır. Bütün sorgular parametrelidir.
import type { WritableDB } from '../../sql/Interface.std.ts';
import { sql } from '../../sql/util.std.ts';
import { MAX_CLEANUP_ROWS } from './types.std.ts';

export const MAX_STORAGE_ROWS = 200;
const MAX_ID_LENGTH = 128;

export type StorageRow = Readonly<{
  conversationId: string;
  count: number;
  bytes: number;
}>;

export type CleanupRow = Readonly<{
  messageId: string;
  clientUuid: string | null;
  digest: string | null;
  plaintextHash: string | null;
  size: number;
}>;

export type CleanupFilter = Readonly<{
  conversationId: string | null;
  olderThan: number | null;
}>;

export type VacuumResult = Readonly<{
  beforeBytes: number;
  afterBytes: number;
}>;

export function parseCleanupFilter(value: unknown): CleanupFilter {
  if (value == null || typeof value !== 'object') {
    throw new Error('Geçersiz filtre');
  }
  const raw = value as Record<string, unknown>;
  const conversationId = raw.conversationId ?? null;
  const olderThan = raw.olderThan ?? null;
  if (
    conversationId != null &&
    (typeof conversationId !== 'string' ||
      conversationId.length === 0 ||
      conversationId.length > MAX_ID_LENGTH)
  ) {
    throw new Error('Geçersiz sohbet kimliği');
  }
  if (
    olderThan != null &&
    (typeof olderThan !== 'number' ||
      !Number.isSafeInteger(olderThan) ||
      olderThan <= 0)
  ) {
    throw new Error('Geçersiz tarih');
  }
  if (conversationId == null && olderThan == null) {
    // Filtresiz "her şeyi sil" isteği bilinçli olarak desteklenmiyor.
    throw new Error('Sohbet veya tarih seçilmeli');
  }
  return { conversationId, olderThan };
}

// Sadece görünür ekler (attachmentType = 'attachment'), düzenleme geçmişi
// kopyaları hariç (editHistoryIndex = -1), yerelde dosyası olanlar.
function modsSecurityStorageByConversation(
  db: WritableDB
): ReadonlyArray<StorageRow> {
  const [query, params] = sql`
    SELECT conversationId, COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes
    FROM message_attachments
    WHERE path IS NOT NULL
      AND attachmentType = 'attachment'
      AND editHistoryIndex = -1
    GROUP BY conversationId
    ORDER BY bytes DESC
    LIMIT ${MAX_STORAGE_ROWS}
  `;
  return db.prepare(query).all<StorageRow>(params);
}

function modsSecurityCleanupCandidates(
  db: WritableDB,
  filter: unknown
): ReadonlyArray<CleanupRow> {
  const { conversationId, olderThan } = parseCleanupFilter(filter);
  const [query, params] = sql`
    SELECT messageId, clientUuid, digest, plaintextHash, size
    FROM message_attachments
    WHERE path IS NOT NULL
      AND attachmentType = 'attachment'
      AND editHistoryIndex = -1
      AND (${conversationId} IS NULL OR conversationId = ${conversationId})
      AND (${olderThan} IS NULL OR sentAt < ${olderThan})
    ORDER BY sentAt ASC
    LIMIT ${MAX_CLEANUP_ROWS}
  `;
  return db.prepare(query).all<CleanupRow>(params);
}

function databaseBytes(db: WritableDB): number {
  const pageCount = db.pragma('page_count', { simple: true }) as number;
  const pageSize = db.pragma('page_size', { simple: true }) as number;
  return pageCount * pageSize;
}

function modsSecurityVacuum(db: WritableDB): VacuumResult {
  const beforeBytes = databaseBytes(db);
  db.exec('VACUUM');
  // WAL'daki yeni sayfaları ana dosyaya yaz ki disk alanı gerçekten geri gelsin.
  db.pragma('wal_checkpoint(TRUNCATE)');
  return { beforeBytes, afterBytes: databaseBytes(db) };
}

export const securitySqlWritable = {
  modsSecurityStorageByConversation,
  modsSecurityCleanupCandidates,
  modsSecurityVacuum,
};
