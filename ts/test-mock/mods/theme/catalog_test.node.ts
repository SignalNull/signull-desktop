// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Topluluk tema kataloğu: yerel imzalı katalog + sabitlenmiş TEST anahtarıyla
// göz at -> kur -> uygula -> güncelle -> kaldır. Ağa çıkmaz (yerel dosya).
// Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from 'chai';

import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';

// Sadece test anahtarı: uygulama bunu yalnızca MOCK_TEST + paketlenmemişken kabul eder.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const TEST_PUBLIC_KEY = Buffer.from(
  String(publicKey.export({ format: 'jwk' }).x),
  'base64url'
).toString('base64');

// 63: yayıncı anahtarları (yalnızca test).
const publishers = [0, 1].map(() => generateKeyPairSync('ed25519'));
const rawKey = (key: (typeof publishers)[number]['publicKey']) =>
  Buffer.from(String(key.export({ format: 'jwk' }).x), 'base64url').toString(
    'base64'
  );

async function publish(
  dir: string,
  version: string,
  outgoingBubble: string,
  publisher: 0 | 1 = 0
): Promise<void> {
  const theme = `${JSON.stringify({
    name: 'Deniz Test',
    author: 'Test',
    light: { outgoingBubble },
    dark: { outgoingBubble },
  })}\n`;
  await writeFile(join(dir, 'deniz.json'), theme);
  const sha256 = createHash('sha256').update(theme).digest('hex');
  const { privateKey: publisherKey, publicKey: publisherPublic } =
    publishers[publisher] ?? generateKeyPairSync('ed25519');
  const payload = JSON.stringify({
    format: 1,
    name: 'Test kataloğu',
    themes: [
      {
        id: 'deniz',
        name: 'Deniz Test',
        author: 'Test',
        version,
        description: 'Mavi balonlar',
        sha256,
        url: 'deniz.json',
        preview: { light: { outgoingBubble }, dark: { outgoingBubble } },
        publisherKey: rawKey(publisherPublic),
        publisherSignature: sign(
          null,
          Buffer.from(`signull-theme-v1\ndeniz\n${version}\n${sha256}`),
          publisherKey
        ).toString('base64'),
      },
    ],
  });
  const signature = sign(null, Buffer.from(payload), privateKey);
  await writeFile(
    join(dir, 'catalog.json'),
    JSON.stringify({ payload, signature: signature.toString('base64') })
  );
}

describe('mods/theme catalog', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 2);

  let bootstrap: Bootstrap;
  let app: App;
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mods-catalog-'));
    // Uygulama başlamadan: themes.main.ts bunu MOCK_TEST'te okur.
    process.env.MODS_THEME_TEST_CATALOG_KEY = TEST_PUBLIC_KEY;
    bootstrap = new Bootstrap();
    await bootstrap.init();
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    delete process.env.MODS_THEME_TEST_CATALOG_KEY;
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
    await rm(dir, { recursive: true, force: true });
  });

  it('katalogdan göz atılır, kurulur, güncellenir ve kaldırılır', async () => {
    const page = await app.getWindow();
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `catalog-${name}.png`) });
      }
    };
    const themeCss = () =>
      page.evaluate(
        // oxlint-disable-next-line no-undef
        () => document.getElementById('signal-mods-theme')?.textContent ?? ''
      );

    await publish(dir, '1.0.0', '#123456');

    await page.getByRole('button', { name: 'Hesaplar ve modlar' }).click();
    const drawer = page.getByRole('dialog', { name: 'Hesaplar ve modlar' });
    await drawer.getByRole('button', { name: 'Görünüm ve tema' }).click();
    const section = page.getByRole('dialog', { name: 'Görünüm ve tema' });
    const catalog = section.getByRole('group', { name: 'Topluluk kataloğu' });
    const store = section.getByRole('group', { name: 'Mağaza' });

    // Yerleşik temalar rozetli.
    await store
      .getByRole('button', { name: 'Telegram Blue, signal-mods, Yerleşik' })
      .waitFor();

    // 1) Göz at (yerel dosya yolu)
    await catalog
      .getByLabel('Katalog adresi (HTTPS veya yerel dosya yolu)')
      .fill(join(dir, 'catalog.json'));
    await catalog.getByRole('button', { name: 'Kataloğu aç' }).click();
    const list = catalog.getByRole('list', { name: 'Katalog: Test kataloğu' });
    await list.getByRole('listitem', { name: 'Deniz Test' }).waitFor();
    await shot('1-browse');

    // 2) Kur -> uygulanır, "Doğrulanmış (katalog)" rozeti
    await list.getByRole('button', { name: 'Deniz Test kur' }).click();
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme')
        ?.textContent?.includes('#123456')
    );
    const card = store.getByRole('button', {
      name: 'Deniz Test, Test, Doğrulanmış (katalog)',
    });
    await card.waitFor();
    assert.strictEqual(await card.getAttribute('aria-pressed'), 'true');
    await shot('2-installed');

    // 3) Yeni sürüm başka yayıncı anahtarıyla -> uyarı -> onaylı güncelleme
    await list.getByText(/^Yayıncı imzalı · /).waitFor();
    await publish(dir, '1.1.0', '#654321', 1);
    await catalog.getByRole('button', { name: 'Yenile' }).click();
    await list
      .getByRole('alert')
      .filter({ hasText: 'Yayıncı anahtarı, kurduğun' })
      .waitFor();
    await list
      .getByRole('button', { name: 'Deniz Test güncelle' })
      .filter({ hasText: 'Yeni yayıncı anahtarını onayla' })
      .waitFor();
    await list.getByRole('button', { name: 'Deniz Test güncelle' }).click();
    await page.waitForFunction(() =>
      // oxlint-disable-next-line no-undef
      document
        .getElementById('signal-mods-theme')
        ?.textContent?.includes('#654321')
    );
    await card.waitFor();

    // 4) Değiştirilmiş katalog reddedilir
    await writeFile(
      join(dir, 'catalog.json'),
      JSON.stringify({
        payload: JSON.stringify({ format: 1, name: 'Sahte', themes: [] }),
        signature: sign(null, Buffer.from('başka'), privateKey).toString(
          'base64'
        ),
      })
    );
    await catalog.getByRole('button', { name: 'Yenile' }).click();
    await catalog
      .getByRole('alert')
      .filter({ hasText: 'imzası geçersiz' })
      .waitFor();

    // 5) Kaldır (mağaza satırından) -> Signal varsayılanına döner
    await section.getByRole('button', { name: 'Kaldır', exact: true }).click();
    await card.waitFor({ state: 'detached' });
    assert.notInclude(await themeCss(), 'Deniz Test');
    await shot('3-removed');
  });
});
