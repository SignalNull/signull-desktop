// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Kilit" bölümü (2. tur) gerçek uygulamada: desen (klavyeyle), sohbet kilidi,
// gizli sohbet klasörü, sahte parola ve hatalı deneme uyarısı. Ekran
// görüntüsü sadece MODS_SCREENSHOT_DIR verilirse ve sadece sayfadan alınır.
import { join } from 'node:path';
import { assert } from 'chai';

import type { PrimaryDevice } from '@signalapp/mock-server';
import type { Locator, Page } from 'playwright';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  getLeftPane,
  getTimelineMessageWithText,
} from '../../helpers.node.ts';

const APP_PASSWORD = 'Uygulama-Parolasi-42';
const DECOY_PASSWORD = 'Sahte-Parola-77';
const LOCKED_TEXT = 'Kilitli sohbetteki gizli mesaj';
const HIDDEN_TEXT = 'Gizli klasördeki mesaj';
const PATTERN = [1, 2, 5, 8];

async function openSection(page: Page, name: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
  const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
  await drawer.getByRole('button', { name, exact: true }).click();
  const section = page.getByRole('dialog', { name, exact: true });
  await section.waitFor();
  return section;
}

async function closeSection(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
}

/** Deseni sadece klavyeyle çizer (Enter ile nokta seçimi). */
async function drawPattern(scope: Locator): Promise<void> {
  for (const index of PATTERN) {
    // oxlint-disable-next-line no-await-in-loop
    await scope
      .getByRole('button', { name: `Nokta ${index + 1}`, exact: true })
      .press('Enter');
  }
}

