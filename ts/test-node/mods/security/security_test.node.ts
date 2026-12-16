// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  hashPassword,
  lockoutDelayMs,
  parsePasswordHash,
  validatePassword,
  verifyPassword,
} from '../../../mods/security/password.node.ts';
import { parseProxyUrl } from '../../../mods/security/proxyUrl.std.ts';
import { parseCleanupFilter } from '../../../mods/security/sql.std.ts';
import {
  parseProtectedChats,
  pickPresentingSource,
  toggleProtectedChat,
} from '../../../mods/security/types.std.ts';
import type { PresentableSource } from '../../../types/Calling.std.ts';

describe('mods/security', () => {
  describe('parola', () => {
    it('düz metin saklamaz, doğru parolayı kabul eder, yanlışı reddeder', async () => {
      const stored = await hashPassword('gizli-parola');
      assert.notInclude(JSON.stringify(stored), 'gizli-parola');
      assert.isTrue(await verifyPassword('gizli-parola', stored));
      assert.isFalse(await verifyPassword('gizli-parolA', stored));
    });

    it('her özet farklı salt kullanır', async () => {
      const [a, b] = await Promise.all([
        hashPassword('ayni-parola'),
        hashPassword('ayni-parola'),
      ]);
      assert.notEqual(a.salt, b.salt);
      assert.notEqual(a.hash, b.hash);
    });

    it('bozuk veya aşırı parametreli özeti reddeder', async () => {
      const stored = await hashPassword('gizli-parola');
      assert.deepEqual(parsePasswordHash(stored), stored);
      assert.isUndefined(parsePasswordHash({ ...stored, N: 2 ** 30 }));
      assert.isUndefined(parsePasswordHash({ ...stored, hash: 'kisa' }));
      assert.isUndefined(parsePasswordHash(null));
    });

    it('parola uzunluğunu doğrular', () => {
      assert.throws(() => validatePassword('12345'));
      assert.throws(() => validatePassword(123456));
      assert.throws(() => validatePassword('x'.repeat(257)));
      assert.strictEqual(validatePassword('123456'), '123456');
    });

    it('hatalı denemelerde bekleme süresi artar ve sınırlıdır', () => {
      assert.strictEqual(lockoutDelayMs(4), 0);
      assert.strictEqual(lockoutDelayMs(5), 30_000);
      assert.strictEqual(lockoutDelayMs(6), 60_000);
      assert.strictEqual(lockoutDelayMs(50), 15 * 60_000);
    });
  });

  describe('proxy', () => {
    it('desteklenen adresleri normalleştirir', () => {
      assert.deepEqual(parseProxyUrl(' socks5://127.0.0.1:9050 '), {
        ok: true,
        url: 'socks5://127.0.0.1:9050',
      });
      assert.deepEqual(parseProxyUrl('http://proxy.example:8080/'), {
        ok: true,
        url: 'http://proxy.example:8080',
      });
    });

    it('kimlik bilgisi, yol ve bilinmeyen protokolü reddeder', () => {
      assert.isFalse(parseProxyUrl('http://user:pass@proxy:8080').ok);
      assert.isFalse(parseProxyUrl('http://proxy:8080/yol').ok);
      assert.isFalse(parseProxyUrl('ftp://proxy:21').ok);
      assert.isFalse(parseProxyUrl('file:///etc/passwd').ok);
      assert.isFalse(parseProxyUrl(42).ok);
    });
  });

  describe('temizlik filtresi', () => {
    it('filtresiz isteği ve geçersiz değerleri reddeder', () => {
      assert.throws(() =>
        parseCleanupFilter({ conversationId: null, olderThan: null })
      );
      assert.throws(() => parseCleanupFilter({ conversationId: 5 }));
      assert.throws(() => parseCleanupFilter({ olderThan: -1 }));
      assert.throws(() =>
        parseCleanupFilter({ conversationId: 'x'.repeat(200) })
      );
      assert.deepEqual(parseCleanupFilter({ olderThan: 1000 }), {
        conversationId: null,
        olderThan: 1000,
      });
    });
  });

  describe('korumalı sohbetler ve ekran paylaşımı', () => {
    it('korumalı sohbet listesini temizler ve değiştirir', () => {
      assert.deepEqual(parseProtectedChats(['a', 3, '', 'b']), ['a', 'b']);
      assert.deepEqual(parseProtectedChats('a'), []);
      assert.deepEqual(toggleProtectedChat(['a'], 'b', true), ['a', 'b']);
      assert.deepEqual(toggleProtectedChat(['a', 'b'], 'a', false), ['b']);
      assert.deepEqual(toggleProtectedChat(['a'], 'a', true), ['a']);
    });

    it('ayara göre paylaşım kaynağı seçer', () => {
      const image = {
        src: '',
        width: 1,
        height: 1,
      } as unknown as PresentableSource['thumbnail'];
      const sources: ReadonlyArray<PresentableSource> = [
        {
          id: 'w1',
          name: 'Notepad',
          isScreen: false,
          thumbnail: image,
          appIcon: null,
        },
        {
          id: 's1',
          name: 'Ekran 1',
          isScreen: true,
          thumbnail: image,
          appIcon: null,
        },
      ];
      assert.strictEqual(pickPresentingSource(sources, 'screen', '')?.id, 's1');
      assert.strictEqual(
        pickPresentingSource(sources, 'name', 'note')?.id,
        'w1'
      );
      assert.isUndefined(pickPresentingSource(sources, 'name', 'yok'));
      assert.isUndefined(pickPresentingSource(sources, 'name', '  '));
      assert.isUndefined(pickPresentingSource(sources, 'off', 'note'));
    });
  });
});
