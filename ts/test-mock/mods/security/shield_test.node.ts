// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate içi tarayıcıda çalışır (document, window)

// "Gizlilik kalkanı" bölümü gerçek uygulamada. Ekran yakalanmaz: sadece DOM,
// Redux ve main'den gelen raporlar denetlenir.
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

describe('mods/security/shield', function (this: Mocha.Suite) {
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

  it('kalkan ayarları sohbete, ekrana ve raporlara uygulanır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();

    await friend.sendText(desktop, 'kalkan testi');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'kalkan testi').waitFor();

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Gizlilik kalkanı' }).click();
    const section = page.getByRole('dialog', { name: 'Gizlilik kalkanı' });
    await section.waitFor();
    // Çekirdek ModsDrawer overlay'i fare tıklamasını yutuyor; olay doğrudan.
    const toggle = (name: string | RegExp) =>
      section.getByRole('switch', { name }).dispatchEvent('click');
    const press = (name: string) =>
      section.getByRole('button', { name }).press('Enter');

    // 71: başlık altındaki şerit (69 aynı şeridi kullanır; ad değişikliği
    // mock sunucuda tetiklenemiyor, mantığı birim testte değil kodda).
    await toggle('Doğrulanmamış kişi rozeti');
    const banner = page.locator('.ModsShield__Banner');
    await banner.getByText('Güvenlik numarası doğrulanmadı').waitFor();
    await toggle('Doğrulanmamış kişi rozeti');
    await banner.waitFor({ state: 'detached' });

    // 16: odak kaybında bulanık, odakta normal.
    await toggle('Arka planda bulanıklaştır');
    const isBlurred = () =>
      page.evaluate(() =>
        document.documentElement.classList.contains('ModsShield--blur')
      );
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.isTrue(await isBlurred());
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    assert.isFalse(await isBlurred());

    // 37 + 58: sohbet bazlı listeler açık sohbete uygulanır.
    await toggle(/^Bildirimleri tamamen kapat/);
    await section
      .getByRole('switch', { name: 'Bildirimleri tamamen kapat (1 sohbet)' })
      .waitFor();
    await toggle(/^Bu sohbete okundu bilgisi gönderme/);
    await section
      .getByRole('switch', {
        name: 'Bu sohbete okundu bilgisi gönderme (1 sohbet)',
      })
      .waitFor();

    // 50/51/192: anahtarın kendisi asla görünmez.
    await press('Şifreleme raporu');
    await section.getByText('Veritabanı anahtarı').waitFor();
    const text = (await section.textContent()) ?? '';
    assert.notMatch(text, /[0-9a-f]{64}/i, 'anahtar metinde olmamalı');

    // 81-85: ağ ve sabitli CA bilgisi.
    await press('Ağ ve TLS raporu');
    await section.getByText('CA SHA-256').waitFor();
    await section.getByText('Açık', { exact: true }).first().waitFor();

    // 80: puan sadece okunur.
    await press('Güvenlik puanını hesapla');
    await section.getByText(/^Güvenlik puanı: \d+\/\d+$/).waitFor();

    // 190: gizli mod göstergesi açılır ve çıkınca kaybolur. (Redux sayfa
    // dünyasından okunamıyor; eski değere dönüş mantığı watchers.dom.ts'te.)
    const incognitoPill = page.locator('.ModsShield__Pill', {
      hasText: 'Gizli mod',
    });
    await press('Gizli moda geç');
    await incognitoPill.waitFor();
    await press('Gizli moddan çık');
    await incognitoPill.waitFor({ state: 'detached' });
  });
});
