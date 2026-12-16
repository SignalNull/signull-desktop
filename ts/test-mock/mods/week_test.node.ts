// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';
import { Bootstrap } from '../bootstrap.node.ts';
import {
  waitForEnabledComposer,
  typeIntoInput,
  clickOnConversation,
  getTimelineMessageWithText,
} from '../helpers.node.ts';
import type { PrimaryDevice } from '@signalapp/mock-server';

const QUEUE = 400;
const WEEK = 7 * 24 * 3600000;
describe('SigNull senkronizasyon', function (this: Mocha.Suite) {
  this.timeout(240000);
  it('geri alma taslağı korur, onay tek mesaj gönderir', async () => {
    const bootstrap = new Bootstrap();
    await bootstrap.init();
    try {
      await writeFile(
        join(bootstrap.getAbsoluteAttachmentPath(''), '..', 'mods.json'),
        JSON.stringify({ 'studio.hold': true, 'studio.split': true })
      );
      const app = await bootstrap.link();
      try {
        const [friend, other] = bootstrap.contacts as [
          PrimaryDevice,
          PrimaryDevice,
        ];
        await friend.sendText(bootstrap.desktop, 'Önizleme');
        const page = await app.getWindow();
        await clickOnConversation(page, friend);
        const input = await waitForEnabledComposer(page);
        await typeIntoInput(input, 'Taslak testi', '');
        await input.press('Enter');
        const panel = page.getByRole('group', { name: 'Gönderim onayı' });
        await panel
          .getByRole('button', { name: 'Geri al' })
          .click({ timeout: 5000 });
        assert.equal(await input.innerText(), 'Taslak testi');
        assert.equal(
          await getTimelineMessageWithText(page, 'Taslak testi').count(),
          0
        );
        await input.press('Enter');
        await panel
          .getByRole('button', { name: 'Gönder', exact: true })
          .click({ timeout: 5000 });
        const message = getTimelineMessageWithText(page, 'Taslak testi');
        await message.waitFor({ timeout: 5000 });
        assert.equal(await message.count(), 1);
        for (let i = 0; i < 55; i += 1) {
          // oxlint-disable-next-line no-await-in-loop
          await friend.sendText(bootstrap.desktop, 'Sayfa ' + i + '.');
        }
        // Liste önizlemesi son iletiyi gösterince hepsi işlenmiştir (zaman
        // çizelgesi alta kaymamış olabilir).
        await page
          .locator('.module-conversation-list__item--contact-or-conversation')
          .filter({ hasText: 'Sayfa 54.' })
          .waitFor();
        await page.setViewportSize({ width: 1350, height: 800 });
        await page
          .getByRole('button', { name: 'Yan yana', exact: true })
          .click();
        const draft = page.getByRole('textbox', { name: 'Geçici taslak' });
        await draft.fill('Bağımsız taslak', { timeout: 5000 });
        await other.sendText(bootstrap.desktop, 'İkinci sohbet açıldı');
        await clickOnConversation(page, other);
        await getTimelineMessageWithText(
          page,
          'İkinci sohbet açıldı'
        ).waitFor();
        assert.equal(await draft.inputValue(), 'Bağımsız taslak');
        assert.equal(
          (await (await waitForEnabledComposer(page)).innerText()).trim(),
          ''
        );
        // 161: ikinci panelde sayfalı geçmiş ve doğrudan gönderim
        const side = page.getByRole('complementary', { name: 'İkinci sohbet' });
        const history = side.getByRole('list', {
          name: 'İkinci sohbet geçmişi',
        });
        await history.getByText('Sayfa 54.', { exact: true }).waitFor();
        assert.equal(
          await history.getByText('Sayfa 0.', { exact: true }).count(),
          0
        );
        assert.isAtLeast(await history.getByRole('listitem').count(), 50);
        await side.getByRole('button', { name: 'Daha fazla yükle' }).click();
        await history.getByText('Sayfa 0.', { exact: true }).waitFor();
        await history.getByText('Taslak testi', { exact: true }).waitFor();
        await history.getByText('Önizleme', { exact: true }).waitFor();
        await side.getByRole('button', { name: 'Gönder', exact: true }).click();
    // studio.hold açık: panel de ana alan gibi onay ister.
    await side.getByRole('button', { name: 'Göndermeyi onayla' }).click();
        let received = '';
        // Okundu bilgileri gibi gövdesiz iletiler araya girer.
        for (let i = 0; i < 100 && received !== 'Bağımsız taslak'; i += 1) {
          // oxlint-disable-next-line no-await-in-loop
          received = (await friend.waitForMessage()).body;
        }
        assert.equal(received, 'Bağımsız taslak');
        await history.getByText('Bağımsız taslak', { exact: true }).waitFor();
        assert.equal(await draft.inputValue(), '');
        assert.equal(
          await getTimelineMessageWithText(page, 'Bağımsız taslak').count(),
          0
        );
        const shots = process.env.MODS_SCREENSHOT_DIR;
        if (shots) {
          await page.screenshot({ path: join(shots, 'side-chat.png') });
        }
      } finally {
        await app.close();
      }
    } finally {
      await bootstrap.teardown();
    }
  });
  it('yedi günlük kuyrukta yerel sohbeti açar ve son iletiyi işler', async () => {
    const bootstrap = new Bootstrap();
    await bootstrap.init();
    try {
      let app = await bootstrap.link();
      const { contacts, desktop, server } = bootstrap;
      const [local, remote] = contacts as [PrimaryDevice, PrimaryDevice];
      try {
        await local.sendText(desktop, 'Yerel kayıt');
        const page = await app.getWindow();
        await clickOnConversation(page, local);
        await getTimelineMessageWithText(page, 'Yerel kayıt').waitFor();
      } finally {
        await app.close();
      }
      const now = Date.now();
      const queue = await Promise.all(
        Array.from({ length: QUEUE }, (_, i) =>
          remote.encryptText(desktop, 'Sıra ' + i + '.', {
            timestamp: now - (QUEUE - i) * Math.floor(WEEK / QUEUE),
            sealed: true,
          })
        )
      );
      const sending = Promise.all(
        queue.map(message => server.send(desktop, message))
      );
      const start = performance.now();
      app = await bootstrap.startApp();
      try {
        const page = await app.getWindow();
        await clickOnConversation(page, local);
        await getTimelineMessageWithText(page, 'Yerel kayıt').waitFor();
        const elapsed = Math.round(performance.now() - start);
        // 181: yerel geçmiş, kuyruk boşalmadan (app-loaded gelmeden) görünmeli.
        const loadedFirst = await app.getPendingEventCount('app-loaded');
        await sending;
        await page
          .getByTestId(remote.device.aci)
          .filter({ hasText: 'Sıra ' + (QUEUE - 1) + '.' })
          .waitFor();
        assert.isAbove(elapsed, 0);
        process.stdout.write(
          'İlk kullanılabilir yerel sohbet (' +
            QUEUE +
            ' ileti): ' +
            elapsed +
            ' ms, kuyruk o anda ' +
            (loadedFirst ? 'bitmişti' : 'işleniyordu') +
            '\n'
        );
        assert.equal(
          loadedFirst,
          0,
          'yerel geçmiş kuyruk bittikten sonra açıldı'
        );
      } finally {
        await app.close();
      }
    } finally {
      await bootstrap.teardown();
    }
  });
});
