// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Bildirimler bölümü gerçek uygulamada: hızlı susturma Signal'in mute
// altyapısını kullanır, ayarlar kalıcı olur, sadece mention modu gerçek bir
// grup mesajında bildirimi bastırır. Ekran görüntüsü: MODS_SCREENSHOT_DIR=<klasör>.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  createGroup,
  getTimelineMessageWithText,
  sendTextMessage,
} from '../../helpers.node.ts';

const SUPPRESSED_LOG = 'sadece mention modu bildirimi bastırdı';

describe('mods/notifications', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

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

  it('hızlı susturma, ayarlar ve sadece mention modu çalışır', async () => {
    const { contacts, desktop, phone } = bootstrap;
    const [friend] = contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `notif-${name}.png`) });
      }
    };
    const appLog = async () => {
      try {
        return await readFile(join(bootstrap.logsDir, 'app.log'), 'utf8');
      } catch {
        return '';
      }
    };

    // Grup, masaüstü storage'a yazmadan önce kurulmalı (mock sunucu kısıtı).
    const members = [friend];
    const group = await createGroup(phone, members, 'Mod Bildirim Grubu');

    await friend.sendText(desktop, 'Bildirim testi');
    await clickOnConversation(page, friend);
    await getTimelineMessageWithText(page, 'Bildirim testi').waitFor();

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Bildirimler' }).click();
    const section = page.getByRole('dialog', { name: 'Bildirimler' });

    // 21: hızlı susturma Signal'in setMuteExpiration'ını kullanır
    // Sol paneldeki Signal'in kendi susturma ikonu (mute durumu Signal'in modelinden).
    const muteIcon = page.locator(
      '.module-conversation-list__item--contact-or-conversation__content__header__name__mute-icon'
    );
    // Not: çekirdek ModsDrawer__Overlay (z-index 1000) bölüm diyaloğunun
    // üstünde kalıyor ve fareyi yutuyor; bu yüzden klavyeyle etkileşiyoruz.
    const muteGroup = section.getByRole('group', { name: 'Sustur' });
    await muteGroup.getByRole('button', { name: '1 saat' }).press('Space');
    await muteIcon.first().waitFor();
    await section.getByText(/Muted until|sessize alındı/).waitFor();
    await shot('1-muted');
    await muteGroup.getByRole('button', { name: 'Sesi aç' }).press('Space');
    await section.getByText('Bildirimler açık').waitFor();
    await muteIcon.first().waitFor({ state: 'detached' });

    // 22, 27, 17: ayarlar
    const mentionSwitch = section.getByRole('switch', {
      name: 'Gruplarda sadece bahsedilince veya yanıtlanınca bildir',
    });
    await mentionSwitch.press('Space');
    await section.getByLabel('Bildirim sesi').selectOption('pop');
    await section.getByRole('button', { name: 'Dinle' }).press('Space');
    await section.getByLabel('Önizleme uzunluğu').selectOption('40');
    await section
      .getByRole('switch', { name: 'Bildirimde profil fotoğrafını gösterme' })
      .press('Space');
    // Ayarlar main'deki mods.json'a yazılıp geri yansıyınca iki anahtar da açık.
    await section.getByRole('switch', { checked: true }).nth(1).waitFor();
    await shot('2-section');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    // 22: mention içermeyen gerçek bir grup mesajı bastırılır
    assert.notInclude(await appLog(), SUPPRESSED_LOG);
    await sendTextMessage({
      from: friend,
      to: { group, members },
      text: 'Grupta mention yok',
      desktop,
    });
    const deadline = Date.now() + 20 * durations.SECOND;
    let log = '';
    while (Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop
      log = await appLog();
      if (log.includes(SUPPRESSED_LOG)) {
        break;
      }
      // oxlint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.include(log, SUPPRESSED_LOG);
    await shot('3-group');
  });
});
