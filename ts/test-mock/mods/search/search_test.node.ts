// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Gelişmiş arama bölümü ve sohbet içinde bul (52-57) gerçek uygulamada.
// Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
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

describe('mods/search', function (this: Mocha.Suite) {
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

  it('gelişmiş arama, bağlam, kayıt, mesaja git ve Ctrl+F', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `search-${name}.png`) });
      }
    };

    await friend.sendText(desktop, 'Merhaba, nasılsın?');
    await friend.sendText(desktop, 'Fatura numarası 2026-0042 ekte');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(
      page,
      'Fatura numarası 2026-0042 ekte'
    ).waitFor();
    await sendComposerMessage(page, 'Teşekkürler, ödedim');

    // Yan panel -> Gelişmiş arama
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Gelişmiş arama' }).click();
    const section = page.getByRole('dialog', { name: 'Gelişmiş arama' });

    // Not: çekirdek ModsDrawer__Overlay (z-index 1000) bölüm diyaloğunun
    // üstünde kalıyor ve fare tıklamalarını yutuyor; bu yüzden bölüm içinde
    // klavyeyle (Enter/Space) etkileşiyoruz.

    // 52 + 53: metin ön filtresi + regex + gönderen
    await section.getByLabel('Metin').fill('fatura');
    await section.getByLabel('Regex').fill('\\d{4}-\\d{4}');
    await section.getByLabel('Gönderen').selectOption({ label: 'Ben' });
    await section
      .getByRole('button', { name: 'Ara', exact: true })
      .press('Enter');
    await section.getByText('0 sonuç').waitFor();

    await section.getByLabel('Gönderen').selectOption({ label: 'Herkes' });
    await section
      .getByRole('button', { name: 'Ara', exact: true })
      .press('Enter');
    await section.getByText('1 sonuç').waitFor();
    const results = section.getByRole('region', { name: 'Arama sonuçları' });
    await results.getByText('Fatura numarası 2026-0042 ekte').waitFor();

    // Güvensiz regex reddedilir
    await section.getByLabel('Regex').fill('(a+)+');
    await section
      .getByRole('button', { name: 'Ara', exact: true })
      .press('Enter');
    await section.getByRole('alert').waitFor();
    await section.getByLabel('Regex').fill('\\d{4}-\\d{4}');

    // 55: kayıtlı arama
    await section.getByLabel('Arama adı').fill('Faturalar');
    await section
      .getByRole('button', { name: 'Aramayı kaydet' })
      .press('Enter');
    const saved = section.getByRole('list', { name: 'Kayıtlı aramalar' });
    await saved
      .getByRole('button', { name: 'Faturalar', exact: true })
      .waitFor();

    // 54: bağlam
    await results
      .getByRole('button', { name: 'Bağlamı göster' })
      .press('Enter');
    const context = results.getByRole('list', { name: 'Bağlam' });
    await context.getByText('Merhaba, nasılsın?').waitFor();
    await context.getByText('Teşekkürler, ödedim').waitFor();
    await shot('1-results');

    // 57'yi aç
    await section.getByRole('switch').press('Space');

    // Mesaja git: diyaloglar kapanır, sohbet açık kalır
    await results
      .getByRole('button', { name: /Fatura numarası 2026-0042 ekte/ })
      .press('Enter');
    await drawer.waitFor({ state: 'hidden' });
    await section.waitFor({ state: 'hidden' });

    // 57: Ctrl+F, bul ve vurgula
    await page.keyboard.press('Control+f');
    const bar = page.getByRole('search', { name: 'Sohbette bul' });
    await bar.getByLabel('Sohbette ara').fill('fatura');
    // Yük altında yeni mesaj FTS dizinine geç düşebilir; sonuç gelene kadar
    // aramayı tekrarla (en fazla ~30 sn).
    for (let attempt = 0; attempt < 15; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop -- sıralı yeniden deneme
      await bar.getByLabel('Sohbette ara').press('Enter');
      try {
        // oxlint-disable-next-line no-await-in-loop -- sıralı yeniden deneme
        await bar.getByText('1/1').waitFor({ timeout: 2000 });
        break;
      } catch (error) {
        if (attempt === 14) {
          throw error;
        }
      }
    }
    await page.waitForFunction(
      () => (globalThis.CSS.highlights.get('mods-find')?.size ?? 0) > 0
    );
    await shot('2-find-in-chat');
    await bar.getByLabel('Sohbette ara').press('Escape');
    await bar.waitFor({ state: 'hidden' });
    assert.isFalse(
      await page.evaluate(() => globalThis.CSS.highlights.has('mods-find'))
    );
  });
});
