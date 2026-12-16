// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Tema mağazası, AMOLED ve canlı düzenleyicinin gerçek uygulamada çalıştığını
// doğrular. Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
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

describe('mods/theme', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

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

  it('mağazadan AMOLED uygulanır, düzenleyici canlı önizler ve kaydeder', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `theme-${name}.png`) });
      }
    };
    const themeCss = () =>
      page.evaluate(
        // oxlint-disable-next-line no-undef
        () => document.getElementById('signal-mods-theme')?.textContent ?? ''
      );
    const outgoingBg = () =>
      page
        .locator('.module-message__container--outgoing')
        .last()
        // oxlint-disable-next-line no-undef
        .evaluate(el => getComputedStyle(el).backgroundColor);

    await friend.sendText(desktop, 'Gece modu nasıl?');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'Gece modu nasıl?').waitFor();
    await sendComposerMessage(page, 'Simsiyah oldu');

    const openSection = async () => {
      await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
      const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
      await drawer.getByRole('button', { name: 'Görünüm ve tema' }).click();
      const section = page.getByRole('dialog', { name: 'Görünüm ve tema' });
      await section.waitFor();
      return section;
    };
    const closeSection = async (
      section: Awaited<ReturnType<typeof openSection>>
    ) => {
      await page.keyboard.press('Escape');
      await section.waitFor({ state: 'hidden' });
    };

    // 1) Mağaza: kartlar ve AMOLED
    let section = await openSection();
    const store = section.getByRole('group', { name: 'Mağaza' });
    await Promise.all(
      ['Signal varsayılanı', 'Telegram Blue', 'Sepya'].map(name =>
        store.getByRole('button', { name }).first().waitFor()
      )
    );
    const amoled = store.getByRole('button', { name: /^AMOLED Siyah/ });
    await amoled.click();
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme')
        ?.textContent?.includes('AMOLED Siyah')
    );
    // Kart işareti tema listesi yenilenince gelir; CSS'ten biraz sonra olabilir.
    await store
      .getByRole('button', { name: /^AMOLED Siyah/, pressed: true })
      .waitFor();
    await shot('1-store');
    await closeSection(section);

    const surface = await page.evaluate(() =>
      // oxlint-disable-next-line no-undef
      getComputedStyle(document.body)
        .getPropertyValue('--axo-color-surface-primary')
        .trim()
    );
    assert.strictEqual(surface, '#000000');
    assert.strictEqual(await outgoingBg(), 'rgb(27, 58, 102)');
    await shot('2-amoled');

    // 2) Düzenleyici: canlı önizleme ve kaydetme
    section = await openSection();
    await section.getByRole('button', { name: 'Düzenle', exact: true }).click();
    const editor = section.getByRole('group', { name: 'Tema düzenleyici' });
    await editor.getByLabel('Tema adı').fill('Kırmızı Gece');
    await editor.getByLabel('Giden balon', { exact: true }).fill('#ff0000');
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme-preview')
        ?.textContent?.includes('#ff0000')
    );
    assert.strictEqual(await outgoingBg(), 'rgb(255, 0, 0)');
    await shot('3-editor');

    await editor.getByRole('button', { name: 'Kaydet ve uygula' }).click();
    const saved = section
      .getByRole('group', { name: 'Mağaza' })
      .getByRole('button', { name: /^Kırmızı Gece/ });
    await saved.waitFor();
    assert.strictEqual(await saved.getAttribute('aria-pressed'), 'true');
    assert.include(await themeCss(), 'Kırmızı Gece');
    assert.include(await themeCss(), '#ff0000');
    await shot('4-saved');
    await closeSection(section);

    // Önizleme stili kapanınca kalkar; kaydedilen tema kalıcı olarak uygulanır.
    assert.strictEqual(
      await page.locator('#signal-mods-theme-preview').count(),
      0
    );
    assert.strictEqual(await outgoingBg(), 'rgb(255, 0, 0)');
  });
});
