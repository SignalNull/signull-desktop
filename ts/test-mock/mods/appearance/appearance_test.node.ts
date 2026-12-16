// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır (getComputedStyle)

// "Görünüm" modlarının gerçek uygulamada çalıştığını doğrular. Ekran görüntüsü
// için: MODS_SCREENSHOT_DIR=<klasör>.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
  sendComposerMessage,
} from '../../helpers.node.ts';

const CAT_PATH = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'fixtures',
  'cat-screenshot.png'
);

describe('mods/appearance', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();

    // Arka plan dosya diyaloğu yerine: seçilmiş gibi userData'ya önceden koy.
    const userData = join(bootstrap.getAbsoluteAttachmentPath(''), '..');
    await mkdir(join(userData, 'mods-appearance'), { recursive: true });
    await copyFile(
      CAT_PATH,
      join(userData, 'mods-appearance', 'background-1.png')
    );
    await writeFile(
      join(userData, 'mods.json'),
      JSON.stringify({
        'appearance.background': true,
        'appearance.background-file': 'background-1.png',
        'appearance.background-blur': 6,
        'appearance.background-dim': 30,
        'appearance.hour-cycle': '24',
        'appearance.relative-time': true,
      })
    );

    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('yan panelden açılan görünüm ayarları uygulanır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `${name}.png`) });
      }
    };

    const now = Date.now();
    await friend.sendText(desktop, 'Dünden kalan mesaj', {
      timestamp: now - 30 * durations.HOUR,
    });
    await friend.sendText(desktop, 'Üç saat önceki mesaj', {
      timestamp: now - 3 * durations.HOUR,
    });
    await friend.sendText(desktop, 'Selam, arka plan nasıl?');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'Selam, arka plan nasıl?').waitFor();
    await sendComposerMessage(page, 'Kedili arka plan güzel');

    // 5. Zaman damgası: 24 saat + göreli (son 24 saat).
    const dateOf = (text: string) =>
      getTimelineMessageWithText(page, text)
        .locator('.module-message__metadata__date')
        .innerText();
    assert.match(await dateOf('Dünden kalan mesaj'), /^\d{1,2}:\d{2}$/);
    const relative = await dateOf('Üç saat önceki mesaj');
    assert.include(relative, '3');
    assert.notInclude(relative, ':');

    // 6. Arka plan: blob: URL ile, CSP'ye takılmadan.
    const bgImage = await page
      .locator('.ConversationView__pane')
      .evaluate(el => getComputedStyle(el, '::before').backgroundImage);
    assert.match(bgImage, /^url\("blob:/);
    await shot('appearance-1-background');

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Görünüm', exact: true }).click();
    // Not: çekirdek ModsDrawer'ın overlay'i bölüm diyaloğunun üstünde kalıyor ve
    // fare tıklamasını yutuyor (bkz. rapor); bu yüzden click olayı doğrudan gönderilir.
    // Çekirdek ModsDrawer overlay'i bölüm diyaloğunun üstünde kalıp fare
    // tıklamasını yutuyor (bkz. rapor); click olayı doğrudan gönderilir.
    const section = page.getByRole('dialog', { name: 'Görünüm', exact: true });

    await section
      .getByRole('switch', { name: 'Özel yazı tipi' })
      .dispatchEvent('click');
    await section.getByLabel('Aile').selectOption('georgia');
    await section
      .getByRole('switch', { name: 'Özel okundu tiki' })
      .dispatchEvent('click');
    await section.getByLabel('Şekil').selectOption('dots');
    await section.getByLabel('“Yazıyor…” animasyonu').selectOption('wave');
    await section
      .getByRole('switch', { name: 'Sıfır animasyon' })
      .dispatchEvent('click');
    await section
      .getByRole('switch', { name: 'Mesaj hover efektlerini kapat' })
      .dispatchEvent('click');
    await section
      .getByRole('button', { name: 'Açık sohbeti ekle' })
      .dispatchEvent('click');
    await section
      .getByRole('switch', { name: 'Seçili sohbetleri bulanıklaştır' })
      .dispatchEvent('click');
    await section
      .getByRole('list', { name: 'Bulanık sohbetler' })
      .getByRole('listitem')
      .waitFor();
    await shot('appearance-2-section');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    const html = page.locator('html');
    assert.strictEqual(await html.getAttribute('data-mods-ticks'), 'dots');
    assert.strictEqual(await html.getAttribute('data-mods-typing'), 'wave');
    assert.isNotNull(await html.getAttribute('data-mods-no-anim'));
    assert.isNotNull(await html.getAttribute('data-mods-no-hover'));
    assert.isNotNull(await html.getAttribute('data-mods-shoulder-open'));

    // 2. Yazı tipi.
    const text = getTimelineMessageWithText(page, 'Selam, arka plan nasıl?');
    const fontFamily = await text
      .locator('.module-message__text')
      .evaluate(el => getComputedStyle(el).fontFamily);
    assert.include(fontFamily, 'Georgia');

    // 71. Omuz sörfü: mesaj ve sohbet listesi önizlemesi bulanık.
    // Fare mesajın üstündeyse bulanıklık açılır; imleci uzaklaştırıp bekle.
    await page.mouse.move(1, 1);
    const container = text.locator('.module-message__container');
    let filter = '';
    for (
      let attempt = 0;
      attempt < 25 && !filter.includes('blur');
      attempt += 1
    ) {
      // oxlint-disable-next-line no-await-in-loop -- sıralı yoklama
      filter = await container.evaluate(el => getComputedStyle(el).filter);
      if (!filter.includes('blur')) {
        // oxlint-disable-next-line no-await-in-loop
        await page.waitForTimeout(200);
      }
    }
    assert.include(filter, 'blur');
    await shot('appearance-3-shoulder');

    // 16. Hover kapalı: üstüne gelince düğmeler görünmez.
    await text.hover();
    const buttonsOpacity = await text
      .locator('.module-message__buttons')
      .evaluate(el => getComputedStyle(el).opacity);
    assert.strictEqual(buttonsOpacity, '0');
    await shot('appearance-4-hover');

    // 10. Okundu tiki "dots": durum ikonu maske yerine nokta gradyanı.
    const outgoing = getTimelineMessageWithText(page, 'Kedili arka plan güzel');
    const status = outgoing.locator(
      '.module-message__metadata__status-icon:is(.module-message__metadata__status-icon--sent, .module-message__metadata__status-icon--delivered, .module-message__metadata__status-icon--read)'
    );
    await outgoing.hover();
    assert.include(
      await status.evaluate(el => getComputedStyle(el).backgroundImage),
      'radial-gradient'
    );
    await shot('appearance-5-ticks');
  });
});
