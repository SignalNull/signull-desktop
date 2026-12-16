// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 74 (son etkinlik) ve 83 (herkesten silinen mesajın yerel kopyası) gerçek
// uygulamada. Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { assert } from 'chai';
import { EMPTY_DATA_MESSAGE, Proto, ReceiptType } from '@signalapp/mock-server';
import type { PrimaryDevice } from '@signalapp/mock-server';
import type { Page } from 'playwright';

import * as durations from '../../../util/durations/index.std.ts';
import { toNumber } from '../../../util/toNumber.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimeline,
  getTimelineMessageWithText,
  sendComposerMessage,
  sendTextMessage,
} from '../../helpers.node.ts';

describe('mods/privacy', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;
  let page: Page;
  let friend: PrimaryDevice;

  const shot = async (name: string) => {
    const dir = process.env.MODS_SCREENSHOT_DIR;
    if (dir) {
      await page.screenshot({ path: join(dir, `privacy-${name}.png`) });
    }
  };

  async function setSwitch(label: string, on: boolean): Promise<void> {
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Gizlilik', exact: true }).click();
    const section = page.getByRole('dialog', { name: 'Gizlilik', exact: true });
    const toggle = section.getByLabel(label);
    if ((await toggle.getAttribute('aria-checked')) !== String(on)) {
      // Çekirdek panelin örtüsü (ModsDrawer__Overlay) bölüm penceresinin
      // üstünde kalıp fare tıklamasını yutuyor; klavyeyle etkileşiyoruz.
      await toggle.press('Space');
    }
    await shot(`section-${label.slice(0, 12)}-${on}`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
  }

  async function friendDeletes(targetTimestamp: number): Promise<void> {
    const timestamp = Date.now();
    await friend.sendRaw(
      bootstrap.desktop,
      {
        content: {
          dataMessage: {
            ...EMPTY_DATA_MESSAGE,
            timestamp: BigInt(timestamp),
            delete: { targetSentTimestamp: BigInt(targetTimestamp) },
          },
        },
        pniSignatureMessage: null,
        senderKeyDistributionMessage: null,
      },
      { timestamp }
    );
  }

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    app = await bootstrap.link();
    page = await app.getWindow();
    [friend] = bootstrap.contacts as [PrimaryDevice];
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('herkesten silinen mesajın yerel kopyası: açıkken görünür, kapalıyken Signal davranışı', async () => {
    const { desktop } = bootstrap;
    const deletedLabel = page
      .locator('.module-message__text--delete-for-everyone')
      .getByText('Karşı taraf bu mesajı sildi');

    // Kapalı (varsayılan): Signal metni siler.
    const offTs = Date.now();
    await sendTextMessage({
      from: friend,
      to: desktop,
      text: 'kapalıyken gönderildi',
      desktop,
      timestamp: offTs,
    });
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'kapalıyken gönderildi').waitFor();
    await friendDeletes(offTs);
    await getTimelineMessageWithText(page, 'kapalıyken gönderildi').waitFor({
      state: 'detached',
    });
    assert.strictEqual(await deletedLabel.count(), 0);

    // Açık: orijinal metin etiketle yerinde görünür.
    await setSwitch('Herkesten silinen mesajların kopyası', true);
    const onTs = Date.now();
    await sendTextMessage({
      from: friend,
      to: desktop,
      text: 'bunu sileceğim',
      desktop,
      timestamp: onTs,
    });
    await getTimelineMessageWithText(page, 'bunu sileceğim').waitFor();
    await friendDeletes(onTs);
    await deletedLabel.waitFor();
    await getTimeline(page)
      .locator('.ModsDeletedCopy__Body', { hasText: 'bunu sileceğim' })
      .waitFor();
    assert.strictEqual(await deletedLabel.count(), 1);
    await shot('deleted-copy');

    // Bölümden tümünü sil: kopya kaybolur, Signal'in normal görünümü kalır.
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    await page
      .getByRole('dialog', { name: 'Hesaplar ve modlar' })
      .getByRole('button', { name: 'Gizlilik', exact: true })
      .click();
    await page
      .getByRole('dialog', { name: 'Gizlilik', exact: true })
      .getByRole('button', { name: 'Saklanan kopyaların tümünü sil' })
      .press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await deletedLabel.waitFor({ state: 'detached' });
  });

  it('son etkinlik: mesaj, yazıyor ve teslim bilgisi başlıkta ve bölümde', async () => {
    const { desktop } = bootstrap;
    const header = page.locator('.ModsLastActivity');

    await friend.sendText(desktop, 'merhaba');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'merhaba').waitFor();
    // Kapalıyken başlıkta bir şey yok.
    assert.strictEqual(await header.count(), 0);

    await setSwitch('Son etkinlik (bu cihazın gördüğü)', true);

    await friend.sendText(desktop, 'ikinci mesaj');
    await getTimelineMessageWithText(page, 'ikinci mesaj').waitFor();
    await page
      .locator('.ModsLastActivity', { hasText: 'mesaj gönderdi' })
      .waitFor();

    // Mock telefon "yazıyor göstergesi" ayarını kapalı eşitler; Signal o
    // durumda gelen göstergeyi yok sayar. Telefondan açık yapılandırma gönder.
    await bootstrap.phone.sendRaw(
      desktop,
      {
        content: {
          syncMessage: {
            content: {
              configuration: {
                readReceipts: true,
                unidentifiedDeliveryIndicators: false,
                typingIndicators: true,
                linkPreviews: false,
              },
            },
            read: null,
            stickerPackOperation: null,
            viewed: null,
            padding: null,
          },
        },
        pniSignatureMessage: null,
        senderKeyDistributionMessage: null,
      },
      { timestamp: Date.now() }
    );

    await friend.sendRaw(
      desktop,
      {
        content: {
          typingMessage: {
            timestamp: BigInt(Date.now()),
            action: Proto.TypingMessage.Action.STARTED,
            groupId: null,
          },
        },
        pniSignatureMessage: null,
        senderKeyDistributionMessage: null,
      },
      { timestamp: Date.now() }
    );
    await page.locator('.ModsLastActivity', { hasText: 'yazıyordu' }).waitFor();
    assert.include(await header.innerText(), 'Son etkinlik: az önce');
    await shot('header-typing');

    await sendComposerMessage(page, 'aldın mı?');
    const { dataMessage } = await friend.waitForMessage();
    await friend.sendReceipt(desktop, {
      type: ReceiptType.Delivery,
      messageTimestamps: [toNumber(dataMessage.timestamp ?? 0n)],
      timestamp: Date.now(),
    });
    await page
      .locator('.ModsLastActivity', { hasText: 'mesajını aldı' })
      .waitFor();

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    await page
      .getByRole('dialog', { name: 'Hesaplar ve modlar' })
      .getByRole('button', { name: 'Gizlilik', exact: true })
      .click();
    const history = page
      .getByRole('dialog', { name: 'Gizlilik', exact: true })
      .getByRole('list', { name: 'Son etkinlik geçmişi' });
    await history.getByText('yazıyordu').waitFor();
    const text = await history.innerText();
    assert.include(text, 'mesajını aldı');
    assert.include(text, 'mesaj gönderdi');
    await shot('section-history');
  });
});
