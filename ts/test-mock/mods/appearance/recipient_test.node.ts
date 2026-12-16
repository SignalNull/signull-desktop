// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır (getComputedStyle)

// Sunum profili (1), alıcı denetimi (21) ve gönderen gösterimi (22) gerçek
// uygulamada. Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';
import { StorageState } from '@signalapp/mock-server';
import type { PrimaryDevice } from '@signalapp/mock-server';
import type { Page } from 'playwright';

import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const NAMES = ['Mehmet Kaya', 'Ayşe Yılmaz', 'Ayse Yılmaz.'];

async function start(
  settings: Record<string, boolean>
): Promise<{ bootstrap: Bootstrap; contacts: ReadonlyArray<PrimaryDevice> }> {
  const bootstrap = new Bootstrap({
    contactCount: NAMES.length,
    contactNames: NAMES,
  });
  await bootstrap.init();
  // Adlar profil getirmesini beklemeden storage kaydından gelsin.
  let state = StorageState.getEmpty().updateAccount({
    profileKey: bootstrap.phone.profileKey.serialize(),
    givenName: bootstrap.phone.profileName,
  });
  for (const contact of bootstrap.contacts) {
    state = state.addContact(contact, {
      identityKey: contact.publicKey.serialize(),
      profileKey: contact.profileKey.serialize(),
      givenName: contact.profileName,
      whitelisted: true,
    });
  }
  await bootstrap.phone.setStorageState(state);
  await writeFile(
    join(bootstrap.getAbsoluteAttachmentPath(''), '..', 'mods.json'),
    JSON.stringify(settings)
  );
  return { bootstrap, contacts: bootstrap.contacts };
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.MODS_SCREENSHOT_DIR;
  if (dir) {
    await page.screenshot({ path: join(dir, `recipient-${name}.png`) });
  }
}

function filterOf(page: Page, selector: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate(element => getComputedStyle(element).filter);
}

describe('mods/appearance/recipient', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  it('iletmede benzer adı bekletir ve gönderen hesabı gösterir', async () => {
    const { bootstrap, contacts } = await start({
      'studio.recipient': true,
      'studio.identity': true,
    });
    try {
      const app = await bootstrap.link();
      try {
        const [friend, target] = contacts as [PrimaryDevice, PrimaryDevice];
        await friend.sendText(bootstrap.desktop, 'İletilecek metin');
        const page = await app.getWindow();
        await clickOnConversation(page, friend);
        const original = getTimelineMessageWithText(page, 'İletilecek metin');
        await original.hover();
        await original.getByRole('button', { name: 'Diğer eylemler' }).click();
        await page.getByRole('menuitem', { name: 'Yönlendir' }).click();

        const dialog = page.getByRole('dialog', { name: 'İlet:' });
        const banner = dialog.locator('.StudioRecipient');
        // 22: alıcı seçilmeden önce de hangi hesaptan gönderildiği görünür.
        await banner.getByText('Gönderen · Myself').waitFor();

        await dialog.getByRole('searchbox').fill('Ayşe');
        await dialog.getByText('Ayşe Yılmaz', { exact: true }).click();
        await banner.getByText(/Benzer ad var/).waitFor();
        await shot(page, 'forward-blocked');
        assert.isTrue(
          await dialog
            .getByRole('button', { name: 'İletiyi yönlendir' })
            .isEnabled(),
          'düzenleme adımı açık kalır'
        );
        await dialog.getByRole('button', { name: 'İletiyi yönlendir' }).click();
        const send = dialog.getByRole('button', { name: 'Devam' });
        assert.isTrue(await send.isDisabled(), 'onaysız gönderim kapalı');

        await banner.getByRole('button', { name: 'Alıcıyı doğrula' }).click();
        await banner.getByText(/Benzer ad var/).waitFor({ state: 'detached' });
        await send.click();
        await dialog.waitFor({ state: 'hidden' });

        const { body } = await target.waitForMessage();
        assert.strictEqual(body, 'İletilecek metin');
      } finally {
        await app.close();
      }
    } finally {
      await bootstrap.teardown();
    }
  });

  it('sunum profili mesaj metnini ve arama sonuçlarını maskeler', async () => {
    const { bootstrap, contacts } = await start({ 'studio.present': true });
    try {
      const app = await bootstrap.link();
      try {
        const [friend] = contacts as [PrimaryDevice];
        await friend.sendText(bootstrap.desktop, 'Gizli toplantı notu');
        const page = await app.getWindow();
        await clickOnConversation(page, friend);
        const message = getTimelineMessageWithText(page, 'Gizli toplantı notu');
        await message.waitFor();
        await page.mouse.move(1, 1);

        const bubble = '.ConversationView__timeline .module-message__container';
        assert.include(await filterOf(page, bubble), 'blur');
        await message.hover();
        assert.equal(await filterOf(page, bubble), 'none', 'hover açar');
        await page.mouse.move(1, 1);
        assert.include(await filterOf(page, bubble), 'blur');

        const search = page.getByRole('textbox', { name: 'Ara' });
        await search.fill('Ay');
        // Kişi sonuçları da sohbet satırıdır: gerçek ad yerine takma ad görünür.
        await getLeftPane(page).locator('[data-studio-alias]').nth(2).waitFor();
        assert.isFalse(
          await getLeftPane(page)
            .getByText('Ayşe Yılmaz', { exact: true })
            .first()
            .isVisible()
        );

        await search.fill('toplantı');
        const snippet = getLeftPane(page).locator(
          '.module-conversation-list__item--contact-or-conversation__content__message'
        );
        await snippet.first().waitFor({ state: 'attached' });
        assert.equal(
          await snippet
            .first()
            .evaluate(element => getComputedStyle(element).visibility),
          'hidden'
        );
        await shot(page, 'present-search');
      } finally {
        await app.close();
      }
    } finally {
      await bootstrap.teardown();
    }
  });
});
