// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Mesajlar" bölümünün gerçek uygulamada çalıştığını doğrular. Ekran
// görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import { Emoji } from '../../../axo/emoji.std.ts';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
  sendReaction,
  sendTextMessage,
  typeIntoInput,
  waitForEnabledComposer,
} from '../../helpers.node.ts';

describe('mods/messages', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('mesajlar bölümü: eşik, kopyala, kod, tepki, sayaç, caps, konfeti', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `messages-${name}.png`) });
      }
    };

    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    const openSection = async (title: string) => {
      if (!(await drawer.isVisible())) {
        await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
      }
      await drawer.getByRole('button', { name: title }).click();
      return page.getByRole('dialog', { name: title });
    };
    const dialogs = page.getByRole('dialog');
    const closeAll = async () => {
      // oxlint-disable-next-line no-await-in-loop -- sırayla kapatma bilinçli
      for (let i = 0; i < 5 && (await dialogs.count()) > 0; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- sırayla kapatma bilinçli
        await page.keyboard.press('Escape');
        // oxlint-disable-next-line no-await-in-loop -- animasyon bitsin
        await new Promise(resolve => setTimeout(resolve, 400));
      }
      assert.equal(await dialogs.count(), 0, 'diyaloglar kapanmadı');
    };

    // ``` blokları devtools grubundan gelir; renklendirme onun üstüne çalışır.
    const dev = await openSection('Geliştirici');
    await dev.getByRole('switch', { name: 'Geliştirici modu' }).click();
    await dev.getByRole('switch', { name: 'Kod blokları' }).click();
    await page.locator('body.mods-code-blocks').waitFor();
    await closeAll();

    const section = await openSection('Mesajlar');
    const names = [
      'Uzun mesaj eşiğini değiştir',
      'Telefon ve e-posta kopyalama',
      'Kod renklendirme',
      'Tepki verenleri göster',
      'Karakter ve kelime sayacı',
      'Caps Lock uyarısı',
      'Gönderimde konfeti',
    ];
    for (const name of names) {
      const toggle = section.getByRole('switch', { name });
      // oxlint-disable-next-line no-await-in-loop -- sırayla tıklama bilinçli
      assert.equal(await toggle.getAttribute('aria-checked'), 'false', name);
      // oxlint-disable-next-line no-await-in-loop -- sırayla tıklama bilinçli
      await toggle.click();
    }
    await section.getByLabel(/Kısaltma eşiği/).fill('300');
    await section.getByText('Kısaltma eşiği: 300 karakter').waitFor();
    await shot('1-bolum');
    await closeAll();

    // 27: 300 + 100 tamponu aşan mesaj "Read more" ile kısalır (Signal: 800).
    const long = `Uzun ${'kelime '.repeat(80)}son`;
    await friend.sendText(desktop, long);
    await clickOnConversation(page, friend);
    const longMessage = getTimelineMessageWithText(page, 'Uzun kelime');
    await longMessage.waitFor();
    await longMessage.locator('.MessageBody__read-more').waitFor();

    // 33: numara ve e-posta, yanında kopyala düğmesi; metin aynen kalır.
    const contactText =
      'Numara +90 532 123 45 67 ve posta ali.veli@ornek.com yazdim';
    const contactTimestamp = Date.now();
    await sendTextMessage({
      from: friend,
      to: desktop,
      text: contactText,
      desktop,
      timestamp: contactTimestamp,
    });
    const contactMessage = getTimelineMessageWithText(page, 'yazdim');
    await contactMessage.waitFor();
    const chips = contactMessage.locator('[data-mods-contact]');
    await chips.nth(1).waitFor();
    // Düğme ikonu bir yazı tipi glifi; metin karşılaştırmasında düğmeler hariç.
    assert.deepEqual(
      await chips.evaluateAll(els => els.map(el => el.firstChild?.textContent)),
      ['+90 532 123 45 67', 'ali.veli@ornek.com']
    );
    assert.equal(
      await contactMessage.locator('.module-message__text').evaluate(el => {
        const clone = el.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.ModsContact__Copy').forEach(b => b.remove());
        return clone.textContent;
      }),
      contactText
    );
    await contactMessage
      .getByRole('button', { name: 'Telefon numarasını kopyala' })
      .click();
    await contactMessage.getByRole('button', { name: 'Kopyalandı' }).waitFor();

    // 38: tepki düğmesinin title'ı tepki verenin adı.
    await sendReaction({
      from: friend,
      to: desktop,
      targetAuthor: friend,
      targetMessageTimestamp: contactTimestamp,
      emoji: Emoji.GHOST,
      desktop,
    });
    const reaction = contactMessage.locator(
      '.module-message__reactions__reaction'
    );
    await reaction.waitFor();
    // Profil paylaşılmadığı için başlık, sohbet listesindeki ad (numara) olur.
    const title = await reaction.getAttribute('title');
    assert.isString(title);
    assert.include((await getLeftPane(page).textContent()) ?? '', title ?? '-');

    // 34: kod bloğu renklenir, metin değişmez.
    const code = '```js\nconst x = "a"; // not\n```';
    await friend.sendText(desktop, `${code} tamam`);
    const codeMessage = getTimelineMessageWithText(page, 'tamam');
    await codeMessage.waitFor();
    await codeMessage
      .locator('.ModsCode__keyword', { hasText: 'const' })
      .waitFor();
    assert.equal(
      await codeMessage.locator('.ModsCode__string').textContent(),
      '"a"'
    );
    assert.equal(
      (await codeMessage.locator('[data-monospace]').allInnerTexts())
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
      '```js const x = "a"; // not ```'
    );
    await shot('2-zaman-cizelgesi');

    // 61, 62: sayaç ve Caps Lock uyarısı.
    const input = await waitForEnabledComposer(page);
    await typeIntoInput(input, 'Merhaba dünya', '');
    const status = page.locator('.ModsComposerStatus');
    await status.getByText('13 karakter · 2 kelime').waitFor();
    // Playwright Caps Lock durumunu taklit edemiyor; tarayıcının kendi
    // KeyboardEvent alanıyla olay gönderilir.
    await input.evaluate(el => {
      const view = el.ownerDocument.defaultView;
      if (!view) {
        throw new Error('pencere yok');
      }
      el.dispatchEvent(
        new view.KeyboardEvent('keyup', {
          key: 'a',
          bubbles: true,
          modifierCapsLock: true,
        })
      );
    });
    await status.getByText('Caps Lock açık').waitFor();
    await shot('3-composer');

    // 246: test ortamı prefers-reduced-motion: reduce kullanır; o zaman konfeti yok.
    const confetti = page.locator('#mods-confetti');
    await input.press('Enter');
    await status.getByText('karakter').waitFor({ state: 'hidden' });
    await new Promise(resolve => setTimeout(resolve, 600));
    assert.equal(await confetti.count(), 0, 'azaltılmış harekette konfeti');

    // Hareket serbestken gönderimde yerel tuval eklenir, sonra kendiliğinden kalkar.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await typeIntoInput(input, 'ikinci', '');
    await input.press('Enter');
    await confetti.waitFor({ state: 'attached' });
    await shot('4-konfeti');
    await confetti.waitFor({ state: 'detached' });
  });
});
