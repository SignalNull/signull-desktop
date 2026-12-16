// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Kapalı uygulamaya çok sayıda karışık zarf kuyruklanır; sync modları açıkken
// uygulama açılınca her mesaj, tepki, okundu senkronu ve teslim/okundu bilgisi
// eksiksiz ve sunucu sırasıyla işlenmiş olmalı. İkinci test açılışı ortada
// keser, yeniden açar: yine eksiksiz. Ekran görüntüsü: MODS_SCREENSHOT_DIR.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import createDebug from 'debug';
import { assert } from 'chai';
import type { Page } from 'playwright';

import * as durations from '../../../util/durations/index.std.ts';
import { drop } from '../../../util/drop.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  buildBacklog,
  linkAndSettle,
  prepareBacklogGroup,
  queueBacklog,
} from './backlog.node.ts';
import type { Backlog } from './backlog.node.ts';

const debug = createDebug('mock:test:mods:sync');

const BASELINE = Boolean(process.env.SYNC_TEST_BASELINE);

const ALL_SYNC_MODS = {
  'sync.coalesce-ui': true,
  'sync.batch-logs': true,
  'sync.batch-task-removal': true,
  'sync.progress': true,
};

type DbMessage = Readonly<{
  body?: string;
  type: string;
  received_at: number;
  conversationId: string;
  readStatus?: number;
  reactions?: ReadonlyArray<{ emoji?: string }>;
  sendStateByConversationId?: Record<string, { status: string }>;
}>;

async function readMessages(
  page: Page,
  timestamps: ReadonlyArray<number>
): Promise<Array<ReadonlyArray<DbMessage>>> {
  return page.evaluate(async list => {
    const ci = (
      globalThis as unknown as {
        SignalCI: {
          getMessagesInDBBySentAt(t: number): Promise<ReadonlyArray<DbMessage>>;
        };
      }
    ).SignalCI;
    const out = new Array<ReadonlyArray<DbMessage>>();
    for (const t of list) {
      // oxlint-disable-next-line no-await-in-loop
      const rows = await ci.getMessagesInDBBySentAt(t);
      out.push(
        rows.map(m => ({
          body: m.body,
          type: m.type,
          received_at: m.received_at,
          conversationId: m.conversationId,
          readStatus: m.readStatus,
          reactions: m.reactions?.map(r => ({ emoji: r.emoji })),
          sendStateByConversationId: m.sendStateByConversationId,
        }))
      );
    }
    return out;
  }, timestamps);
}

async function waitForLoaded(app: App): Promise<void> {
  const page = await app.getWindow();
  await page.evaluate(
    `window.SignalCI.waitForEvent('app-loaded', { timeout: ${4 * durations.MINUTE} })`
  );
}

async function assertBacklogComplete(
  page: Page,
  backlog: Backlog
): Promise<void> {
  const all = [...backlog.incoming, ...backlog.group, ...backlog.outgoing].sort(
    (a, b) => a.index - b.index
  );
  const rows = await readMessages(
    page,
    all.map(m => m.timestamp)
  );
  const byTimestamp = new Map(all.map((m, i) => [m.timestamp, rows[i]]));

  let lastReceivedAt = -Infinity;
  for (const [i, expected] of all.entries()) {
    const found = (rows[i] ?? []).filter(m => m.body === expected.body);
    assert.lengthOf(found, 1, `mesaj tam bir kez olmalı: ${expected.body}`);
    const [message] = found as [DbMessage];
    assert.isAbove(
      message.received_at,
      lastReceivedAt,
      `sunucu sırası korunmalı: ${expected.body}`
    );
    lastReceivedAt = message.received_at;
  }

  for (const expected of backlog.incoming) {
    const [message] = (byTimestamp.get(expected.timestamp) ?? []).filter(
      m => m.body === expected.body
    ) as [DbMessage];
    assert.strictEqual(message.type, 'incoming');
    if (expected.reacted) {
      assert.isTrue(
        message.reactions?.some(r => r.emoji === '👍'),
        `tepki işlenmeli: ${expected.body}`
      );
    }
    if (expected.readSynced) {
      assert.strictEqual(
        message.readStatus,
        0, // ReadStatus.Read
        `okundu senkronu işlenmeli: ${expected.body}`
      );
    }
  }

  const groupConversationIds = new Set(
    backlog.group.map(
      g =>
        (byTimestamp.get(g.timestamp) ?? []).find(m => m.body === g.body)
          ?.conversationId
    )
  );
  assert.strictEqual(groupConversationIds.size, 1, 'grup mesajları tek grupta');

  // Giden (senkron) mesajlar: yukarıda tam bir kez ve sırayla var. Teslim ve
  // okundu bilgilerinin sonucunu burada doğrulamıyoruz: bu mock kurulumunda
  // Signal'in kendisi de (SYNC_TEST_BASELINE=1, modlar kapalı) bunları
  // uygulamıyor ("No message for receipt": hedef sohbet kimliği eşleşmiyor;
  // okundu bilgisi ayarı kapalı). Modlar alındı bilgisi işlemeye dokunmaz;
  // benchmark her koşuda bu log sayılarını baseline ile karşılaştırır.
  for (const expected of backlog.outgoing) {
    const [message] = (byTimestamp.get(expected.timestamp) ?? []).filter(
      m => m.body === expected.body
    ) as [DbMessage];
    assert.strictEqual(message.type, 'outgoing');
  }
}

