// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// "Aramalar" bölümünün gerçek uygulamada çalıştığını doğrular. Ekran
// görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { join } from 'node:path';
import { assert } from 'chai';
import { expect } from 'playwright/test';

import type { PrimaryDevice } from '@signalapp/mock-server';
import { Proto } from '@signalapp/mock-server';
import * as durations from '../../../util/durations/index.std.ts';
import { uuidToBytes } from '../../../util/uuidToBytes.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import { clickOnConversation } from '../../helpers.node.ts';

// Signal arayüzü sistem diline göre İngilizce veya Türkçe açılabilir.
const START_CALL = /^(Start a call|Bir arama başlat)$/;
const START = /^(Start|Başlat)$/;
const MIC_ON = /^(Mute mic|Mikrofonu kapat)$/;
const MIC_OFF = /^(Unmute mic|Mikrofonu aç)$/;

describe('mods/calls', function (this: Mocha.Suite) {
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

  // Telefondan "şu arama oldu" senkron mesajı: Signal bunu call history'ye yazar.
  async function syncIncomingAudioCall(
    friend: PrimaryDevice,
    timestamp: number,
    accepted: boolean
  ): Promise<void> {
    const { desktop, phone } = bootstrap;
    const Event = Proto.SyncMessage.CallEvent.Event;
    await phone.sendRaw(
      desktop,
      {
        content: {
          syncMessage: {
            content: {
              callEvent: {
                conversationId: uuidToBytes(friend.device.aci),
                callId: BigInt(timestamp),
                timestamp: BigInt(timestamp),
                type: Proto.SyncMessage.CallEvent.Type.AUDIO_CALL,
                direction: Proto.SyncMessage.CallEvent.Direction.INCOMING,
                event: accepted ? Event.ACCEPTED : Event.NOT_ACCEPTED,
              },
            },
            read: null,
            stickerPackOperation: null,
            viewed: null,
            padding: null,
          },
        },
        pniSignatureMessage: null,
        senderKeyDistributionMessage: null,
      },
      { timestamp }
    );
  }

  async function openSection(page: Awaited<ReturnType<App['getWindow']>>) {
    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Aramalar' }).click();
    return { drawer, section: page.getByRole('dialog', { name: 'Aramalar' }) };
  }

  it('istatistik, bas-konuş tuşu ve eşik ayarı', async () => {
    const [friend] = bootstrap.contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;

    const now = bootstrap.getTimestamp();
    await syncIncomingAudioCall(friend, now - 2000, true);
    await syncIncomingAudioCall(friend, now - 1000, false);

    const { drawer, section } = await openSection(page);

    // Varsayılan: hepsi kapalı.
    for (const name of [
      'Arama istatistikleri',
      'Bas-konuş',
      'Sessizlik önerisi',
    ]) {
      assert.equal(
        // oxlint-disable-next-line no-await-in-loop -- sırayla kontrol
        await section
          .getByRole('switch', { name })
          .getAttribute('aria-checked'),
        'false'
      );
    }

    await section.getByRole('switch', { name: 'Arama istatistikleri' }).click();
    const stats = section.getByLabel('Arama özeti');
    await stats.getByText('Toplam').waitFor();
    const statText = async () => (await stats.textContent()) ?? '';
    // İki senkron arama: biri cevaplandı, biri cevapsız.
    await expect(stats).toContainText('Toplam2', { timeout: 15_000 });
    assert.include(await statText(), 'Cevapsız1 (%50)');
    assert.include(await statText(), 'Sesli2');
    const row = section
      .getByRole('table', { name: 'Kişi başına aramalar' })
      .locator('tbody tr')
      .first();
    // Profil adı henüz çekilmemiş olabilir (başlık numara olur); sayılar: 2 arama, 1 cevapsız.
    assert.match((await row.textContent()) ?? '', /21-$/);

    await section.getByRole('switch', { name: 'Bas-konuş' }).click();
    await section.getByText('F8').waitFor();
    await section.getByRole('button', { name: 'Tuş ata' }).click();
    await page.keyboard.press('Shift');
    await section.getByRole('alert').getByText('kullanılamaz').waitFor();
    await section.getByRole('button', { name: 'Tuş ata' }).click();
    await page.keyboard.press('v');
    await section.locator('kbd', { hasText: 'V' }).waitFor();

    await section.getByRole('switch', { name: 'Sessizlik önerisi' }).click();
    await section.getByRole('radio', { name: 'Yüksek' }).click();
    assert.equal(
      await section
        .getByRole('radio', { name: 'Yüksek' })
        .getAttribute('aria-checked'),
      'true'
    );
    if (shotDir) {
      await page.screenshot({ path: join(shotDir, 'calls-1-bolum.png') });
    }

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
  });

  // Karşı taraf hiç cevap vermez; giden arama "çalıyor" durumundayken de
  // Signal'in activeCallState'i Active olur ve mute akışı çalışır.
  it('sahte aramada bas-konuş ve sessizlik önerisi', async () => {
    const [friend] = bootstrap.contacts as [PrimaryDevice];
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;

    const { drawer, section } = await openSection(page);
    await section.getByRole('switch', { name: 'Bas-konuş' }).click();
    await section.getByRole('button', { name: 'Tuş ata' }).click();
    await page.keyboard.press('v');
    await section.locator('kbd', { hasText: 'V' }).waitFor();
    await section.getByRole('switch', { name: 'Sessizlik önerisi' }).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    // Mikrofon izni penceresi çıkmasın (Signal'in CI yardımcısı).
    await app.enableMedia();
    await friend.sendText(bootstrap.desktop, 'merhaba');
    await clickOnConversation(page, friend);
    await page.getByLabel(START_CALL).click();
    await page
      .locator('.CallControls')
      .getByRole('button', { name: START })
      .click();
    await page.locator('.module-ongoing-call__footer').waitFor();

    // Bas-konuş açık: arama başlarken mikrofon kapatılır.
    await page.getByLabel(MIC_OFF).waitFor();

    // Yazı alanı odaktaysa tuş yok sayılır; odağı bırak.
    await page
      .locator(':focus')
      .evaluateAll(els =>
        els.forEach(el => (el as { blur?: () => void }).blur?.())
      );
    await page.keyboard.down('v');
    await page.getByLabel(MIC_ON).waitFor();

    // Tuş basılıyken mikrofon açık ama ses yok: 10 sn sonra öneri gelir.
    const prompt = page.getByRole('alertdialog', { name: 'Sessizlik önerisi' });
    await prompt.waitFor({ timeout: 20_000 });
    if (shotDir) {
      await page.screenshot({ path: join(shotDir, 'calls-2-oneri.png') });
    }
    await prompt.getByRole('button', { name: 'Sustur' }).click();
    await page.getByLabel(MIC_OFF).waitFor();
    await prompt.waitFor({ state: 'detached' });
    await page.keyboard.up('v');

    // Bırakınca kapalı kalır; tekrar bas/bırak çalışır.
    await page.keyboard.down('v');
    await page.getByLabel(MIC_ON).waitFor();
    await page.keyboard.up('v');
    await page.getByLabel(MIC_OFF).waitFor();

    await page.locator('.CallControls__JoinLeaveButton--hangup').click();
    await page.locator('.module-ongoing-call__footer').waitFor({
      state: 'detached',
    });
  });
});
