// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 58: sohbetin tüm eklerini tek seferde kaydet. Her ek Signal'in kendi
// "farklı kaydet" yoluyla (util/attachments saveAttachment) yazılır: diskteki
// şifreli ekin çözülmesi, basename + isPathInside kontrolü orada. Dosya adı
// ayrıca sanitizeFileName ile temizlenir, tehlikeli türler atlanır.
import type { MediaItemDBType } from '../../sql/Interface.std.ts';
import { createLogger } from '../../logging/log.std.ts';
import type { AttachmentType } from '../../types/Attachment.std.ts';
import * as Errors from '../../types/errors.std.ts';
import { invokeMod } from '../settings.sandbox.ts';
import { planBulkSave } from './media.std.ts';
import type { BulkSavePlan } from './media.std.ts';

export type { BulkSavePlan };

const log = createLogger('mods:media:bulk-save');

const PAGE = 500;

async function loadAll(
  conversationId: string,
  type: 'media' | 'audio' | 'documents'
): Promise<Array<MediaItemDBType>> {
  // Geç yükleme: bu dosya preload'ın en başında (SignalContext hazır olmadan)
  // içe aktarılıyor; sql/Client modül yüklenirken SignalContext okur.
  const { DataReader } = await import('../../sql/Client.dom.ts');
  const all: Array<MediaItemDBType> = [];
  let cursor: MediaItemDBType['message'] | undefined;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- sayfalar sırayla gelmeli
    const page = await DataReader.getSortedMedia({
      conversationId,
      limit: PAGE,
      order: 'older',
      type,
      messageId: cursor?.id,
      receivedAt: cursor?.receivedAt,
      sentAt: cursor?.sentAt,
    });
    if (page.length < PAGE) {
      all.push(...page);
      return all;
    }
    // İmleç mesaj bazlı: sayfa bir mesajın ortasında biterse o mesajın
    // kalanı atlanırdı. Son mesajı bu sayfadan çıkarıp sonraki sayfaya bırak.
    const lastId = page.at(-1)?.message.id;
    const complete = page.filter(item => item.message.id !== lastId);
    const kept = complete.length > 0 ? complete : page;
    all.push(...kept);
    cursor = kept.at(-1)?.message;
  }
}

export async function planConversationBulkSave(
  conversationId: string
): Promise<BulkSavePlan> {
  const groups = await Promise.all(
    (['media', 'audio', 'documents'] as const).map(type =>
      loadAll(conversationId, type)
    )
  );
  return planBulkSave(groups.flat());
}

export type BulkSaveResult = Readonly<{
  dir: string;
  saved: number;
  failed: number;
}>;

/**
 * Klasörü main seçtirir (mods:media:pick-folder); her ek Signal'in kendi
 * saveAttachment(baseDir) yoluyla çözülüp yazılır. İptal: undefined.
 */
export async function saveAttachmentsToFolder(
  attachments: ReadonlyArray<AttachmentType>
): Promise<BulkSaveResult | undefined> {
  const dir = await invokeMod<string | null>('mods:media:pick-folder');
  if (!dir) {
    return undefined;
  }
  const { saveAttachment } = await import('../../util/attachments.preload.ts');
  const timestamp = Date.now();
  let saved = 0;
  let failed = 0;
  for (const [index, attachment] of attachments.entries()) {
    try {
      // Sırayla: aynı ad çakışmasında getUnusedFilename doğru sonek versin.
      // oxlint-disable-next-line no-await-in-loop
      await saveAttachment({
        attachment,
        index: index + 1,
        timestamp,
        baseDir: dir,
      });
      saved += 1;
    } catch (error) {
      failed += 1;
      log.error('ek kaydedilemedi', Errors.toLogFormat(error));
    }
  }
  return { dir, saved, failed };
}