describe('mods/security/lock2', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 4);

  let bootstrap: Bootstrap;
  let app: App;

  beforeEach(async () => {
    bootstrap = new Bootstrap({ contactCount: 2 });
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('desen, sohbet kilidi, gizli klasör, sahte parola ve uyarı', async () => {
    const { contacts, desktop } = bootstrap;
    const [lockedFriend, hiddenFriend] = contacts as [
      PrimaryDevice,
      PrimaryDevice,
    ];
    const page = await app.getWindow();
    const leftPane = getLeftPane(page);
    const lockedRow = leftPane.getByTestId(lockedFriend.device.aci);
    const hiddenRow = leftPane.getByTestId(hiddenFriend.device.aci);
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `lock2-${name}.png`) });
      }
    };

    await lockedFriend.sendText(desktop, LOCKED_TEXT);
    await hiddenFriend.sendText(desktop, HIDDEN_TEXT);
    await lockedRow.waitFor();
    await hiddenRow.waitFor();

    // Uygulama kilidini etkinleştir (1. tur bölümü).
    let section = await openSection(page, 'Güvenlik ve depolama');
    await section.getByLabel('Parola (en az 6 karakter)').fill(APP_PASSWORD);
    await section.getByText('Parola gücü:').waitFor();
    await section.getByLabel('Parola tekrar').fill(APP_PASSWORD);
    await section
      .getByRole('button', { name: 'Kilidi etkinleştir' })
      .press('Enter');
    await section.getByText('Uygulama kilidi açıldı').waitFor();
    await closeSection(page);

    // Kilit bölümü: Windows Hello durumu açıkça yazılır.
    await clickOnConversation(page, lockedFriend);
    await getTimelineMessageWithText(page, LOCKED_TEXT).waitFor();
    section = await openSection(page, 'Kilit');
    await section.getByText(/^Durum: (?!denetleniyor)/).waitFor();

    // 2: deseni klavyeyle iki kez çiz ve kaydet.
    await drawPattern(section);
    await section.getByRole('button', { name: 'Devam' }).press('Enter');
    await drawPattern(section);
    await section.locator('#ModsLock__PatternAppPassword').fill(APP_PASSWORD);
    await section.getByRole('button', { name: 'Deseni kaydet' }).press('Enter');
    await section.getByText('Desen kaydedildi').waitFor();

    // 7: üç hatalı denemede uyarı.
    await section
      .getByLabel('Hatalı deneme uyarısı (açılışta)')
      .selectOption('3');

    // 187: sahte parola.
    await section.locator('#ModsLock__decoyCurrent').fill(APP_PASSWORD);
    await section.locator('#ModsLock__decoyNext').fill(DECOY_PASSWORD);
    await section.locator('#ModsLock__decoyConfirm').fill(DECOY_PASSWORD);
    await section
      .locator('form', { has: page.locator('#ModsLock__decoyNext') })
      .getByRole('button', { name: 'Ayarla', exact: true })
      .press('Enter');
    await section.getByText('Parola ayarlandı').waitFor();

    // 174: açık sohbeti kilitle; içerik hemen örtülür, önizleme maskelenir.
    await section
      .getByRole('switch', { name: /^Bu sohbeti kilitle/ })
      .press('Enter');
    await section.getByText('Sohbet kilitlendi').waitFor();
    await shot('0-section');
    await closeSection(page);
    const cover = page.getByRole('region', { name: 'Bu sohbet kilitli' });
    await cover.waitFor();
    await lockedRow.getByText('Kilitli sohbet').waitFor();
    assert.strictEqual(await lockedRow.getByText(LOCKED_TEXT).count(), 0);
    const coveredInert = await page.evaluate(() =>
      Array.from(
        // oxlint-disable-next-line no-undef -- tarayıcıda çalışır
        document.querySelectorAll('.Inbox__conversation-stack > *')
      )
        .filter(el => !el.classList.contains('ModsChatLock'))
        .every(el => el.hasAttribute('inert'))
    );
    assert.isTrue(coveredInert, 'örtülen sohbet içeriği inert olmalı');
    await shot('1-chat-locked');

    // 186: yanlış parola reddedilir, doğru parola açar.
    const coverInput = cover.getByLabel('Sohbet kilidi parolası');
    await coverInput.fill('yanlis-parola');
    await coverInput.press('Enter');
    await cover.getByText(/Parola yanlış/).waitFor();
    await coverInput.fill(APP_PASSWORD);
    await coverInput.press('Enter');
    await cover.waitFor({ state: 'hidden' });
    await getTimelineMessageWithText(page, LOCKED_TEXT).waitFor();

    // 175: ikinci sohbeti gizle; listeden kalkar, parolayla geri gelir.
    await clickOnConversation(page, hiddenFriend);
    section = await openSection(page, 'Kilit');
    await section
      .getByRole('button', { name: 'Seçili sohbeti gizle' })
      .press('Enter');
    await section.getByText('Sohbet gizlendi').waitFor();
    await hiddenRow.waitFor({ state: 'detached' });
    await section
      .getByLabel('Gizli sohbetleri göstermek için parola')
      .fill(APP_PASSWORD);
    await section
      .getByRole('button', { name: 'Gizli sohbetleri göster' })
      .press('Enter');
    await hiddenRow.waitFor();
    await section
      .getByRole('button', { name: 'Gizli sohbetleri tekrar gizle' })
      .press('Enter');
    await hiddenRow.waitFor({ state: 'detached' });
    await shot('2-hidden');

    // Kilitle; üç hatalı deneme.
    await closeSection(page);
    section = await openSection(page, 'Güvenlik ve depolama');
    await section.getByRole('button', { name: 'Şimdi kilitle' }).press('Enter');
    const lock = page.getByRole('dialog', { name: 'Signal kilitli' });
    await lock.waitFor();
    const lockInput = lock.getByLabel('Parola', { exact: true });
    for (let i = 0; i < 3; i += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await lockInput.fill(`yanlis-${i}`);
      // oxlint-disable-next-line no-await-in-loop
      await lockInput.press('Enter');
      // oxlint-disable-next-line no-await-in-loop
      await lock
        .getByText(`Son açılıştan beri hatalı deneme: ${i + 1}`)
        .waitFor();
    }
    await shot('3-locked');

    // 187: sahte parola uygulamayı açar ama kilitli ve gizli sohbetler yok,
    // uyarı da gösterilmez.
    await lockInput.fill(DECOY_PASSWORD);
    await lockInput.press('Enter');
    await lock.waitFor({ state: 'hidden' });
    await lockedRow.waitFor({ state: 'detached' });
    assert.strictEqual(await hiddenRow.count(), 0);
    assert.strictEqual(await page.locator('#ModsLockWarning').count(), 0);
    await closeSection(page);
    section = await openSection(page, 'Kilit');
    await section.getByText(/^Kapalı\. Kilit ekranında girilince/).waitFor();
    await shot('4-decoy');
    await closeSection(page);

    // Gerçek açılış (desen, klavyeyle): kilitli sohbet geri gelir, gizli değil;
    // sahte açılışta bildirilmeyen 3 deneme şimdi bildirilir.
    section = await openSection(page, 'Güvenlik ve depolama');
    await section.getByRole('button', { name: 'Şimdi kilitle' }).press('Enter');
    await lock.waitFor();
    await lock.getByText(/Son açılış: /).waitFor();
    await lock.getByRole('button', { name: 'Desenle aç' }).press('Enter');
    await drawPattern(lock);
    await lock.getByRole('button', { name: 'Deseni onayla' }).press('Enter');
    await lock.waitFor({ state: 'hidden' });
    const warning = page.locator('#ModsLockWarning');
    await warning
      .getByText('son açılıştan beri 3 başarısız kilit açma denemesi oldu')
      .waitFor();
    await lockedRow.waitFor();
    assert.strictEqual(await hiddenRow.count(), 0);
    await shot('5-real');
    // Kilit 'Güvenlik ve depolama' bölümünden verildi; önce o diyaloğu kapat.
    await closeSection(page);
    await warning.getByRole('button', { name: 'Tamam' }).click();
    await warning.waitFor({ state: 'detached' });
  });
});
