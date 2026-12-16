// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  highlightCodeNode,
  resolveLang,
  tokenize,
} from '../../../mods/messages/highlight.std.ts';
import type { Token } from '../../../mods/messages/highlight.std.ts';
import {
  clampReadMoreLimit,
  modReadMoreLimit,
  readMessagesPrefs,
  setMessagesPrefs,
} from '../../../mods/messages/prefs.std.ts';
import {
  countText,
  findContacts,
  reactionTitle,
} from '../../../mods/messages/text.std.ts';

const join = (tokens: ReadonlyArray<Token>) => tokens.map(t => t.text).join('');
const typesOf = (tokens: ReadonlyArray<Token>, type: Token['type']) =>
  tokens.filter(t => t.type === type).map(t => t.text);

describe('mods/messages', () => {
  describe('prefs', () => {
    it('varsayılan kapalı, eşik güvenilmeyen değerde sınırlanır', () => {
      const prefs = readMessagesPrefs(() => undefined);
      assert.isFalse(prefs.readMore);
      assert.isFalse(prefs.confetti);
      assert.equal(prefs.readMoreLimit, 800);
      assert.equal(clampReadMoreLimit('9999'), 800);
      assert.equal(clampReadMoreLimit(Number.NaN), 800);
      assert.equal(clampReadMoreLimit(5), 100);
      assert.equal(clampReadMoreLimit(1e9), 20_000);
      // "true" dizesi açık sayılmaz.
      assert.isFalse(readMessagesPrefs(() => 'true').contacts);
    });

    it('eşik sadece açıkken Signal varsayılanını değiştirir', () => {
      const get = (on: boolean) => (key: string) =>
        (
          ({
            'messages.read-more': on,
            'messages.read-more-limit': 300,
          }) as Record<string, unknown>
        )[key];
      setMessagesPrefs(readMessagesPrefs(get(false)));
      assert.equal(modReadMoreLimit(800), 800);
      setMessagesPrefs(readMessagesPrefs(get(true)));
      assert.equal(modReadMoreLimit(800), 300);
      setMessagesPrefs(readMessagesPrefs(() => undefined));
    });
  });

  describe('findContacts', () => {
    it('telefon ve e-postayı bulur, metni bozmadan böler', () => {
      const text =
        'Ara: +90 532 123 45 67 ya da (555) 123-4567, yaz: ali.veli@ornek.com.tr. Tamam';
      const parts = findContacts(text);
      assert.equal(parts.map(p => p.text).join(''), text);
      assert.deepEqual(
        parts.filter(p => p.kind !== 'text'),
        [
          { kind: 'phone', text: '+90 532 123 45 67' },
          { kind: 'phone', text: '(555) 123-4567' },
          { kind: 'email', text: 'ali.veli@ornek.com.tr' },
        ]
      );
    });

    it('tarih, saat, kısa sayı ve e-posta içindeki rakamlar telefon sayılmaz', () => {
      for (const text of [
        '2024-01-15 10:30 toplantı',
        '15.01.2024 günü',
        'Sipariş 12345',
        'user12345678901@ornek.com',
        'kod 1234567',
      ]) {
        assert.notInclude(
          findContacts(text).map(p => p.kind),
          'phone',
          text
        );
      }
      assert.deepEqual(findContacts('a@b'), [{ kind: 'text', text: 'a@b' }]);
    });

    it('kötü niyetli uzun girdide hızlı kalır (ReDoS yok)', () => {
      const inputs = [
        `${'1'.repeat(19_000)}x`,
        `${'a.'.repeat(9_000)}@`,
        '1 '.repeat(9_000),
        'a@b.'.repeat(4_000),
      ];
      const started = Date.now();
      for (const input of inputs) {
        findContacts(input);
      }
      assert.isBelow(Date.now() - started, 500);
    });
  });

  it('countText: grafem ve kelime sayar', () => {
    assert.deepEqual(countText(''), { chars: 0, words: 0 });
    assert.deepEqual(countText('  merhaba   dünya \n'), {
      chars: 19,
      words: 2,
    });
    // Bayrak ve aile emojisi tek karakter sayılır.
    assert.deepEqual(countText('🇹🇷 👨‍👩‍👧'), { chars: 3, words: 2 });
  });

  it('reactionTitle: kendi adı "Sen", uzun listeyi kısaltır', () => {
    assert.equal(
      reactionTitle([{ title: 'Ali' }, { isMe: true, title: 'Ben' }]),
      'Ali, Sen'
    );
    const many = Array.from({ length: 18 }, (_, i) => ({ title: `K${i}` }));
    assert.match(reactionTitle(many), /, K14 ve 3 kişi daha$/);
  });

  describe('highlight', () => {
    it('dil adlarını çözer', () => {
      assert.equal(resolveLang('TS'), 'js');
      assert.equal(resolveLang('py'), 'python');
      assert.equal(resolveLang('zsh'), 'bash');
      assert.equal(resolveLang('constructor'), 'generic');
      assert.equal(resolveLang('rust'), 'generic');
    });

    it('js/ts: anahtar kelime, dize, sayı, yorum', () => {
      const code =
        // oxlint-disable-next-line no-template-curly-in-string -- kod örneği
        'const x = "a\\"b"; // not\nlet y = 0x1F + 2.5; /* çok\nsatır */ return `t${x}`;';
      const tokens = tokenize(code, 'js');
      assert.equal(join(tokens), code);
      assert.deepEqual(typesOf(tokens, 'keyword'), ['const', 'let', 'return']);
      // oxlint-disable-next-line no-template-curly-in-string -- kod örneği
      assert.deepEqual(typesOf(tokens, 'string'), ['"a\\"b"', '`t${x}`']);
      assert.deepEqual(typesOf(tokens, 'number'), ['0x1F', '2.5']);
      assert.deepEqual(typesOf(tokens, 'comment'), [
        '// not',
        '/* çok\nsatır */',
      ]);
    });

    it('json, python, bash', () => {
      const json = tokenize('{"a": -1.5, "b": [true, null]}', 'json');
      assert.deepEqual(typesOf(json, 'string'), ['"a"', '"b"']);
      assert.deepEqual(typesOf(json, 'number'), ['-1.5']);
      assert.deepEqual(typesOf(json, 'literal'), ['true', 'null']);

      const py = tokenize(
        'def f(x):  # yorum\n    return """çok\nsatır""" if x else None',
        'python'
      );
      assert.deepEqual(typesOf(py, 'keyword'), ['def', 'return', 'if', 'else']);
      assert.deepEqual(typesOf(py, 'comment'), ['# yorum']);
      assert.deepEqual(typesOf(py, 'string'), ['"""çok\nsatır"""']);
      assert.deepEqual(typesOf(py, 'literal'), ['None']);

      const sh = tokenize(
        // oxlint-disable-next-line no-template-curly-in-string -- kod örneği
        'if [ -n "$HOME" ]; then echo ${USER} $1 # yorum\nfi',
        'bash'
      );
      assert.deepEqual(typesOf(sh, 'keyword'), ['if', 'then', 'echo', 'fi']);
      // oxlint-disable-next-line no-template-curly-in-string -- kod örneği
      assert.deepEqual(typesOf(sh, 'variable'), ['${USER}', '$1']);
      assert.deepEqual(typesOf(sh, 'comment'), ['# yorum']);
      // URL içindeki # yorum değil.
      assert.deepEqual(
        typesOf(tokenize('curl a.b/c#x', 'bash'), 'comment'),
        []
      );
    });

    it('kapanmamış dize/yorum ve kötü niyetli girdi doğrusal kalır', () => {
      for (const lang of ['js', 'json', 'python', 'bash', 'generic'] as const) {
        for (const code of [
          '"'.repeat(19_000),
          '/*'.repeat(9_000),
          `${'\\'.repeat(19_999)}"`,
          '${'.repeat(9_000),
          "'''".repeat(6_000),
        ]) {
          const started = Date.now();
          assert.equal(join(tokenize(code, lang)), code);
          assert.isBelow(Date.now() - started, 200, lang);
        }
      }
      const huge = 'x'.repeat(30_000);
      assert.deepEqual(tokenize(huge, 'js'), [{ type: 'plain', text: huge }]);
    });

    it('çitli blok: dil satırı ve çitler soluk, metin aynı', () => {
      const node = '```py\nprint("hi")\n```';
      const tokens = highlightCodeNode(node);
      assert.equal(join(tokens), node);
      assert.deepEqual(typesOf(tokens, 'fence'), ['```py\n', '```']);
      assert.deepEqual(typesOf(tokens, 'string'), ['"hi"']);

      // Satır içi blok: dil yok, genel kurallar.
      const inline = highlightCodeNode('```const x = 1;```');
      assert.deepEqual(typesOf(inline, 'fence'), ['```', '```']);
      assert.deepEqual(typesOf(inline, 'keyword'), ['const']);
    });
  });
});
