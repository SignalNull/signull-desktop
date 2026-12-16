// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from 'chai';

import {
  compareVersions,
  parseCatalogSource,
  publisherFingerprint,
  publisherKeyChanged,
  publisherMessage,
  readLimited,
  resolveThemeUrl,
  sha256Hex,
  verifyCatalog,
  verifyThemeBytes,
} from '../../mods/theme-catalog.node.ts';
import type { FetchLike } from '../../mods/theme-catalog.node.ts';

// Sadece test anahtarı; uygulama kodunda yok.
function makeKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const { x } = publicKey.export({ format: 'jwk' });
  return {
    privateKey,
    pub: Buffer.from(String(x), 'base64url').toString('base64'),
  };
}

const enc = (text: string) => new Uint8Array(Buffer.from(text, 'utf8'));
const themeText = `${JSON.stringify({ name: 'Deniz', light: { accent: '#0a84ff' } })}\n`;
const themeBytes = enc(themeText);

function catalogWith(overrides: Record<string, unknown> = {}) {
  return {
    format: 1,
    name: 'Test kataloğu',
    themes: [
      {
        id: 'deniz',
        name: 'Deniz',
        author: 'Test',
        version: '1.0.0',
        sha256: sha256Hex(themeBytes),
        url: 'deniz.json',
        preview: { light: { accent: '#0a84ff' } },
        ...overrides,
      },
    ],
  };
}

function signed(
  key: ReturnType<typeof makeKey>,
  catalog: unknown,
  payload = JSON.stringify(catalog)
) {
  const signature = sign(null, Buffer.from(payload), key.privateKey);
  return enc(
    JSON.stringify({ payload, signature: signature.toString('base64') })
  );
}

