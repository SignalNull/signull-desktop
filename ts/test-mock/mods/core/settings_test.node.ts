// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Ayarlar sayfası: canlı önizleme maketi, geri alma çubuğu, yeniden başlatma
// işareti ve sağlık ekranında otomatik uyumluluk raporu. Ayrıca bu açılışta
// "uyumsuz" diye kapanan mod olmadığını doğrular; MODS_COMPAT_OUT verilirse
// listeyi oraya yazar (scripts/update-mods.ps1 -Check kullanır).
// Ekran görüntüsü için: MODS_SCREENSHOT_DIR.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assert } from 'chai';

import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';

describe('mods/core ayarlar sayfası', function (this: Mocha.Suite) {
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

  it('canlı önizleme, geri alma ve uyumluluk raporu', async () => {
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `settings-${name}.png`) });
      }
    };
    const openSection = async (title: string) => {
      await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
      const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
      await drawer.getByRole('button', { name: title }).click();
      const section = page.getByRole('dialog', { name: title });
      await section.waitFor();
      return section;
    };

    // Uyumluluk raporu: -Check'in yazdığı dosya (bu profilin veri klasörü).
    const userData = dirname(bootstrap.ephemeralConfigPath);
    await writeFile(
      join(userData, 'mods-compat.json'),
      JSON.stringify({
        tag: 'v9.9.9',
        base: 'v8.38.0',
        createdAt: '2026-12-16T10:00:00Z',
        status: 'conflict',
        conflicts: [{ file: 'app/main.main.ts', hook: true }],
        steps: [{ name: 'rebase', ok: false }],
        typeErrors: [],
        failedTests: [],
        incompatibleMods: [],
      })
    );

    // 1) Tema mağazası: önizleme maketi tema CSS'ini anında alır.
    let section = await openSection('Görünüm ve tema');
    const preview = section.locator('.ModsPreview');
    await preview.getByText('Canlı önizleme').waitFor();
    const previewBubble = preview.locator(
      '.module-message__container--outgoing'
    );
    const bubbleBg = () =>
      // oxlint-disable-next-line no-undef
      previewBubble.evaluate(el => getComputedStyle(el).backgroundColor);
    const before = await bubbleBg();
    assert.notStrictEqual(before, 'rgba(0, 0, 0, 0)', 'balon rengi boş');

    await section
      .getByRole('group', { name: 'Mağaza' })
      .getByRole('button', { name: /^AMOLED Siyah/ })
      .click();
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme')
        ?.textContent?.includes('AMOLED Siyah')
    );
    assert.strictEqual(await bubbleBg(), 'rgb(27, 58, 102)');
    const undoBar = page.getByRole('region', { name: 'Son değişiklikler' });
    await undoBar.getByText('1 değişiklik').waitFor();
    await shot('1-preview');

    // 2) Geri al: tema eski haline döner, çubuk kaybolur.
    await undoBar
      .getByRole('button', { name: 'Son değişikliği geri al' })
      .click();
    await undoBar.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () =>
        // oxlint-disable-next-line no-undef
        !document
          .getElementById('signal-mods-theme')
          ?.textContent?.includes('AMOLED Siyah')
    );
    assert.strictEqual(await bubbleBg(), before);

    // 3) Yeniden başlatma gerektiren ayar işaretlenir; geri alınabilir.
    await section
      .getByRole('navigation', { name: 'Mod bölümleri' })
      .getByRole('button', { name: 'Mod yöneticisi' })
      .click();
    section = page.getByRole('dialog', { name: 'Mod yöneticisi' });
    await section.getByText('yeniden başlatınca geçerli olur').waitFor();
    const toggle = section.getByRole('switch', { name: /theme-applier/ });
    await toggle.click();
    await undoBar.getByText('yeniden başlatınca geçerli').waitFor();
    await undoBar.getByRole('button', { name: 'Yeniden başlat' }).waitFor();
    await shot('2-restart');
    await undoBar
      .getByRole('button', { name: 'Son değişikliği geri al' })
      .click();
    await undoBar.waitFor({ state: 'hidden' });
    assert.strictEqual(await toggle.getAttribute('aria-checked'), 'true');

    // 4) Sağlık: son uyumluluk raporu ve uyumsuz mod listesi.
    await section
      .getByRole('navigation', { name: 'Mod bölümleri' })
      .getByRole('button', { name: 'Mod sağlığı' })
      .click();
    section = page.getByRole('dialog', { name: 'Mod sağlığı' });
    const compat = section.getByRole('region', { name: 'Uyumluluk raporu' });
    await compat.getByText('Son uyumluluk denetimi: v9.9.9').waitFor();
    await compat.getByText('app/main.main.ts').waitFor();
    await compat.getByText('(MOD HOOK)').waitFor();
    await shot('3-compat');

    const table = section.getByRole('table', { name: 'Mod durumu' });
    await table.getByText('theme-applier').waitFor();
    const failed = await table
      .locator('tr[data-status="failed"] td:first-child')
      .allTextContents();
    const out = process.env.MODS_COMPAT_OUT;
    if (out) {
      await writeFile(out, JSON.stringify(failed));
    }
    assert.deepEqual(failed, [], 'uyumsuz diye kapanan modlar');
  });
});
