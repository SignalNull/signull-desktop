// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır

// 188: gizlenen profil uykudayken (çizim ve CSS animasyonları durmuş)
// bildirimler yine üretilir. Pencere Signal'in kendi yoluyla (tepsi ayarı +
// kapat) gerçekten gizlenir. Playwright Chromium'da arka plana alma
// sinyallerini kapattığı için document.hidden önyükleme dünyasında taklit
// edilir. Gerçek Windows bildirimi göstermemek için
// IPC.showWindowsNotification sayaçla değiştirilir.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const SHOWN = 'NotificationService: showing a notification';
type Run = (expression: string) => Promise<unknown>;

describe('mods/appearance uyku', function (this: Mocha.Suite) {
  this.timeout(120000);

  let bootstrap: Bootstrap;
  let app: App;
  let inPreload: Run | undefined;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    await writeFile(
      join(bootstrap.getAbsoluteAttachmentPath(''), '..', 'mods.json'),
      JSON.stringify({ 'studio.sleep': true })
    );
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    // Gizli pencerenin ekran görüntüsü takılır; önce geri getir.
    await inPreload?.('window.IPC.showWindow(); true');
    inPreload = undefined;
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('uykudaki pencerede bildirim üretilir', async () => {
    const { desktop } = bootstrap;
    const [friend, other] = bootstrap.contacts as [
      PrimaryDevice,
      PrimaryDevice,
    ];
    const page = await app.getWindow();
    const appLog = async () => {
      try {
        return await readFile(join(bootstrap.logsDir, 'app.log'), 'utf8');
      } catch {
        return '';
      }
    };
    await friend.sendText(desktop, 'Uyanık');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'Uyanık').waitFor();

    // 140 ve 187: stüdyoda konum seçimi ve anlık bellek göstergesi
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'SigNull stüdyosu' }).click();
    const studio = page.getByRole('dialog', { name: 'SigNull stüdyosu' });
    await studio.getByText(/Anlık bellek: pencere \d/).waitFor();
    await studio.getByLabel('Şehir').selectOption('İstanbul');
    await studio.getByText(/Bugün gün doğumu \d\d:\d\d/).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    const cdp = await page.context().newCDPSession(page);
    const contexts: Array<{ id: number; name: string }> = [];
    cdp.on('Runtime.executionContextCreated', event => {
      contexts.push(event.context);
    });
    await cdp.send('Runtime.enable');
    const preload = contexts.find(c => c.name === 'Electron Isolated Context');
    assert.isDefined(preload, 'önyükleme bağlamı bulunamadı');
    const run: Run = async expression => {
      const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
        expression,
        contextId: preload?.id,
        awaitPromise: true,
        returnByValue: true,
      });
      assert.isUndefined(exceptionDetails, expression);
      return result.value;
    };
    inPreload = run;

    await run(
      'window.modsSleepNotified = 0; window.IPC.showWindowsNotification = async () => { window.modsSleepNotified += 1; }; true'
    );
    await run(
      "window.Events.setSystemTraySetting('MinimizeToSystemTray').then(() => true)"
    );
    await run("window.SignalContext.executeMenuRole('close').then(() => true)");
    await run(
      "Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); true"
    );
    assert.isTrue(
      await page.evaluate(() =>
        document.documentElement.hasAttribute('data-studio-asleep')
      ),
      'uyku başlamadı'
    );

    const before = (await appLog()).split(SHOWN).length;
    await other.sendText(desktop, 'Uykuda bildirim');
    const deadline = Date.now() + 20000;
    let count = 0;
    while (count === 0 && Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 500));
      // oxlint-disable-next-line no-await-in-loop
      count = Number(await run('window.modsSleepNotified'));
    }
    assert.isAbove(count, 0, 'uykudayken bildirim üretilmedi');
    assert.isAbove((await appLog()).split(SHOWN).length, before);
    assert.isTrue(
      await page.evaluate(() =>
        document.documentElement.hasAttribute('data-studio-asleep')
      )
    );
  });
});
