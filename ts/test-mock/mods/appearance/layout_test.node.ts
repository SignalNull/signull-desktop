// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır

// "Navigasyon ve düzen" (ts/mods/appearance/layout/) gerçek uygulamada:
// çift tıkla tepki (mock sunucudan doğrulanır), menü sırası/gizleme, bileşen
// gizleme, duvar kâğıdı, yükleme ekranı, klavyeyle sekme sıralama, dar görünüm
// ve tasarruf modunun önce/sonra ölçümü. Ekran görüntüsü: MODS_SCREENSHOT_DIR.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const TEXT = 'Çift tıkla bana tepki ver';

describe('mods/appearance düzen', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    const userData = join(bootstrap.getAbsoluteAttachmentPath(''), '..');
    await writeFile(
      join(userData, 'mods.json'),
      JSON.stringify({
        'appearance.layout': {
          reaction: '👍',
          menu: ['copy', 'reply'],
          chatMenuHidden: ['archive'],
          hide: ['headerCall', 'headerVideo', 'fun'],
          wall: 'Karalama',
          wallMotion: true,
          wallOpacity: 20,
          motion: true,
          loading: 'Halka',
        },
      })
    );
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('düzen özellikleri uçtan uca çalışır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `layout-${name}.png`) });
      }
    };

    await friend.sendText(desktop, TEXT);
    await clickOnConversation(page, friend);
    const message = getTimelineMessageWithText(page, TEXT);
    await message.waitFor();

    // 10. Çift tıkla tepki: arkadaşa gerçekten ulaşır.
    await message.locator('.module-message__text').dblclick();
    let reaction: string | undefined;
    for (let i = 0; i < 5 && !reaction; i += 1) {
      // oxlint-disable-next-line no-await-in-loop
      const { dataMessage } = await friend.waitForMessage();
      reaction = dataMessage.reaction?.emoji ?? undefined;
    }
    assert.equal(reaction, '👍');
    await message.locator('.module-message__reactions').waitFor();

    // 2. Mesaj menüsü: kayıtlı sıra (Kopyala, Yanıtla önce).
    // Çift tık bir sözcüğü seçer; seçili metinde Signal yerel menüyü açar.
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await message.locator('.module-message__text').click({ button: 'right' });
    const items = page.getByRole('menuitem');
    await items.first().waitFor();
    const labels = await items.allInnerTexts();
    // Kopyala en başta; kaydedilmemiş öğeler varsayılan komşusunu izler, bu
    // yüzden Signal'de Sil'den önce gelen Seç artık sonra.
    assert.equal(labels[0], 'Metni kopyala', String(labels));
    assert.isAbove(
      labels.indexOf('Seç'),
      labels.indexOf('Sil'),
      String(labels)
    );
    await shot('1-message-menu');
    await page.keyboard.press('Escape');

    // 2. Sohbet listesi menüsü: Arşivle gizli, Sil duruyor.
    await getLeftPane(page)
      .getByTestId(friend.device.aci)
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Sil', exact: true }).waitFor();
    assert.equal(
      await page.getByRole('menuitem', { name: 'Arşivle' }).count(),
      0
    );
    await shot('2-chat-menu');
    await page.keyboard.press('Escape');

    // 4. Bileşen gizleme: arama düğmeleri ve emoji düğmesi görünmez ama
    // erişilebilir adı korunur; yazma alanı yerinde.
    const header = page.locator('.module-ConversationHeader');
    await header.getByRole('button', { name: 'Ara', exact: true }).waitFor();
    const width = async (loc: ReturnType<typeof page.locator>) =>
      (await loc.boundingBox())?.width ?? 0;
    const call = header.getByRole('button', { name: 'Bir arama başlat' });
    assert.isAtMost(await width(call), 1);
    assert.isAtMost(
      await width(
        header.getByRole('button', { name: 'Bir görüntülü arama başlat' })
      ),
      1
    );
    assert.isAtMost(
      await width(
        page
          .locator('.CompositionArea')
          .getByRole('button', { name: 'Emoji, Çıkartma veya GIF Ekle' })
      ),
      1
    );
    // Klavyeyle odaklanınca görünür olur (görünmeyen odak yok).
    await call.focus();
    assert.isAbove(await width(call), 1);
    await call.blur();
    assert.isTrue(
      await page.locator('.CompositionArea__input').first().isVisible()
    );

    // 9. Duvar kâğıdı: yerel SVG maskesi, tema vurgusuyla.
    const wall = await page.evaluate(() => {
      const el = document.querySelector(
        '.ConversationView__timeline--container'
      );
      const style = el ? getComputedStyle(el, '::before') : undefined;
      return { mask: style?.maskImage ?? '', opacity: style?.opacity };
    });
    assert.match(wall.mask, /^url\("data:image\/svg\+xml/);
    assert.equal(wall.opacity, '0.2');
    await shot('3-wallpaper');

    // 5. Yükleme ekranı: Signal'in işaretlemesi, seçilen stil ve tema rengi.
    const loading = await page.evaluate(() => {
      const screen = document.createElement('div');
      screen.className = 'app-loading-screen';
      const logo = document.createElement('div');
      logo.className =
        'module-splash-screen__logo module-splash-screen__logo--128';
      const ring = document.createElement('div');
      ring.className = 'dot-container';
      ring.append(document.createElement('span'));
      screen.append(logo, ring);
      document.body.append(screen);
      const dots = getComputedStyle(ring);
      const accent = getComputedStyle(document.body).getPropertyValue(
        '--axo-color-fill-accent'
      );
      return {
        animation: dots.animationName,
        ring: dots.borderTopColor,
        background: getComputedStyle(screen).backgroundColor,
        hasAccent: accent.trim().length > 0,
      };
    });
    assert.equal(loading.animation, 'layoutSpin');
    assert.isTrue(loading.hasAccent);
    assert.notEqual(loading.background, 'rgba(0, 0, 0, 0)');
    await shot('4-loading');
    await page.evaluate(() =>
      document.querySelector('body > .app-loading-screen:last-child')?.remove()
    );

    // 1. Klavyeyle sıralama: Sohbetler sekmesi odakta, Alt+Shift+Aşağı.
    await page.locator('.NavTabs__TabList .NavTabs__Item--Chats').focus();
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await page
      .locator('.NavTabs__TabList .NavTabs__Item--Calls:first-child')
      .waitFor();
    await page.getByText('Sohbetler 2. sıraya taşındı').waitFor();
    assert.isTrue(
      await page
        .locator('.NavTabs__Item--Chats')
        .evaluate(el => el === document.activeElement)
    );

    // 11/12. Önce/sonra ölçüm: hareketli duvar kâğıdı + geçişler açık.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const navButton = page.getByRole('button', { name: 'Hesaplar ve modlar' });
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    const section = page.getByRole('dialog', { name: 'Navigasyon ve düzen' });
    await navButton.click();
    await drawer.getByRole('button', { name: 'Navigasyon ve düzen' }).click();
    await section.waitFor();
    const measure = async (mode: string) => {
      await section.getByRole('button', { name: '3 sn ölç' }).click();
      const row = section.locator(`tr[data-mode="${mode}"]`).last();
      await row.waitFor({ timeout: 10_000 });
      return {
        cpu: Number(await row.locator('[data-cpu]').getAttribute('data-cpu')),
        animations: Number(
          await row.locator('[data-animations]').getAttribute('data-animations')
        ),
      };
    };
    const before = await measure('Normal');
    await section
      .getByRole('combobox', { name: 'Performans' })
      .selectOption('Tasarruf');
    await section.getByRole('button', { name: 'Uygula', exact: true }).click();
    await section.getByText('Kaydedildi', { exact: true }).waitFor();
    await page
      .locator('html[data-layout~="low"]')
      .waitFor({ state: 'attached' });
    const after = await measure('Tasarruf');
    // oxlint-disable-next-line no-console -- rapor için ölçüm sayıları
    console.log('mods/layout ölçüm', JSON.stringify({ before, after }));
    assert.isAbove(before.animations, 0);
    assert.isBelow(after.animations, before.animations);
    await shot('5-power');

    // 6. Dar görünüm: elle aç, liste ↔ sohbet geri düğmesiyle.
    await section
      .getByRole('combobox', { name: 'Dar pencere görünümü' })
      .selectOption('Her zaman');
    await section.getByRole('button', { name: 'Uygula', exact: true }).click();
    await section.getByText('Kaydedildi', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await section.waitFor({ state: 'hidden' });
    const back = page.getByRole('button', { name: 'Sohbet listesine dön' });
    await back.waitFor();
    assert.isFalse(await getLeftPane(page).isVisible());
    await shot('6-narrow-chat');
    await back.click();
    await getLeftPane(page).waitFor();
    // Tek sütun: liste pencere genişliğini doldurur.
    const listWidth = (await getLeftPane(page).boundingBox())?.width ?? 0;
    assert.isAbove(listWidth, (await page.evaluate(() => innerWidth)) * 0.9);
    assert.isFalse(
      await page.locator('.Inbox__conversation-stack').isVisible()
    );
    await shot('7-narrow-list');
    await clickOnConversation(page, friend);
    await back.waitFor();
  });
});
