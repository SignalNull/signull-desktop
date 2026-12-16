// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Çekirdek bölümler gerçek uygulamada: profil rengi/rozeti (211), mod
// yöneticisi (233), sağlık + MOD HOOK listesi (234, 238), güncelleme sonrası
// rapor (235), performans (239). Ekran görüntüsü için: MODS_SCREENSHOT_DIR.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assert } from 'chai';

import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';

describe('mods/core', function (this: Mocha.Suite) {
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

  it('profil, mod yöneticisi, sağlık, performans ve güncelleme raporu', async () => {
    let page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `core-${name}.png`) });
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
    const closeSection = async (title: string) => {
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: title }).waitFor({
        state: 'hidden',
      });
    };

    // 211: renk + rozet NavTabs düğmesine yansır.
    let section = await openSection('Profil ve hesaplar');
    await section.getByRole('radio', { name: 'Yeşil' }).click();
    await section.locator('#ModsCore__Badge').fill('iş');
    await section.getByRole('button', { name: 'Kaydet' }).first().click();
    await section.getByText('Her profilin kendi').waitFor();
    await shot('1-profile');
    await closeSection('Profil ve hesaplar');
    const navButton = page.getByRole('button', {
      name: 'Hesaplar ve modlar (İŞ)',
    });
    await navButton.waitFor();
    assert.strictEqual(
      await navButton.getAttribute('data-mods-profile-color'),
      'green'
    );

    // 234 + 238: sağlık tablosu ve kanca listesi.
    section = await openSection('Mod sağlığı');
    const table = section.getByRole('table', { name: 'Mod durumu' });
    await table.getByText('theme-applier').waitFor();
    await table.getByText('settings', { exact: true }).waitFor();
    assert.notInclude(
      (await section.getByLabel('Özet').textContent()) ?? '',
      'NaN'
    );
    await section.getByText(/MOD HOOK satırları \(\d+\)/).click();
    await section.getByText('app/main.main.ts:4').waitFor();
    await shot('2-health');
    await closeSection('Mod sağlığı');

    // 239: performans değerleri gelir.
    section = await openSection('Performans');
    await section.getByText('Toplam bellek (tüm süreçler)').waitFor();
    await section.getByRole('switch', { name: /Render örneklemesi/ }).click();
    await section.getByText(/uzun görev, toplam/).waitFor();
    await shot('3-perf');
    await closeSection('Performans');

    // 233: modu kapat -> yeniden başlatma uyarısı; çekirdek mod kapatılamaz.
    section = await openSection('Mod yöneticisi');
    assert.isTrue(
      await section.getByRole('switch', { name: /^settings/ }).isDisabled()
    );
    // 61: kapalı modu açmak önce izin kartını gösterir.
    const confetti = section.getByRole('switch', { name: /messages-confetti/ });
    await confetti.click();
    await confetti.click();
    const card = section.getByRole('region', {
      name: 'İzin kartı: messages-confetti',
    });
    await card.getByText('işletim sistemi düzeyinde yalıtım').waitFor();
    assert.isFalse(await confetti.isChecked(), 'onaydan önce açılmamalı');
    await card.getByRole('button', { name: 'Onayla ve etkinleştir' }).click();
    await card.waitFor({ state: 'hidden' });
    assert.isTrue(await confetti.isChecked());
    await section.getByRole('switch', { name: /theme-applier/ }).click();
    await section.getByText('yeniden başlatma gerekiyor').waitFor();
    await shot('4-manager');
    await closeSection('Mod yöneticisi');

    // 235: sürüm değişmiş gibi yeniden aç; kapalı mod başlamaz, rapor açılır.
    await app.close();
    const modsJson = join(dirname(bootstrap.ephemeralConfigPath), 'mods.json');
    const settings = JSON.parse(await readFile(modsJson, 'utf8'));
    assert.deepEqual(settings['core.disabled-mods'], ['theme-applier']);
    await writeFile(
      modsJson,
      JSON.stringify({
        ...settings,
        'core.last-version': '0.0.1',
        // 65: karantinadaki mod başlamaz; önceki oturumun çökmesi gösterilir.
        'core.quarantined': ['messages-confetti'],
        'core.process-crashes': {
          count: 2,
          lastKind: 'GPU',
          lastReason: 'crashed',
          lastAt: '2026-01-01T10:00:00.000Z',
          attributed: [],
        },
      })
    );
    app = await bootstrap.startApp();
    page = await app.getWindow();

    const report = page.getByRole('dialog', { name: 'Mod sağlığı' });
    await report.getByText('Uygulama güncellendi: 0.0.1').waitFor();
    const row = report
      .getByRole('row')
      .filter({ has: page.getByText('theme-applier') });
    await row.getByText('kapalı').waitFor();
    assert.strictEqual(
      await page.locator('#signal-mods-theme').count(),
      0,
      'kapalı mod başlamamalı'
    );
    await report.getByText('Önceki oturum: 2 süreç çökmesi').waitFor();
    await report
      .getByRole('row')
      .filter({ has: page.getByText('messages-confetti') })
      .getByText('kapalı')
      .waitFor();
    await shot('5-upgrade-report');
    await closeSection('Mod sağlığı');

    // 65: karantinadan çıkarma.
    section = await openSection('Mod yöneticisi');
    const quarantinedRow = section
      .getByRole('listitem')
      .filter({ has: page.getByText('messages-confetti', { exact: true }) });
    await quarantinedRow.getByText(/· karantinada/).waitFor();
    await quarantinedRow
      .getByRole('button', { name: 'Karantinadan çıkar' })
      .click();
    await quarantinedRow
      .getByText(/· karantinada/)
      .waitFor({ state: 'hidden' });
    await section.getByText('yeniden başlatma gerekiyor').waitFor();
    await shot('6-quarantine');
    await closeSection('Mod yöneticisi');

    // Rapor bir kez gösterilir.
    const after = JSON.parse(await readFile(modsJson, 'utf8'));
    assert.notStrictEqual(after['core.last-version'], '0.0.1');
    assert.deepEqual(after['core.quarantined'], []);
    // Başarılı açılış çökme sayacını sıfırlar.
    assert.notProperty(after, 'core.process-crashes');
  });
});
