// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- evaluate/waitForFunction gövdeleri tarayıcıda çalışır

// Sohbet listesi modlarını gerçek uygulamada doğrular: etiket + şerit +
// filtre (13, 42), elle sıra (44), geri tuşu (37), dikey klasörler (8),
// otomatik gizlenen kenar çubuğu (7). Ekran görüntüsü: MODS_SCREENSHOT_DIR.
import { join } from 'node:path';
import { assert } from 'chai';
import type { Page } from 'playwright';

import type { PrimaryDevice } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { v4 as generateUuid } from 'uuid';
import { Proto, StorageState } from '@signalapp/mock-server';
import { uuidToBytes } from '../../../util/uuidToBytes.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const ITEM = '.module-conversation-list__item--contact-or-conversation';

// Not: bölüm diyaloğu çekirdek çekmecenin overlay'inin altında kalıyor
// (ModsDrawer__Overlay z-index 1000), fare tıklaması overlay'e gidiyor. Bu yüzden
// bölüm içinde dispatchEvent('click') kullanılıyor; bkz. rapor.
async function openSection(page: Page) {
  await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
  const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
  await drawer.getByRole('button', { name: 'Sohbet listesi' }).click();
  return page.getByRole('dialog', { name: 'Sohbet listesi' });
}

async function closeSection(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page
    .getByRole('dialog', { name: 'Hesaplar ve modlar' })
    .waitFor({ state: 'hidden' });
}

async function listedIds(page: Page): Promise<Array<string>> {
  return getLeftPane(page)
    .locator(ITEM)
    .evaluateAll(els => els.map(el => el.getAttribute('data-id') ?? ''));
}

