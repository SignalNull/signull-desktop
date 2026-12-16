// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate içi tarayıcıda çalışır (document, window)

// Güvenlik bölümü ve kilit ekranı gerçek uygulamada. Ekran görüntüsü için:
// MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const PASSWORD = 'cok-gizli-123';
const SECRET_TEXT = 'Bu mesaj kilitliyken görünmemeli';

describe('mods/security', function (this: Mocha.Suite) {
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

  it('kilit ekranı içeriği örter, odağı tutar, parolayla açılır; bakım araçları çalışır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `security-${name}.png`) });
      }
    };

    await friend.sendText(desktop, SECRET_TEXT);
    await clickOnConversation(page, friend);
    const secret = getTimelineMessageWithText(page, SECRET_TEXT);
    await secret.waitFor();

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Güvenlik ve depolama' }).click();
    const section = page.getByRole('dialog', { name: 'Güvenlik ve depolama' });
    await section.waitFor();
    await shot('0-section');

    // Ağ paneli websocket durumunu gösterir.
    await section.getByText('Kimlikli websocket').waitFor();
    await section
      .getByText(/^Bağlı/)
      .first()
      .waitFor();

    // Not: bölüm diyaloğu yan panelin overlay'inin altında kalıyor (çekirdek
    // ModsDrawer z-index sorunu), fare tıklaması overlay'e gidiyor; klavyeyle bas.
    // DB bakımı ve depolama (Server.node.ts kancası üzerinden SQL).
    await section
      .getByRole('button', { name: 'Bütünlük denetimi' })
      .press('Enter');
    await section.getByText('Bütünlük denetimi: sorun bulunmadı.').waitFor();
    await section
      .getByRole('button', { name: 'Sıkıştır (VACUUM)' })
      .press('Enter');
    await section.getByText(/^VACUUM tamam:/).waitFor();
    await section
      .getByRole('button', { name: 'Sohbetlere göre hesapla' })
      .press('Enter');
    await section.getByText(/^İndirilmiş ekler toplamı:/).waitFor();
    await section
      .getByRole('button', { name: 'Önizle ve temizle' })
      .press('Enter');
    await section.getByText(/silinecek yerel ek yok/).waitFor();

    // Kilidi etkinleştir.
    await section.getByLabel('Parola (en az 6 karakter)').fill(PASSWORD);
    await section.getByLabel('Parola tekrar').fill(PASSWORD);
    await section
      .getByRole('button', { name: 'Kilidi etkinleştir' })
      .press('Enter');
    await section.getByText('Uygulama kilidi açıldı').waitFor();
    await shot('1-section');

    await section.getByRole('button', { name: 'Şimdi kilitle' }).press('Enter');
    const lock = page.getByRole('dialog', { name: 'Signal kilitli' });
    await lock.waitFor();
    await shot('2-locked');

    // İçerik örtülü ve etkileşimsiz: kilit ekranı dışındaki her öğe inert.
    const outside = await page.evaluate(() =>
      Array.from(document.body.children)
        .filter(el => el.id !== 'ModsLockScreen')
        .map(el => el.hasAttribute('inert'))
    );
    assert.isAbove(outside.length, 0);
    assert.isTrue(outside.every(Boolean), 'kilit dışı öğeler inert olmalı');
    const topElement = await page.evaluate(() => {
      const el = document.elementFromPoint(
        window.innerWidth / 2,
        window.innerHeight / 2
      );
      return el?.closest('#ModsLockScreen') != null
        ? 'kilit'
        : `${el?.tagName}.${el?.className}`;
    });
    assert.strictEqual(
      topElement,
      'kilit',
      'ekranın ortası kilit ekranı olmalı'
    );

    // Klavyeyle içeriğe geçilemez.
    for (let i = 0; i < 8; i += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await page.keyboard.press('Tab');
      // oxlint-disable-next-line no-await-in-loop
      const inside = await page.evaluate(
        () =>
          document.activeElement?.closest('#ModsLockScreen') != null ||
          document.activeElement === document.body
      );
      assert.isTrue(inside, `Tab ${i + 1}: odak kilit ekranından çıktı`);
    }

    // Yanlış parola reddedilir.
    const input = lock.getByLabel('Parola');
    await input.fill('yanlis-parola');
    await input.press('Enter');
    await lock.getByText('Parola yanlış').waitFor();
    assert.isTrue(await lock.isVisible());
    await shot('3-wrong');

    // Doğru parola kilidi açar, içerik geri gelir.
    await input.fill(PASSWORD);
    await input.press('Enter');
    await lock.waitFor({ state: 'hidden' });
    const stillInert = await page.evaluate(
      () => document.querySelectorAll('body > [inert]').length
    );
    assert.strictEqual(stillInert, 0);

    // Kilidi kaldır (mevcut parola ile).
    await section.getByLabel('Mevcut parola').fill(PASSWORD);
    await section.getByRole('button', { name: 'Kilidi kaldır' }).press('Enter');
    await section.getByText('Uygulama kilidi kaldırıldı').waitFor();

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await secret.waitFor();
    await shot('4-unlocked');
  });
});