describe('mods/theme-catalog', () => {
  const key = makeKey();

  it('geçerli imzalı kataloğu kabul eder', () => {
    const catalog = verifyCatalog(signed(key, catalogWith()), [key.pub]);
    assert.strictEqual(catalog.themes[0]?.id, 'deniz');
  });

  it('anahtarlardan biri tutarsa kabul eder (anahtar döndürme)', () => {
    const other = makeKey();
    verifyCatalog(signed(key, catalogWith()), [other.pub, key.pub]);
  });

  it('başka anahtarla imzalanmış kataloğu reddeder', () => {
    assert.throws(
      () => verifyCatalog(signed(makeKey(), catalogWith()), [key.pub]),
      /imzası geçersiz/
    );
  });

  it('imzadan sonra değiştirilmiş kataloğu reddeder', () => {
    const original = JSON.parse(
      Buffer.from(signed(key, catalogWith())).toString()
    ) as { payload: string; signature: string };
    const tampered = {
      ...original,
      payload: original.payload.replace('1.0.0', '9.0.0'),
    };
    assert.throws(
      () => verifyCatalog(enc(JSON.stringify(tampered)), [key.pub]),
      /imzası geçersiz/
    );
  });

  it('imzasız kataloğu ve anahtarsız uygulamayı reddeder', () => {
    assert.throws(
      () => verifyCatalog(enc(JSON.stringify(catalogWith())), [key.pub]),
      /imzalı biçimde değil/
    );
    assert.throws(
      () => verifyCatalog(signed(key, catalogWith()), []),
      /sabitlenmiş katalog anahtarı yok/
    );
  });

  it('256 KB üstü kataloğu reddeder', () => {
    const big = catalogWith({ description: 'x'.repeat(200) });
    const payload = JSON.stringify(big) + ' '.repeat(260 * 1024);
    assert.throws(
      () => verifyCatalog(signed(key, big, payload), [key.pub]),
      /256 KB/
    );
  });

  it('imzası geçerli ama şeması bozuk kataloğu reddeder', () => {
    for (const bad of [
      catalogWith({ id: '../evil' }),
      catalogWith({ sha256: 'abc' }),
      catalogWith({ preview: { light: { accent: 'url(https://x)' } } }),
      catalogWith({ script: 'alert(1)' }),
    ]) {
      assert.throws(
        () => verifyCatalog(signed(key, bad), [key.pub]),
        /içeriği geçersiz/
      );
    }
  });

  it('tema baytları: SHA eşleşmeli, 64 KB sınırı ve şema', () => {
    assert.strictEqual(
      verifyThemeBytes(themeBytes, sha256Hex(themeBytes)).name,
      'Deniz'
    );
    assert.throws(
      () => verifyThemeBytes(enc(`${themeText} `), sha256Hex(themeBytes)),
      /SHA-256/
    );
    const huge = enc(' '.repeat(65 * 1024));
    assert.throws(() => verifyThemeBytes(huge, sha256Hex(huge)), /64 KB/);
    const evil = enc(
      JSON.stringify({ name: 'x', light: { background: 'url(https://x)' } })
    );
    assert.throws(() => verifyThemeBytes(evil, sha256Hex(evil)), /geçersiz/);
  });

  it('sadece HTTPS ve yerel dosya adresine izin verir', () => {
    assert.throws(
      () => parseCatalogSource('http://example.com/c.json'),
      /HTTPS/
    );
    assert.throws(
      () => parseCatalogSource('ftp://example.com/c.json'),
      /HTTPS/
    );
    assert.throws(() => parseCatalogSource('catalog.json'), /geçersiz/);
    assert.strictEqual(
      parseCatalogSource('https://example.com/c.json').protocol,
      'https:'
    );
    assert.strictEqual(parseCatalogSource(tmpdir()).protocol, 'file:');

    const remote = new URL('https://example.com/themes/catalog.json');
    assert.strictEqual(
      resolveThemeUrl('deniz.json', remote).href,
      'https://example.com/themes/deniz.json'
    );
    assert.throws(
      () => resolveThemeUrl('http://example.com/deniz.json', remote),
      /HTTPS/
    );
    // Uzak katalog yerel dosya okutamaz.
    assert.throws(() => resolveThemeUrl('file:///etc/passwd', remote), /HTTPS/);
    const local = parseCatalogSource(join(tmpdir(), 'catalog.json'));
    assert.strictEqual(resolveThemeUrl('deniz.json', local).protocol, 'file:');
  });

  describe('readLimited (sahte fetch, ağ yok)', () => {
    const start = new URL('https://catalog.test/c.json');
    const fakeFetch =
      (routes: Record<string, () => Response>): FetchLike =>
      async url => {
        const route = routes[url];
        if (!route) {
          throw new Error(`beklenmeyen istek: ${url}`);
        }
        return route();
      };
    const redirect = (to: string) => () =>
      new Response(null, { status: 302, headers: { location: to } });

    it('gövdeyi okur ve https yönlendirmesini izler', async () => {
      const bytes = await readLimited(
        start,
        1024,
        fakeFetch({
          [start.href]: redirect('/moved.json'),
          'https://catalog.test/moved.json': () => new Response('{"a":1}'),
        })
      );
      assert.strictEqual(Buffer.from(bytes).toString(), '{"a":1}');
    });

    it("https'ten http'ye yönlendirmeyi reddeder", async () => {
      const promise = readLimited(
        start,
        1024,
        fakeFetch({ [start.href]: redirect('http://catalog.test/x') })
      );
      await assert.isRejected(promise, /Sadece HTTPS/);
    });

    it('yönlendirme sınırını uygular', async () => {
      const promise = readLimited(
        start,
        1024,
        fakeFetch({ [start.href]: redirect(start.href) })
      );
      await assert.isRejected(promise, /yönlendirme/);
    });

    it('bildirilen ve akan boyut sınırını uygular', async () => {
      await assert.isRejected(
        readLimited(
          start,
          10,
          fakeFetch({
            [start.href]: () =>
              new Response('x'.repeat(5), {
                headers: { 'content-length': '999' },
              }),
          })
        ),
        /en fazla/
      );
      await assert.isRejected(
        readLimited(
          start,
          10,
          fakeFetch({ [start.href]: () => new Response('x'.repeat(50)) })
        ),
        /en fazla/
      );
    });

    it('http adresine hiç istek atmaz', async () => {
      await assert.isRejected(
        readLimited(new URL('http://catalog.test/c.json'), 10, fakeFetch({})),
        /Sadece HTTPS/
      );
    });
  });

  describe('yayıncı imzası (63)', () => {
    const publisher = makeKey();
    const base = catalogWith().themes[0];
    if (!base) {
      throw new Error('test girdisi yok');
    }
    const publisherSignature = sign(
      null,
      publisherMessage(base),
      publisher.privateKey
    ).toString('base64');

    it('katalog imzası yayıncı anahtarını onaylar, tema imzası doğrulanır', () => {
      const catalog = verifyCatalog(
        signed(
          key,
          catalogWith({ publisherKey: publisher.pub, publisherSignature })
        ),
        [key.pub]
      );
      assert.strictEqual(catalog.themes[0]?.publisherKey, publisher.pub);
    });

    it('başka yayıncı anahtarıyla veya başka sürüm için imzayı reddeder', () => {
      assert.throws(
        () =>
          verifyCatalog(
            signed(
              key,
              catalogWith({
                publisherKey: makeKey().pub,
                publisherSignature,
              })
            ),
            [key.pub]
          ),
        /Yayıncı imzası geçersiz/
      );
      assert.throws(
        () =>
          verifyCatalog(
            signed(
              key,
              catalogWith({
                version: '1.0.1',
                publisherKey: publisher.pub,
                publisherSignature,
              })
            ),
            [key.pub]
          ),
        /Yayıncı imzası geçersiz/
      );
    });

    it('anahtar ve imza birlikte verilmeli', () => {
      assert.throws(
        () =>
          verifyCatalog(
            signed(key, catalogWith({ publisherKey: publisher.pub })),
            [key.pub]
          ),
        /içeriği geçersiz/
      );
    });

    it('kurulu yayıncı anahtarı değişince uyarır', () => {
      // Eski kayıt (alan yok): bilinmiyor, uyarı yok.
      assert.isFalse(publisherKeyChanged(undefined, publisher.pub));
      assert.isFalse(publisherKeyChanged(publisher.pub, publisher.pub));
      assert.isFalse(publisherKeyChanged(null, undefined));
      assert.isTrue(publisherKeyChanged(publisher.pub, makeKey().pub));
      assert.isTrue(publisherKeyChanged(publisher.pub, undefined));
      assert.isTrue(publisherKeyChanged(null, publisher.pub));
      assert.match(
        publisherFingerprint(publisher.pub),
        /^[0-9a-f]{4}( [0-9a-f]{4}){3}$/
      );
    });
  });

  it('sürüm karşılaştırması sayısaldır', () => {
    assert.strictEqual(compareVersions('1.2.10', '1.2.9'), 1);
    assert.strictEqual(compareVersions('1.0.0', '1.0.0'), 0);
    assert.strictEqual(compareVersions('0.9.9', '1.0.0'), -1);
  });

  it('scripts/theme-catalog.mjs: keygen -> add -> sign -> verify', function (this: Mocha.Context) {
    // Her komut tsx ile ayrı node süreci başlatır.
    this.timeout(60_000);
    const dir = mkdtempSync(join(tmpdir(), 'theme-catalog-'));
    try {
      const run = (...args: Array<string>) =>
        spawnSync(
          'node',
          ['--import=tsx', 'scripts/theme-catalog.mjs', ...args],
          { encoding: 'utf8' }
        );
      const keyPath = join(dir, 'test.pem');
      const publisherPath = join(dir, 'publisher.pem');
      const catalogPath = join(dir, 'catalog.json');
      const signedPath = join(dir, 'signed.json');
      writeFileSync(join(dir, 'deniz.json'), themeText);

      const keygen = run('keygen', '--key', keyPath);
      assert.strictEqual(keygen.status, 0, keygen.stderr);
      const publisherKeygen = run('keygen', '--key', publisherPath);
      assert.strictEqual(publisherKeygen.status, 0, publisherKeygen.stderr);
      const add = run(
        'add',
        catalogPath,
        join(dir, 'deniz.json'),
        '--url',
        'deniz.json',
        '--version',
        '1.0.0',
        '--key',
        keyPath,
        '--publisher',
        publisherPath
      );
      assert.strictEqual(add.status, 0, add.stderr);
      const signResult = run(
        'sign',
        catalogPath,
        '--out',
        signedPath,
        '--key',
        keyPath
      );
      assert.strictEqual(signResult.status, 0, signResult.stderr);
      const verifyResult = run('verify', signedPath, '--key', keyPath);
      assert.strictEqual(verifyResult.status, 0, verifyResult.stderr);
      assert.include(verifyResult.stdout, 'SHA-256 eşleşti');
      assert.include(verifyResult.stdout, 'yayıncı ');
      assert.notInclude(verifyResult.stdout, 'yayıncı imzası yok');

      // keygen var olan anahtarın üstüne yazmaz.
      assert.notStrictEqual(run('keygen', '--key', keyPath).status, 0);
      // Tema dosyası sonradan değişirse verify başarısız.
      writeFileSync(join(dir, 'deniz.json'), `${themeText} `);
      assert.notStrictEqual(
        run('verify', signedPath, '--key', keyPath).status,
        0
      );
      assert.isTrue(readFileSync(signedPath, 'utf8').includes('"signature"'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
