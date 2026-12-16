// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Gruplar bölümü gerçek uygulamada: sahte grup kurulur, üyeler mesaj atar;
// takma ad zaman tünelinde görünür (159), üye listesi aranır (160), en aktif
// üyeler sayılır (161), kişinin mesajları listelenip birine gidilir (162),
// sistem mesajı türü ve VIP ayarları kalıcı olur (169, 99).
// Ekran görüntüsü: MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  createGroup,
  getLeftPane,
  getTimelineMessageWithText,
  sendTextMessage,
} from '../../helpers.node.ts';

describe('mods/groups', function (this: Mocha.Suite) {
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

  it('takma ad, üye listesi, istatistik ve kişi filtresi çalışır', async () => {
    const { contacts, desktop, phone } = bootstrap;
    const [first, second] = contacts as [PrimaryDevice, PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `groups-${name}.png`) });
      }
    };

    // Grup, masaüstü storage'a yazmadan önce kurulmalı (mock sunucu kısıtı).
    const members = [first, second];
    const group = await createGroup(phone, members, 'Mod Grup Testi');

    const send = (from: PrimaryDevice, text: string) =>
      sendTextMessage({ from, to: { group, members }, text, desktop });
    await send(first, 'Birinci mesaj A');
    await send(first, 'Birinci mesaj B');
    await send(second, 'İkinci kişinin mesajı');

    await getLeftPane(page).locator(`[data-testid="${group.id}"]`).click();
    await getTimelineMessageWithText(page, 'İkinci kişinin mesajı').waitFor();

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Gruplar' }).click();
    const section = page.getByRole('dialog', { name: 'Gruplar' });
    await section.getByText('Mod Grup Testi: 3 üye').waitFor();

    // Not: çekirdek ModsDrawer__Overlay bölüm diyaloğunun üstünde kalıp
    // fareyi yutuyor; bildirimler testindeki gibi klavyeyle etkileşiyoruz.

    // 160: arama
    const memberList = section.getByRole('list', { name: 'Grup üyeleri' });
    await section
      .getByLabel('Üye ara')
      .fill(second.profileName.toLocaleUpperCase('tr'));
    await memberList.getByText(second.profileName).waitFor();
    await memberList
      .getByText(first.profileName)
      .waitFor({ state: 'detached' });
    await section.getByLabel('Üye ara').fill('');
    await section.getByLabel('Sırala').selectOption('joined');

    // 159: yerel takma ad zaman tünelinde adın yanında görünür
    const aliasInput = section.getByLabel(`${first.profileName} için takma ad`);
    await aliasInput.fill('Patron');
    await aliasInput.press('Enter');
    await page
      .locator('.module-message__author', {
        hasText: `${first.profileName} (Patron)`,
      })
      .first()
      .waitFor();

    // 169 + 99: ayarlar kalıcı olur
    const joinBox = section.getByRole('checkbox', {
      name: 'Katıldı / eklendi / davet edildi',
    });
    await joinBox.press('Space');
    await section
      .getByRole('checkbox', {
        name: 'Katıldı / eklendi / davet edildi',
        checked: true,
      })
      .waitFor();
    const vipBox = memberList
      .getByRole('listitem')
      .filter({ hasText: second.profileName })
      .getByRole('checkbox', { name: 'VIP' });
    await vipBox.press('Space');
    await memberList
      .getByRole('listitem')
      .filter({ hasText: second.profileName })
      .getByRole('checkbox', { name: 'VIP', checked: true })
      .waitFor();

    // 161: en aktif üyeler
    await section
      .getByRole('button', { name: 'Hesapla', exact: true })
      .press('Enter');
    const activity = section.getByRole('list', { name: 'En aktif üyeler' });
    await activity
      .getByRole('listitem')
      .first()
      .filter({ hasText: `${first.profileName}: 2 mesaj` })
      .waitFor();
    await activity.getByText(`${second.profileName}: 1 mesaj`).waitFor();
    await shot('1-section');

    // 162: kişi bazlı filtre, sonuca gidince panel kapanır
    await memberList
      .getByRole('button', { name: `${first.profileName}: mesajları` })
      .press('Enter');
    const personList = section.getByRole('list', {
      name: 'Kişinin mesajları',
    });
    await personList.getByText('Birinci mesaj A').waitFor();
    await personList.getByText('Birinci mesaj B').waitFor();
    await personList
      .getByText('İkinci kişinin mesajı')
      .waitFor({ state: 'detached' });
    await shot('2-person');
    await personList
      .getByRole('button', { name: /Birinci mesaj A/ })
      .press('Enter');
    await section.waitFor({ state: 'hidden' });
    await getTimelineMessageWithText(page, 'Birinci mesaj A').waitFor();
    await shot('3-timeline');
  });
});
