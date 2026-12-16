// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Depolama paneli (84), medya temizliği (85) ve DB bakımı (87) için renderer
// tarafı. SQL'e Signal'in kendi kanalıyla (DataWriter) gidilir; ek silme
// Signal'in "bu cihazdan eki sil" yolu (applyDeleteAttachmentFromMessage)
// üzerinden yapılır, böylece mesaj kaydı ve dosyalar tutarlı kalır.
import { MessageModel } from '../../models/messages.dom.ts';
import type { ClientInterfaceWrap } from '../../sql/Interface.std.ts';
import { DataReader, DataWriter } from '../../sql/Client.dom.ts';
import { applyDeleteAttachmentFromMessage } from '../../util/deleteForMe.preload.ts';
import type {
  CleanupFilter,
  CleanupRow,
  StorageRow,
  VacuumResult,
} from './sql.std.ts';
import { setStorageApi } from './storageApi.std.ts';
import { MAX_CLEANUP_ROWS } from './types.std.ts';

type SecuritySql = ClientInterfaceWrap<{
  modsSecurityStorageByConversation: () => ReadonlyArray<StorageRow>;
  modsSecurityCleanupCandidates: (
    filter: CleanupFilter
  ) => ReadonlyArray<CleanupRow>;
  modsSecurityVacuum: () => VacuumResult;
  runCorruptionChecks: () => boolean;
}>;

// Fonksiyonlar Server.node.ts'teki MOD HOOK ile DataWriter'a eklendi; istemci
// tarafı Proxy olduğu için adla çağrılabiliyor, sadece tipi yok.
const securitySql = DataWriter as unknown as SecuritySql;

export type StorageEntry = Readonly<{
  conversationId: string;
  title: string;
  count: number;
  bytes: number;
}>;

export type CleanupPreview = Readonly<{
  rows: ReadonlyArray<CleanupRow>;
  count: number;
  bytes: number;
  truncated: boolean;
}>;

export async function getStorageByConversation(): Promise<
  ReadonlyArray<StorageEntry>
> {
  const rows = await securitySql.modsSecurityStorageByConversation();
  return rows.map(row => ({
    ...row,
    title:
      window.ConversationController.get(row.conversationId)?.getTitle() ??
      'Bilinmeyen sohbet',
  }));
}

export async function previewCleanup(
  filter: CleanupFilter
): Promise<CleanupPreview> {
  const rows = await securitySql.modsSecurityCleanupCandidates(filter);
  return {
    rows,
    count: rows.length,
    bytes: rows.reduce((sum, row) => sum + row.size, 0),
    truncated: rows.length >= MAX_CLEANUP_ROWS,
  };
}

/** Önizlemedeki ekleri bu cihazdan siler. Diğer cihazlara bildirim gitmez. */
export async function runCleanup(
  rows: ReadonlyArray<CleanupRow>,
  onProgress: (done: number) => void
): Promise<number> {
  const byMessage = new Map<string, Array<CleanupRow>>();
  for (const row of rows) {
    const list = byMessage.get(row.messageId) ?? [];
    list.push(row);
    byMessage.set(row.messageId, list);
  }
  let done = 0;
  for (const [messageId, list] of byMessage) {
    // Sıralı: her mesaj kaydı ayrı yazılıyor, aynı anda yüzlercesini başlatma.
    // oxlint-disable-next-line no-await-in-loop
    const found = await DataReader.getMessageById(messageId);
    if (found) {
      const message = window.MessageCache.register(new MessageModel(found));
      for (const row of list) {
        // oxlint-disable-next-line no-await-in-loop
        await applyDeleteAttachmentFromMessage(
          message,
          {
            clientUuid: row.clientUuid ?? undefined,
            fallbackDigest: row.digest ?? undefined,
            fallbackPlaintextHash: row.plaintextHash ?? undefined,
          },
          { shouldSave: true, logId: 'mods/security/cleanup' }
        );
      }
    }
    done += list.length;
    onProgress(done);
  }
  return done;
}

export function vacuumDatabase(): Promise<VacuumResult> {
  return securitySql.modsSecurityVacuum();
}

/** Signal'in kendi bütünlük denetimi (PRAGMA integrity_check + FTS5). */
export function checkDatabaseIntegrity(): Promise<boolean> {
  return securitySql.runCorruptionChecks();
}

const storageApi = {
  getStorageByConversation,
  previewCleanup,
  runCleanup,
  vacuumDatabase,
  checkDatabaseIntegrity,
};
export type StorageApi = typeof storageApi;
setStorageApi(storageApi);
