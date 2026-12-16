// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır

// 'media' 2. tur gerçek uygulamada: konum verisi bilgisi (130), Lightbox
// yakınlaştırma (126), slayt gösterisi (127), video hızı (129), kare kare (128).
// Gerçek ekran yakalanmaz. Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from 'chai';
import { expect } from 'playwright/test';
import type { Locator } from 'playwright';

import type { PrimaryDevice } from '@signalapp/mock-server';
import { VIDEO_MP4 } from '../../../types/MIME.std.ts';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLoadedImagesInside,
  getMessageInTimelineByTimestamp,
  getTimelineMessageWithText,
  sendTextMessage,
  typeIntoInput,
  waitForEnabledComposer,
} from '../../helpers.node.ts';

const FIXTURES_PATH = join(__dirname, '..', '..', '..', '..', 'fixtures');

/** IFD0'da GPS işaretçisi (boş GPS IFD) olan EXIF APP1 segmenti. */
function gpsApp1(): Buffer<ArrayBuffer> {
  const tiff = Buffer.alloc(32);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); // IFD0: 1 kayıt
  tiff.writeUInt16LE(0x8825, 10); // GPSInfo
  tiff.writeUInt16LE(4, 12); // LONG
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18); // GPS IFD konumu
  // 22: sonraki IFD yok (0), 26: GPS IFD 0 kayıt, sonraki 0
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

describe('mods/media lightbox', function (this: Mocha.Suite) {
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

  it('görüntüleyici ve konum verisi modları çalışır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `lightbox-${name}.png`) });
      }
    };

    const work = await mkdtemp(join(tmpdir(), 'mods-lightbox-'));
    const snow = await readFile(join(FIXTURES_PATH, 'snow.jpg'));
    const gpsPath = join(work, 'konumlu.jpg');
    await writeFile(
      gpsPath,
      Buffer.concat([snow.subarray(0, 2), gpsApp1(), snow.subarray(2)])
    );
    const plainPath = join(FIXTURES_PATH, 'kitten-4-112-112.jpg');

    await friend.sendText(desktop, 'merhaba');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'merhaba').waitFor();

    // Bölümde yeni ayarları aç (varsayılan kapalı)
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Medya' }).click();
    const section = page.getByRole('dialog', { name: 'Medya' });
    const press = async (target: Locator) => {
      await target.focus();
      await page.keyboard.press('Space');
    };
    for (const name of [
      'Resim görüntüleyicide gelişmiş yakınlaştırma',
      'Galeri slayt gösterisi',
      'Videoyu kare kare ilerlet (, ve .)',
      'Video oynatma hızı',
      'Fotoğraftaki konum verisi hakkında bilgi',
    ]) {
      const toggle = section.getByRole('switch', { name });
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      assert.strictEqual(await toggle.getAttribute('aria-checked'), 'false');
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      await press(toggle);
      // oxlint-disable-next-line no-await-in-loop -- UI sırayla
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
    }
    await shot('1-section');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    // 130: konum verili fotoğraf eklenince bilgi; Signal EXIF'i siler
    await page
      .getByTestId('attachfile-input')
      .setInputFiles([gpsPath, plainPath]);
    await page
      .getByRole('status')
      .filter({ hasText: 'konum verisi gönderilmeyecek' })
      .waitFor();
    await shot('2-exif');
    const rail = page.locator('.module-attachments__rail');
    await expect(rail.locator('.module-image[data-loaded]')).toHaveCount(2);
    const input = await waitForEnabledComposer(page);
    await typeIntoInput(input, 'iki foto', '');
    await input.press('Enter');
    const message = getTimelineMessageWithText(page, 'iki foto');
    await expect(getLoadedImagesInside(message)).toHaveCount(2);

    // 126: tekerlek, sürükleme, çift tık
    await message.locator('.module-image').first().click();
    const lightbox = page.locator('#lightbox');
    const image = lightbox.locator('img.Lightbox__object');
    await image.waitFor();
    const transform = () => image.evaluate(img => img.style.transform);
    const box = await image.boundingBox();
    assert.ok(box, 'görsel görünür');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -400);
    await expect.poll(transform).toContain('scale(');
    const before = await image.evaluate(
      img => new DOMMatrix(img.style.transform)
    );
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + 40,
      box.y + box.height / 2 + 20,
      { steps: 4 }
    );
    await page.mouse.up();
    const after = await image.evaluate(
      img => new DOMMatrix(img.style.transform)
    );
    assert.closeTo(after.e - before.e, 40, 1);
    assert.closeTo(after.f - before.f, 20, 1);
    await image.dblclick();
    await expect.poll(transform).toBe('');
    await image.dblclick();
    await expect.poll(transform).toContain('scale(');
    // Signal'in tıkla-yakınlaştırması devrede değil
    await expect(lightbox.locator('.Lightbox__container--zoom')).toHaveCount(0);
    await shot('3-zoom');
    await image.dblclick();

    // 127: slayt gösterisi sonraki görsele geçer, sonda durur
    const toolbar = page.getByRole('toolbar', { name: 'Galeri araçları' });
    await toolbar.getByLabel('Aralık').selectOption('2');
    const firstSrc = await image.getAttribute('src');
    await toolbar
      .getByRole('button', { name: 'Slayt gösterisini başlat' })
      .click();
    await expect
      .poll(() => image.getAttribute('src'), { timeout: 10_000 })
      .not.toBe(firstSrc);
    await expect(
      toolbar.getByRole('button', { name: 'Slayt gösterisini başlat' })
    ).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await lightbox.waitFor({ state: 'hidden' });
    await expect(toolbar).toHaveCount(0);

    // 129 + 128: gelen video, hız ve kare kare
    const video = await bootstrap.encryptAndStoreAttachmentOnCDN(
      await readFile(join(FIXTURES_PATH, 'ghost-kitty.mp4')),
      VIDEO_MP4
    );
    const timestamp = bootstrap.getTimestamp();
    await sendTextMessage({
      from: friend,
      to: desktop,
      desktop,
      text: 'video',
      attachments: [{ ...video, width: 568, height: 320 }],
      timestamp,
    });
    const videoMessage = getMessageInTimelineByTimestamp(page, timestamp);
    await getLoadedImagesInside(videoMessage).waitFor();
    await videoMessage.locator('.module-image').first().click();
    const player = lightbox.locator('video');
    await player.waitFor();
    await toolbar.getByLabel('Hız').selectOption('1.5');
    await expect
      .poll(() => player.evaluate(v => (v as HTMLVideoElement).playbackRate))
      .toBe(1.5);
    await shot('4-video');

    await player.evaluate(async v => {
      const el = v as HTMLVideoElement;
      if (el.readyState < 2) {
        await new Promise(resolve =>
          el.addEventListener('loadeddata', resolve, { once: true })
        );
      }
      el.pause();
      el.currentTime = 0.5;
      await new Promise(resolve =>
        el.addEventListener('seeked', resolve, { once: true })
      );
    });
    const time = () =>
      player.evaluate(v => (v as HTMLVideoElement).currentTime);
    await page.keyboard.press('.');
    await expect.poll(time).toBeCloseTo(0.5 + 1 / 30, 3);
    await page.keyboard.press(',');
    await page.keyboard.press(',');
    await expect.poll(time).toBeCloseTo(0.5 - 1 / 30, 3);
  });
});
