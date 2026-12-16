// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır (getComputedStyle)

// 2. tur görünüm modları: avatar şekli/boyutu/gizleme, rozet, kaydırma çubuğu,
// yakınlaştırma ön ayarı, ikonlar, bağlantı önizlemesi, sıfır animasyon.
// Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';

const ICON_PATH = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'fixtures',
  'Animated_PNG_example_bouncing_beach_ball.png'
);

describe('mods/appearance 2. tur', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();

    // İkon dosya diyaloğu yerine: seçilmiş gibi userData'ya önceden koy.
    const userData = join(bootstrap.getAbsoluteAttachmentPath(''), '..');
    await mkdir(join(userData, 'mods-appearance'), { recursive: true });
    await copyFile(
      ICON_PATH,
      join(userData, 'mods-appearance', 'app-icon-1.png')
    );
    await copyFile(
      ICON_PATH,
      join(userData, 'mods-appearance', 'tray-icon-1.png')
    );
    await writeFile(
      join(userData, 'mods.json'),
      JSON.stringify({
        'appearance.avatar-shape': 'rounded',
        'appearance.avatar-size-list': 80,
        'appearance.badge': true,
        'appearance.badge-color': '#ff8800',
        'appearance.badge-shape': 'square',
        'appearance.scrollbar': 'thin',
        'appearance.link-preview': 'compact',
        'appearance.no-anim': true,
        'appearance.name-colors': true,
        'appearance.app-icon': true,
        'appearance.app-icon-file': 'app-icon-1.png',
        'appearance.tray-icon': true,
        'appearance.tray-icon-file': 'tray-icon-1.png',
      })
    );

    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('avatar, rozet, kaydırma ve yakınlaştırma ayarları uygulanır', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `${name}.png`) });
      }
    };

    await friend.sendText(desktop, 'Okunmamış rozet testi');
    const item = page.locator(
      `.module-conversation-list__item--contact-or-conversation[data-testid="${friend.device.aci}"]`
    );
    const badge = item.locator(
      // Aynı rozet avatar kabında da var (sadece dar listede görünür).
      '.module-conversation-list__item--contact-or-conversation__content .module-conversation-list__item--contact-or-conversation__unread-indicator'
    );
    await badge.first().waitFor();

    const html = page.locator('html');
    assert.strictEqual(
      await html.getAttribute('data-mods-avatar-shape'),
      'rounded'
    );
    assert.strictEqual(await html.getAttribute('data-mods-scrollbar'), 'thin');
    assert.strictEqual(
      await html.getAttribute('data-mods-link-preview'),
      'compact'
    );
    assert.strictEqual(await html.getAttribute('data-mods-badge'), 'square');

    // 15. Rozet rengi ve şekli.
    const badgeStyle = await badge.first().evaluate(el => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, radius: s.borderRadius };
    });
    assert.strictEqual(badgeStyle.bg, 'rgb(255, 136, 0)');
    assert.strictEqual(badgeStyle.radius, '3px');

    // 7. ve 8. Avatar şekli ve liste boyutu.
    const avatar = item.locator('.module-Avatar').first();
    assert.strictEqual(
      await avatar
        .locator('.module-Avatar__contents')
        .evaluate(el => getComputedStyle(el).borderRadius),
      '28%'
    );
    assert.strictEqual(
      await avatar.evaluate(el => getComputedStyle(el).zoom),
      '0.8'
    );

    // 12. İnce kaydırma çubuğu.
    assert.strictEqual(
      await page
        .locator('.module-conversation-list')
        .first()
        .evaluate(el => getComputedStyle(el).scrollbarWidth),
      'thin'
    );
    await shot('appearance-r2-1-list');

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Görünüm', exact: true }).click();
    const section = page.getByRole('dialog', { name: 'Görünüm', exact: true });

    // 14. Kayıtlı ikonlar seçili ve açık görünür.
    assert.isTrue(
      await section
        .getByRole('switch', { name: 'Uygulama ikonu', exact: true })
        .isChecked()
    );
    assert.isTrue(
      await section
        .getByRole('switch', { name: 'Tepsi ikonu', exact: true })
        .isChecked()
    );

    // 11. Yakınlaştırma ön ayarı: Signal'in ZoomFactorService'i üzerinden.
    // Çekirdek ModsDrawer overlay'i tıklamayı yuttuğu için olay doğrudan gönderilir.
    const zoom = section.getByRole('group', { name: 'Uygulama yakınlaştırma' });
    const baseDpr = await page.evaluate(() => window.devicePixelRatio);
    await zoom.getByRole('button', { name: '%110' }).dispatchEvent('click');
    await zoom.getByRole('button', { name: '%110', pressed: true }).waitFor();
    // Yakınlaştırma devicePixelRatio'yu çarpar (Signal'in setZoomFactor'ı uygulandı).
    await page.waitForFunction(
      base => Math.abs(window.devicePixelRatio / base - 1.1) < 0.02,
      baseDpr
    );

    // 9. Minimal liste: avatar gizlenir.
    await section
      .getByRole('switch', { name: 'Sohbet listesinde avatarları gizle' })
      .dispatchEvent('click');
    await page
      .locator('html[data-mods-list-no-avatar]')
      .waitFor({ state: 'attached' });
    await zoom.scrollIntoViewIfNeeded();
    await shot('appearance-r2-2-section');

    await zoom.getByRole('button', { name: '%100' }).dispatchEvent('click');
    await zoom.getByRole('button', { name: '%100', pressed: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    assert.strictEqual(
      await item
        .locator(
          '.module-conversation-list__item--contact-or-conversation__avatar-container'
        )
        .evaluate(el => getComputedStyle(el).display),
      'none'
    );
    await shot('appearance-r2-3-minimal');
  });
});
