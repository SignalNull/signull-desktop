// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 'organize' modları (12, 36, 38, 39) gerçek uygulamada. Ekran görüntüsü için:
// MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { expect } from 'playwright/test';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
  sendComposerMessage,
  waitForEnabledComposer,
} from '../../helpers.node.ts';

describe('mods/organize', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap({ contactCount: 3 });
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('sohbet teması, kısayol, yıldız ve toplu arşiv çalışır', async () => {
    const { contacts, desktop } = bootstrap;
    const [alice, bob, carol] = contacts as [
      PrimaryDevice,
      PrimaryDevice,
      PrimaryDevice,
    ];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `organize-${name}.png`) });
      }
    };
    const openSection = async () => {
      await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
      await page
        .getByRole('dialog', { name: 'Hesaplar ve modlar' })
        .getByRole('button', { name: 'Düzenleme' })
        .click();
      return page.getByRole('dialog', { name: 'Düzenleme' });
    };
    const closeSection = async () => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('dialog', { name: 'Hesaplar ve modlar' })
      ).toBeHidden();
    };

    await alice.sendText(desktop, 'Alice yıldızlanacak mesaj');
    await bob.sendText(desktop, 'Bob mesajı');
    await carol.sendText(desktop, 'Carol mesajı');

    await clickOnConversation(page, alice);
    await getTimelineMessageWithText(
      page,
      'Alice yıldızlanacak mesaj'
    ).waitFor();
    await sendComposerMessage(page, 'Siyah balon');

    // Ayarlar: hepsi varsayılan kapalı, panelden açılır. Bölüm penceresinde
    // klavye kullanılıyor: çekirdek ModsDrawer__Overlay (z-index 1000) bölüm
    // penceresinin üstünde kalıp fare tıklamalarını yutuyor (bkz. rapor).
    let section = await openSection();
    for (const name of [
      'Sohbet başına renkler',
      'Toplu seçim',
      'Yıldızlı mesajlar',
      'Metin kısayolları',
    ]) {
      const toggle = section.getByRole('switch', { name });
      // oxlint-disable-next-line no-await-in-loop -- sırayla tıklanmalı
      await expect(toggle).not.toBeChecked();
      // oxlint-disable-next-line no-await-in-loop -- sırayla tıklanmalı
      await toggle.press('Enter');
      // oxlint-disable-next-line no-await-in-loop -- sırayla tıklanmalı
      await expect(toggle).toBeChecked();
    }
    // 12: sadece Alice sohbeti için giden balon rengi
    await section.getByLabel('Giden balon').fill('#000000');
    // 39: kısayol
    await section.getByLabel('Kısayol (ör. adres)').fill('adres');
    await section
      .getByLabel('Yerine yazılacak metin')
      .fill('Atatürk Cad. No:1');
    await section.getByRole('button', { name: 'Kısayol ekle' }).press('Enter');
    await expect(
      section.getByRole('list', { name: 'Kısayollar' })
    ).toContainText('/adres');
    await shot('1-section');
    await closeSection();

    const aliceOutgoing = page
      .locator('.module-message__container--outgoing')
      .last();
    await expect(aliceOutgoing).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(aliceOutgoing).toHaveCSS('color', 'rgb(255, 255, 255)');
    await shot('2-chat-theme');

    // 38: Alice'in mesajını yıldızla
    await getTimelineMessageWithText(page, 'Alice yıldızlanacak mesaj')
      .locator('.module-message__container')
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Yıldızla', exact: true }).click();

    // Bob sohbetinde tema uygulanmaz; kısayol genişler.
    await clickOnConversation(page, bob);
    await getTimelineMessageWithText(page, 'Bob mesajı').waitFor();
    const input = await waitForEnabledComposer(page);
    await input.pressSequentially('Gel: /adres');
    await input.press('Space');
    await expect(input).toContainText('Gel: Atatürk Cad. No:1');
    await input.press('Enter');
    const bobOutgoing = getTimelineMessageWithText(
      page,
      'Gel: Atatürk Cad. No:1'
    ).locator('.module-message__container--outgoing');
    await bobOutgoing.waitFor();
    await expect(bobOutgoing).not.toHaveCSS('background-color', 'rgb(0, 0, 0)');

    // Yıldızlılardan Alice'in mesajına git
    section = await openSection();
    const starred = section.getByRole('list', { name: 'Yıldızlı mesajlar' });
    await expect(starred).toContainText('Alice yıldızlanacak mesaj');
    await shot('3-starred');
    await starred.getByRole('button').first().press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'Hesaplar ve modlar' })
    ).toBeHidden();
    await getTimelineMessageWithText(
      page,
      'Alice yıldızlanacak mesaj'
    ).waitFor();

    // 36: Ctrl+tık ile Bob + Carol seç, toplu arşivle
    const leftPane = getLeftPane(page);
    await leftPane
      .getByTestId(bob.device.aci)
      .click({ modifiers: ['ControlOrMeta'] });
    await leftPane
      .getByTestId(carol.device.aci)
      .click({ modifiers: ['ControlOrMeta'] });
    const bar = page.getByRole('toolbar', { name: 'Toplu sohbet işlemleri' });
    await expect(bar).toContainText('2 sohbet seçili');
    await shot('4-bulk');
    await bar.getByRole('button', { name: 'Arşivle' }).click();
    await expect(leftPane.getByTestId(bob.device.aci)).toHaveCount(0);
    await expect(leftPane.getByTestId(carol.device.aci)).toHaveCount(0);
    await expect(leftPane.getByTestId(alice.device.aci)).toHaveCount(1);
    await expect(bar).toBeHidden();
  });
});
