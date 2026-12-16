// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır

// 'media' grubu gerçek uygulamada: Medya bölümü, GIF kitaplığı, ekran görüntüsü
// + hedef boyut sıkıştırma, "Sesli oku", toplu medya kaydı.
// Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { mkdtemp, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from 'chai';
import { expect } from 'playwright/test';
import type { Locator } from 'playwright';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
  typeIntoInput,
  waitForEnabledComposer,
} from '../../helpers.node.ts';

// 1x1 şeffaf GIF
const TINY_GIF = Buffer.from(
  'R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
  'base64'
);
const FIXTURES_PATH = join(__dirname, '..', '..', '..', '..', 'fixtures');
// Signal 512 px altına inmez; hedef bundan küçükse en küçük JPEG döner.
const TARGET_KB = 150;

describe('mods/media', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;
  let saveDir: string;

  beforeEach(async () => {
    // Uygulama başlamadan: folder.main.ts bunu MOCK_TEST'te okur
    saveDir = await mkdtemp(join(tmpdir(), 'mods-media-save-'));
    process.env.MODS_MEDIA_TEST_SAVE_DIR = saveDir;
    bootstrap = new Bootstrap();
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
    delete process.env.MODS_MEDIA_TEST_SAVE_DIR;
  });

  it('medya modları uçtan uca çalışır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const work = await mkdtemp(join(tmpdir(), 'mods-media-'));
    const gifPath = join(work, 'kedi.gif');
    await writeFile(gifPath, TINY_GIF);
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `media-${name}.png`) });
      }
    };

    const incoming = 'Bunu sesli oku lütfen';
    await friend.sendText(desktop, incoming);
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, incoming).waitFor();

    const openSection = async () => {
      await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
      const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
      await drawer.getByRole('button', { name: 'Medya' }).click();
      return page.getByRole('dialog', { name: 'Medya' });
    };
    const closeSection = async () => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page
        .getByRole('dialog', { name: 'Hesaplar ve modlar' })
        .waitFor({ state: 'hidden' });
    };

    // Bölüm penceresi çekirdek panelin karartma katmanının altında kalıyor
    // (bkz. rapor), fare tıklaması katmana gidiyor; klavyeyle etkileş.
    const press = async (target: Locator, key = 'Space') => {
      await target.focus();
      await page.keyboard.press(key);
    };

    // Ayarları aç: hepsi varsayılan kapalı
    let section = await openSection();
    for (const name of [
      'Sesli mesaj hızı 0.5x – 3x',
      'Görselleri hedef boyuta sıkıştır',
      'Toplu medya indirme',
      'Ekran görüntüsü aracı',
      'Yerel GIF kitaplığı',
      'Mesajı sesli oku (menüde)',
    ]) {
      const toggle = section.getByRole('switch', { name });
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      assert.strictEqual(await toggle.getAttribute('aria-checked'), 'false');
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      await press(toggle);
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
    }
    await section.getByLabel('Hedef (KB)').fill(String(TARGET_KB));

    // 61: GIF kitaplığına ekle, oradan composer'a koy
    await section.locator('input[type=file]').setInputFiles(gifPath);
    await press(
      section.getByRole('button', { name: 'GIF 1 sohbete ekle' }),
      'Enter'
    );
    await shot('1-section');
    await closeSection();

    const rail = page.locator('.module-attachments__rail');
    await rail.locator('.module-image').first().waitFor();
    const sendWithText = async (text: string) => {
      const input = await waitForEnabledComposer(page);
      await typeIntoInput(input, text, '');
      await input.press('Enter');
      for (;;) {
        // oxlint-disable-next-line no-await-in-loop -- sıradaki mesajı bekle
        const message = await friend.waitForMessage();
        if (message.body === text) {
          return message.dataMessage.attachments ?? [];
        }
      }
    };
    const gifAttachments = await sendWithText('GIF kitaplıktan');
    assert.strictEqual(gifAttachments[0]?.contentType, 'image/gif');

    // 60 + 66: ekran görüntüsü, bölge seç, hedef boyuta sıkıştırılmış gönder.
    // Gerçek ekranı (kullanıcının açık pencerelerini) yakalar; bu yüzden sadece
    // MODS_TEST_REAL_SCREEN=1 ile açıkça istenirse çalışır.
    if (process.env.MODS_TEST_REAL_SCREEN === '1') {
      await page.keyboard.press('Control+Alt+KeyS');
      const overlay = page.getByRole('dialog', {
        name: 'Ekran görüntüsü bölgesi seç',
      });
      await overlay.waitFor();
      // Gerçek ekran yakalanır: gizlilik için sadece köşeden küçük bir bölge seç
      // ve bundan sonra test ekran görüntüsü alma.
      const box = await overlay.boundingBox();
      assert.ok(box, 'katman görünür');
      await page.mouse.move(box.x + 10, box.y + 10);
      await page.mouse.down();
      await page.mouse.move(box.x + 50, box.y + 50, { steps: 5 });
      await page.mouse.up();
      await overlay.waitFor({ state: 'hidden' });
      await rail.locator('.module-image').first().waitFor();
      const shotAttachments = await sendWithText('Ekran görüntüsü');
      assert.ok(shotAttachments[0], 'ekran görüntüsü gönderildi');
    }

    // 66: 3.8 MB fotoğraf hedef boyutun altına sıkıştırılır
    const photo = join(
      FIXTURES_PATH,
      'koushik-chowdavarapu-105425-unsplash.jpg'
    );
    assert.isAbove((await stat(photo)).size, TARGET_KB * 1024 * 10);
    // Arayüz Türkçe; menüden geçmeden Signal'in dosya girişine ver.
    await page.getByTestId('attachfile-input').setInputFiles(photo);
    await rail.locator('.module-image[data-loaded]').first().waitFor();
    const [sentPhoto] = await sendWithText('Sıkıştırılmış foto');
    assert.ok(sentPhoto, 'foto gönderildi');
    assert.isAtMost(Number(sentPhoto.size), TARGET_KB * 1024);

    // 95: "Sesli oku" bağlam menüsünde. Mod izole preload dünyasında çalışır,
    // test sayfa dünyasında; ikisi aynı konuşma kuyruğunu görür.
    await getTimelineMessageWithText(page, incoming)
      .locator('.module-message__text')
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Sesli oku' }).click();
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              window.speechSynthesis.speaking || window.speechSynthesis.pending
          ),
        { intervals: [50] }
      )
      .toBe(true);
    await page.evaluate(() => window.speechSynthesis.cancel());

    // 58: tüm medyayı klasöre kaydet (klasör: MODS_MEDIA_TEST_SAVE_DIR).
    // Ekran görüntüsü adımı sadece MODS_TEST_REAL_SCREEN=1 ile gönderilir.
    const expectedFiles = process.env.MODS_TEST_REAL_SCREEN === '1' ? 3 : 2;
    section = await openSection();
    await press(
      section.getByRole('button', { name: 'Bu sohbetin tüm medyasını kaydet' }),
      'Enter'
    );
    await section
      .getByRole('status')
      .getByText(`${expectedFiles} dosya kaydedildi`)
      .waitFor();
    let saved: Array<string> = [];
    for (let i = 0; i < 50 && saved.length < expectedFiles; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- dosyalar diske yazılana kadar
      saved = await readdir(saveDir);
      // oxlint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.strictEqual(saved.length, expectedFiles, saved.join(', '));
    assert.ok(saved.some(name => name.endsWith('.gif')));
  });
});