describe('mods/chatlist', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 3);

  let bootstrap: Bootstrap;
  let app: App;
  let page: Page;
  const shot = async (name: string) => {
    const dir = process.env.MODS_SCREENSHOT_DIR;
    if (dir) {
      await page.screenshot({ path: join(dir, `chatlist-${name}.png`) });
    }
  };

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    // Depolama servisinde iki özel klasör: Signal klasör çubuğunu gösterir.
    const { phone } = bootstrap;
    let state = StorageState.getEmpty().updateAccount({
      profileKey: phone.profileKey.serialize(),
      givenName: phone.profileName,
    });
    for (const contact of bootstrap.contacts) {
      state = state.addContact(contact, {
        whitelisted: true,
        identityKey: contact.publicKey.serialize(),
        profileKey: contact.profileKey.serialize(),
        givenName: contact.profileName,
      });
    }
    for (const [name, position, individual] of [
      ['Kişiler', 1, true],
      ['Gruplar', 2, false],
    ] as const) {
      state = state.addRecord({
        type: Proto.ManifestRecord.Identifier.Type.CHAT_FOLDER,
        record: {
          chatFolder: {
            id: uuidToBytes(generateUuid()),
            folderType: Proto.ChatFolderRecord.FolderType.CUSTOM,
            name,
            position,
            showOnlyUnread: false,
            showMutedChats: true,
            includeAllIndividualChats: individual,
            includeAllGroupChats: !individual,
            includedRecipients: [],
            excludedRecipients: [],
            deletedAtTimestampMs: 0n,
          },
        },
      });
    }
    await phone.setStorageState(state);

    app = await bootstrap.link();
    page = await app.getWindow();

    // Eşitlenen klasörler gelince Signal bazen 'Gruplar' klasörünü seçili açıyor
    // (zamanlamaya bağlı); birebir sohbetleri görmek için 'Tüm sohbetler'e geç.
    await getLeftPane(page)
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first()
      .click();

    const { contacts, desktop } = bootstrap;
    const [first, second, third] = contacts as [
      PrimaryDevice,
      PrimaryDevice,
      PrimaryDevice,
    ];
    for (const [friend, text] of [
      [first, 'Birinci'],
      [second, 'İkinci'],
      [third, 'Üçüncü'],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await friend.sendText(desktop, text);
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await getLeftPane(page).getByTestId(friend.device.aci).waitFor();
    }
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('etiket, şerit, filtre, elle sıra ve geri tuşu', async () => {
    const [first, second] = bootstrap.contacts as [
      PrimaryDevice,
      PrimaryDevice,
    ];
    const firstItem = getLeftPane(page).getByTestId(first.device.aci);
    const firstId = (await firstItem.getAttribute('data-id')) ?? '';
    assert.isNotEmpty(firstId);

    await clickOnConversation(page, first);
    await getTimelineMessageWithText(page, 'Birinci').waitFor();

    let section = await openSection(page);
    for (const name of [
      'Etiketler ve renkli şeritler',
      'Elle sıralama',
      'Son sohbete dön',
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await section.getByRole('switch', { name }).dispatchEvent('click');
    }
    await section.getByLabel('Yeni etiket adı').fill('İş');
    await section.getByRole('button', { name: 'Ekle' }).dispatchEvent('click');
    await section.getByRole('checkbox', { name: 'İş' }).dispatchEvent('click');
    await shot('1-section');
    await closeSection(page);

    // 13: şerit
    await page.waitForFunction(
      id =>
        window.document
          .getElementById('signal-mods-chatlist-tags')
          ?.textContent?.includes(id),
      firstId
    );
    const stripe = await firstItem.evaluate(
      el => window.getComputedStyle(el).backgroundImage
    );
    assert.include(stripe, 'linear-gradient');

    // 42: filtre
    const toolbar = page.getByRole('toolbar', {
      name: 'Etikete göre filtrele',
    });
    assert.lengthOf(await listedIds(page), 3);
    await toolbar.getByRole('button', { name: 'İş' }).click();
    await page.waitForFunction(
      sel => window.document.querySelectorAll(sel).length === 1,
      ITEM
    );
    assert.deepEqual(await listedIds(page), [firstId]);
    await shot('2-filter');
    await toolbar.getByRole('button', { name: 'Tümü' }).click();
    await page.waitForFunction(
      sel => window.document.querySelectorAll(sel).length === 3,
      ITEM
    );

    // 44: elle sıra. "Birinci" en eski, en altta; yukarı taşı.
    const before = await listedIds(page);
    assert.strictEqual(before.at(-1), firstId);
    await page
      .getByRole('button', { name: 'Seçili sohbeti yukarı taşı' })
      .click();
    await page.waitForFunction(
      ([sel, id]) =>
        [...window.document.querySelectorAll(sel)]
          .at(1)
          ?.getAttribute('data-id') === id,
      [ITEM, firstId] as const
    );
    // Yeni mesaj gelse de elle sıra korunur.
    await second.sendText(bootstrap.desktop, 'Yeni mesaj');
    await getLeftPane(page)
      .getByTestId(second.device.aci)
      .getByText('Yeni mesaj')
      .waitFor();
    assert.strictEqual((await listedIds(page)).at(1), firstId);
    await shot('3-manual-order');

    // 37: geri tuşu
    await clickOnConversation(page, second);
    await getTimelineMessageWithText(page, 'Yeni mesaj').waitFor();
    await page.keyboard.press('Alt+ArrowLeft');
    await getTimelineMessageWithText(page, 'Birinci').waitFor();
    await clickOnConversation(page, second);
    await getTimelineMessageWithText(page, 'Yeni mesaj').waitFor();
    await page
      .getByRole('button', { name: 'Son sohbete dön (Alt+Sol)' })
      .click();
    await getTimelineMessageWithText(page, 'Birinci').waitFor();

    // Kapatınca Signal davranışı geri gelir.
    section = await openSection(page);
    await section
      .getByRole('switch', { name: 'Elle sıralama' })
      .dispatchEvent('click');
    await closeSection(page);
    await page.waitForFunction(
      ([sel, id]) =>
        [...window.document.querySelectorAll(sel)]
          .at(-1)
          ?.getAttribute('data-id') === id,
      [ITEM, firstId] as const
    );
  });

  it('dikey klasör çubuğu ve otomatik gizlenen kenar çubuğu', async () => {
    const folders = page.locator('.ModsChatlistFolders [role="group"]');
    await folders.waitFor();
    await shot('4-folders-horizontal');

    const section = await openSection(page);
    await section
      .getByRole('switch', { name: 'Dikey klasör çubuğu' })
      .dispatchEvent('click');
    await section
      .getByRole('switch', { name: 'Otomatik gizlenen kenar çubuğu' })
      .dispatchEvent('click');
    await closeSection(page);

    await page.waitForFunction(() =>
      window.document.body.classList.contains('mods-chatlist-autohide')
    );
    const direction = await folders.evaluate(
      el => window.getComputedStyle(el).flexDirection
    );
    assert.strictEqual(direction, 'column');

    const sidebar = page.locator('.NavSidebar:has(.module-left-pane)');
    // Fare panelden uzakta: daralmış.
    await page.mouse.move(1000, 400);
    await page.waitForFunction(() => {
      const el = window.document.querySelector(
        '.NavSidebar:has(.module-left-pane)'
      );
      return el != null && window.getComputedStyle(el).clipPath !== 'none';
    });
    await shot('5-autohide-collapsed');
    const collapsedClip = await sidebar.evaluate(
      el => window.getComputedStyle(el).clipPath
    );

    // Fare kenarda: açılır.
    const box = await sidebar.boundingBox();
    assert.isNotNull(box);
    await page.mouse.move((box?.x ?? 0) + 4, (box?.y ?? 0) + 200);
    await page.waitForTimeout(400);
    const openClip = await sidebar.evaluate(
      el => window.getComputedStyle(el).clipPath
    );
    assert.notStrictEqual(openClip, collapsedClip);
    await shot('6-autohide-open-vertical');
  });
});