// app-loaded ilk 'empty'de gelir; sunucu kuyruğun kalanını hemen ardından
// gönderebilir. Nihai tutarlılığı bekle (en çok 90 sn), son hatayı göster.
async function eventuallyComplete(page: Page, backlog: Backlog): Promise<void> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop
      await assertBacklogComplete(page, backlog);
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
      debug('henüz tamam değil: %s', (error as Error).message.slice(0, 200));
    }
    // oxlint-disable-next-line no-await-in-loop
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

describe('mods/sync', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 8);

  let bootstrap: Bootstrap;
  let app: App | undefined;
  let backlog: Backlog;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    const group = await prepareBacklogGroup(bootstrap);
    debug('await linkAndSettle(bootstrap);');
    await linkAndSettle(bootstrap);
    await writeFile(
      join(dirname(bootstrap.ephemeralConfigPath), 'mods.json'),
      // SYNC_TEST_BASELINE=1: aynı testi modlar kapalıyken (Signal davranışı) koş.
      JSON.stringify(
        BASELINE
          ? {
              'sync.coalesce-ui': false,
              'sync.batch-logs': false,
              'sync.batch-task-removal': false,
              'sync.progress': false,
            }
          : ALL_SYNC_MODS
      )
    );
    debug('backlog = await buildBacklog(bootstrap, ');
    backlog = await buildBacklog(bootstrap, group, 1000);
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app?.close();
    await bootstrap.teardown();
  });

  it('kuyruktaki her şey eksiksiz ve sırayla işlenir', async () => {
    // Teslim sözü uygulama kapanınca hiç çözülmeyebilir; tamlığı DB'den yokla.
    drop(queueBacklog(bootstrap, backlog));
    debug('app = await bootstrap.startApp();');
    app = await bootstrap.startApp();
    const page = await app.getWindow();

    // İlerleme göstergesi backlog sürerken görünür, bitince kaybolur.
    const progress = page.locator('.SyncMods__Progress');
    if (!BASELINE) {
      await progress.waitFor({ timeout: 60_000 });
    }
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    if (shotDir) {
      await page.screenshot({ path: join(shotDir, 'sync-1-progress.png') });
    }

    debug('await waitForLoaded(app);');
    await waitForLoaded(app);
    debug("await progress.waitFor({ state: 'detache");
    await progress.waitFor({ state: 'detached' });
    debug('await assertBacklogComplete(page, backlo');
    await eventuallyComplete(page, backlog);

    // Yan paneldeki "Senkronizasyon" bölümü son açılışı gösterir.
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Senkronizasyon' }).click();
    const section = page.getByRole('dialog', { name: 'Senkronizasyon' });
    const stats = section.getByLabel('Son açılış');
    await stats.waitFor();
    const text = (await stats.textContent()) ?? '';
    const count = Number(
      /Bekleyen zarf([\d.]+)/.exec(text)?.[1]?.replace(/\./g, '')
    );
    assert.isAtLeast(count, backlog.envelopes.length, text);
    assert.strictEqual(
      await section
        .getByRole('switch', { name: /güncellemelerini birleştir/ })
        .isChecked(),
      !BASELINE
    );
    if (shotDir) {
      await page.screenshot({ path: join(shotDir, 'sync-2-section.png') });
    }
  });

  it('açılış ortada kesilse de hiçbir şey kaybolmaz', async () => {
    // Teslim sözü uygulama kapanınca hiç çözülmeyebilir; tamlığı DB'den yokla.
    drop(queueBacklog(bootstrap, backlog));
    debug('app = await bootstrap.startApp();');
    app = await bootstrap.startApp();
    let page = await app.getWindow();

    // Bir kısmı işlenince kapat (ilk gelen metnin 100. sırası).
    const probe = backlog.incoming[100];
    assert.isDefined(probe);
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const [rows] = await readMessages(page, [probe?.timestamp ?? 0]);
      if ((rows ?? []).length > 0) {
        break;
      }
      // oxlint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const loadedEarly = await page.evaluate(
      `window.SignalCI.getPendingEventCount('app-loaded')`
    );
    assert.strictEqual(loadedEarly, 0, 'backlog bitmeden kesilmeli');
    debug('await app.close();');
    await app.close();

    debug('app = await bootstrap.startApp();');
    app = await bootstrap.startApp();
    page = await app.getWindow();
    debug('await waitForLoaded(app);');
    await waitForLoaded(app);
    debug('await assertBacklogComplete(page, backlo');
    await eventuallyComplete(page, backlog);
  });
});
