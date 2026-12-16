// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Mod yan panelinin gerçek uygulamada çalıştığını doğrular. Ekran görüntüsü
// için: MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../util/durations/index.std.ts';
import { Bootstrap } from '../bootstrap.node.ts';
import type { App } from '../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
  sendComposerMessage,
} from '../helpers.node.ts';

describe('mods/drawer', function (this: Mocha.Suite) {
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

  it('yan panel açılır, hesabı ve tema bölümünü gösterir', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `${name}.png`) });
      }
    };

    await friend.sendText(desktop, 'Selam, tema nasıl görünüyor?');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(
      page,
      'Selam, tema nasıl görünüyor?'
    ).waitFor();
    await sendComposerMessage(page, 'Telegram gibi oldu');

    const navButton = page.getByRole('button', { name: 'Hesaplar ve modlar' });
    await navButton.click();

    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.waitFor();
    const accounts = drawer.getByRole('list', { name: 'Hesaplar' });
    await accounts.getByRole('button').first().waitFor();
    assert.isAtLeast(await accounts.getByRole('button').count(), 2); // hesap + Hesap Ekle
    await shot('1-drawer');
    const search = drawer.getByRole('searchbox', { name: 'Mod ara' });
    await search.fill('tema');
    assert.isFalse(await accounts.isVisible());
    await search.fill('qwertyxx');
    await drawer.getByRole('status').waitFor();
    await search.fill('');

    await drawer.getByRole('button', { name: 'Görünüm ve tema' }).click();
    const section = page.getByRole('dialog', { name: 'Görünüm ve tema' });
    // trial: gerçek fare tıklamasının hedefe ulaştığını (üstte katman yok) doğrular
    await section.getByLabel('Tema', { exact: true }).click({ trial: true });
    await section
      .getByLabel('Tema', { exact: true })
      .selectOption('telegram-blue');
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme')
        ?.textContent?.includes('Telegram Blue')
    );
    await shot('2-theme-section');
    await drawer.waitFor({ state: 'hidden' });
    await page.keyboard.press('Escape');
    await section.waitFor({ state: 'hidden' });
    await navButton.click();
    await drawer.getByRole('button', { name: 'Görünüm', exact: true }).click();
    const appearance = page.getByRole('dialog', {
      name: 'Görünüm',
      exact: true,
    });
    await appearance.waitFor();
    assert.equal(
      Math.round((await appearance.boundingBox())?.width ?? 0),
      await page.locator('body').evaluate(el => el.clientWidth)
    );
    await shot('4-appearance');
    await appearance.getByRole('searchbox').fill('navigasyon');
    await appearance
      .getByRole('button', { name: 'Navigasyon ve düzen' })
      .click();
    const layout = page.getByRole('dialog', { name: 'Navigasyon ve düzen' });
    await shot('7-before');
    await layout
      .getByRole('combobox', { name: 'Konum' })
      .selectOption('Alt', { timeout: 4000 });
    await layout.getByRole('button', { name: 'Aramalar yukarı' }).click();
    await shot('6-layout');
    await layout.getByRole('button', { name: 'Uygula', exact: true }).click();
    await layout.getByText('Kaydedildi', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const calls = page.locator('.NavTabs__Item--Calls');
    const chats = page.locator('.NavTabs__Item--Chats');
    await page
      .locator('html[data-layout~="Alt"] .NavTabs__Item--Calls:first-child')
      .waitFor({ timeout: 5000 });
    await shot('8-bottom');
    await chats.dragTo(calls, { timeout: 5000 });
    await page
      .locator('.NavTabs__Item--Chats:first-child')
      .waitFor({ timeout: 5000 });
    await navButton.click();
    await drawer.getByRole('button', { name: 'Navigasyon ve düzen' }).click();
    await layout.getByRole('button', { name: 'Sıfırla', exact: true }).click();
    await layout.getByRole('button', { name: 'Uygula', exact: true }).click();
    await layout.getByText('Kaydedildi', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await navButton.click();
    await drawer.getByRole('button', { name: 'Hesap Ekle' }).click();
    const setup = page.getByRole('dialog', { name: 'Hesap Ekle' });
    await setup.getByRole('button', { name: /QR koduyla bağla/ }).waitFor();
    await setup.getByRole('button', { name: /Yeni hesap oluştur/ }).waitFor();
    await shot('5-account');
    await page.keyboard.press('Escape');

    const outgoingBg = await page
      .locator('.module-message__container--outgoing')
      .last()
      // oxlint-disable-next-line no-undef
      .evaluate(el => getComputedStyle(el).backgroundColor);
    assert.include(['rgb(239, 253, 222)', 'rgb(43, 82, 120)'], outgoingBg);
    const captureModes = async (name: string) => {
      if (!shotDir) return;
      const switchMode = () =>
        page.evaluate(() => {
          // oxlint-disable-next-line no-undef
          const classes = document.body.classList;
          classes.toggle('dark-theme');
          classes.toggle('light-theme');
        });
      await shot(name);
      await switchMode();
      try {
        await shot(name + '-alternate');
      } finally {
        await switchMode();
      }
    };
    await captureModes('3-conversation-telegram');
    for (const [id, name] of [
      ['whatsapp-jade', 'WhatsApp Jade'],
      ['insta-rose', 'Insta Rose'],
      ['sienna', 'Siena'],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await testPalette(id, name);
    }
    async function testPalette(id: string, name: string): Promise<void> {
      await navButton.click();
      await drawer.getByRole('button', { name: 'Görünüm ve tema' }).click();
      await section
        .getByRole('button', { name: new RegExp('^' + name) })
        .click();
      await page.waitForFunction(
        label =>
          // oxlint-disable-next-line no-undef
          document
            .getElementById('signal-mods-theme')
            ?.textContent?.includes(label),
        name
      );
      // Tema değişimi yeniden çizerken odak dialog dışına düşebiliyor; Escape
      // ilk basışta kaybolursa tekrar dene.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop -- sıralı yeniden deneme
        await section.focus();
        // oxlint-disable-next-line no-await-in-loop
        await page.keyboard.press('Escape');
        try {
          // oxlint-disable-next-line no-await-in-loop
          await section.waitFor({ state: 'hidden', timeout: 3000 });
          break;
        } catch (error) {
          if (attempt === 4) {
            throw error;
          }
        }
      }
      await captureModes(id);
    }
  });
});
