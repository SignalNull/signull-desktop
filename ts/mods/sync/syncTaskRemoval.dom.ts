// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Backlog sırasında tamamlanan senkron görevlerinin (okundu/teslim bilgisi,
// okundu senkronu) silinmesini toplar. Signal her görevi işledikten sonra
// ayrı bir DELETE yazıyor (bench: 3000 zarfta ~820 removeSyncTaskById,
// tek yazma işçisinde ~1,1 sn). Görevin kendisi aynen ve hemen işlenir;
// sadece veritabanından silinmesi en çok WAIT_MS gecikir ve tek sorguda
// yapılır (Signal'in kendi removeSyncTasks'ı). Uygulama silme yazılmadan
// kapanırsa görev bir sonraki açılışta Signal'in runAllSyncTasks'ı ile
// yeniden çalışır (alındı/okundu durumu tekrar uygulanınca değişmez).
// Kanca yok: DataWriter bir Proxy, hedefine konan yöntemi öncelikli çağırır
// (ts/sql/Client.dom.ts). Signal kapanırken ve 'empty'de bekleyen toplu
// yazıcıları zaten boşaltıyor (flushAllWaitBatchers/waitForAllWaitBatchers).
// Client.dom.ts yüklenirken window.IPC'ye dokunur; mod girişleri Signal'den
// önce yüklendiği için statik import preload'u kırar, dinamik yükle.
import { createWaitBatcher } from '../../util/waitBatcher.std.ts';
import type { Mod } from '../runner.std.ts';
import { getSyncFlags, isBacklogActive } from './backlog.std.ts';

const WAIT_MS = 50;

export const syncTaskRemovalMod: Mod = {
  id: 'sync-task-removal',
  async start() {
    const { DataWriter } = await import('../../sql/Client.dom.ts');
    const writer = DataWriter as unknown as Record<string, unknown>;
    if (Reflect.has(writer, 'removeSyncTaskById')) {
      throw new Error(
        'sync: DataWriter.removeSyncTaskById zaten istemci tarafında'
      );
    }
    const ipcInvoke = window.IPC?.sqlChannels?.ipcInvoke;
    if (typeof ipcInvoke !== 'function') {
      throw new Error('sync: window.IPC.sqlChannels.ipcInvoke yok');
    }

    const batcher = createWaitBatcher<string>({
      name: 'mods.sync.removeSyncTasks',
      wait: WAIT_MS,
      maxSize: 100,
      processBatch: async ids => {
        await DataWriter.removeSyncTasks(ids);
      },
    });

    const removeSyncTaskById = async (id: string): Promise<void> => {
      if (getSyncFlags().batchTaskRemoval && isBacklogActive()) {
        await batcher.add(id);
        return;
      }
      await ipcInvoke('write', 'removeSyncTaskById', [id]);
    };
    // Proxy'de set tuzağı yok: değer hedef nesneye yazılır.
    writer.removeSyncTaskById = removeSyncTaskById;
  },
};
