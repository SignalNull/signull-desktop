// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Geliştirici bölümünün gerçek uygulamada çalıştığını doğrular. Ekran
// görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

async function waitUntil(check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000;
  // oxlint-disable-next-line no-await-in-loop -- sırayla yoklama bilinçli
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('waitUntil: süre doldu');
    }
    // oxlint-disable-next-line no-await-in-loop -- sırayla yoklama bilinçli
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

describe('mods/devtools', function (this: Mocha.Suite) {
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

  it('geliştirici bölümü: anahtarlar, monitörler, log, bayraklar, kod bloğu, custom.css', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `devtools-${name}.png`) });
      }
    };

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Geliştirici' }).click();
    const section = page.getByRole('dialog', { name: 'Geliştirici' });
    const customCss = page.locator('#signal-mods-custom-css');

    // Varsayılan: hepsi kapalı, alt özellikler geliştirici modu ister.
    const devMode = section.getByRole('switch', { name: 'Geliştirici modu' });
    assert.equal(await devMode.getAttribute('aria-checked'), 'false');
    assert.isTrue(
      await section.getByRole('switch', { name: 'Ağ logu' }).isDisabled()
    );

    await devMode.click();
    await section.getByRole('switch', { name: 'Ağ logu' }).click();
    await section.getByRole('switch', { name: 'IPC monitörü' }).click();
    await section.getByRole('switch', { name: 'Kod blokları' }).click();
    await page.locator('body.mods-code-blocks').waitFor();
    assert.equal(await customCss.count(), 0);

    // custom.css: önce zararsız kural, sonra url() içeren (reddedilmeli).
    const userData = dirname(bootstrap.logsDir);
    await writeFile(
      join(userData, 'custom.css'),
      '.module-timeline { outline: 2px solid rgb(1, 2, 3); }\n'
    );
    await section.getByRole('switch', { name: 'custom.css' }).click();
    await waitUntil(async () =>
      ((await customCss.textContent()) ?? '').includes('rgb(1, 2, 3)')
    );
    await writeFile(
      join(userData, 'custom.css'),
      'body { background: url(https://example.invalid/x.png); }\n'
    );
    await section.getByRole('alert').getByText('reddedildi').waitFor();
    await waitUntil(async () => (await customCss.textContent()) === '');
    await shot('1-genel');

    // IPC: monitör olay görür, konsol sadece okuyan mod kanallarını çağırır.
    await section.getByRole('radio', { name: 'IPC' }).click();
    const ipcRows = section
      .getByRole('table', { name: 'IPC olayları' })
      .locator('tbody tr');
    await ipcRows.first().waitFor();
    const channels = await section
      .getByLabel('IPC kanalı')
      .locator('option')
      .allTextContents();
    assert.isTrue(channels.every(c => c.startsWith('mods:')));
    await section
      .getByLabel('IPC kanalı')
      .selectOption('mods:settings:get-all');
    await section.getByRole('button', { name: 'Çağır' }).click();
    await section
      .getByLabel('IPC sonucu')
      .getByText('"devtools.enabled": true')
      .waitFor();
    await shot('2-ipc');

    // Log: Signal'in debug logu okunur.
    await section.getByRole('radio', { name: 'Log' }).click();
    const logs = section.getByLabel('Log satırları');
    await waitUntil(
      async () => ((await logs.textContent()) ?? '').length > 100
    );
    // Signal'in redaksiyonu korunuyor: kendi numaramız düz metin görünmez.
    const myNumber = desktop.number;
    if (myNumber) {
      assert.notInclude((await logs.textContent()) ?? '', myNumber);
    }
    await shot('3-log');

    // Bayraklar: liste gelir, güvenli bayrakta yerel override seçilebilir.
    await section.getByRole('radio', { name: 'Bayraklar' }).click();
    await section.getByRole('table', { name: 'Özellik bayrakları' }).waitFor();
    await shot('4-bayraklar');

    // Ağ sekmesi açılır (renderer istekleri varsa listelenir).
    await section.getByRole('radio', { name: 'Ağ' }).click();
    // Renderer'dan bir istek: sadece host ve durum listelenir, yol asla.
    await page.evaluate(
      async url => (await fetch(`${url}?gizli=1`)).status,
      page.url()
    );
    const netTable = section.getByRole('table', { name: 'Ağ istekleri' });
    await netTable.locator('tbody tr').first().waitFor();
    assert.notInclude((await netTable.textContent()) ?? '', 'gizli');
    await shot('5-ag');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    // Kod bloğu: sadece görüntü değişir, metin aynen kalır.
    const text = 'Şuna bak: ```const x = 1;``` tamam';
    await friend.sendText(desktop, text);
    await clickOnConversation(page, friend);
    const message = getTimelineMessageWithText(page, 'tamam');
    await message.waitFor();
    const mono = message.locator('[data-monospace]');
    await mono.first().waitFor();
    assert.equal((await mono.allTextContents()).join(''), '```const x = 1;```');
    await shot('6-kod-blogu');
  });
});
