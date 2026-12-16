// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  MAX_STARRED,
  compileChatThemeCss,
  contrastText,
  findSnippet,
  sanitizeChatColors,
  sanitizeSnippets,
  sanitizeStarred,
  toggleStarred,
} from '../../../mods/organize/logic.std.ts';

describe('mods/organize/logic', () => {
  describe('sohbet teması', () => {
    it('sadece #rrggbb renkleri kabul eder', () => {
      assert.deepEqual(
        sanitizeChatColors({
          background: '#ABCDEF',
          incoming: 'url(http://x)',
          outgoing: 'red; } body { display:none',
          extra: '#000000',
        }),
        { background: '#abcdef' }
      );
      assert.deepEqual(sanitizeChatColors('nope'), {});
    });

    it('balon rengine göre okunur yazı rengi seçer', () => {
      assert.strictEqual(contrastText('#ffffff'), '#000000');
      assert.strictEqual(contrastText('#2c6bed'), '#ffffff');
      assert.strictEqual(contrastText('#effdde'), '#000000');
    });

    it('CSS sohbet paneline kapsamlı ve güvenli üretilir', () => {
      const css = compileChatThemeCss({
        outgoing: '#000000',
        incoming: '}{',
      });
      assert.include(css, 'html body .ConversationPanel');
      assert.include(css, 'module-message__container--outgoing');
      assert.include(css, 'color: #ffffff');
      assert.notInclude(css, 'incoming');
      assert.strictEqual(compileChatThemeCss(undefined), '');
    });
  });

  describe('yıldızlar', () => {
    const entry = { id: 'm1', conversationId: 'c1', sentAt: 1 };

    it('ekler ve ikinci kez kaldırır', () => {
      const once = toggleStarred([], entry);
      assert.deepEqual(once, [entry]);
      assert.deepEqual(toggleStarred(once, entry), []);
    });

    it('bozuk kayıtları atar ve üst sınırı uygular', () => {
      assert.deepEqual(
        sanitizeStarred([entry, { id: 'x' }, 'y', { ...entry, id: '<b>' }]),
        [entry]
      );
      const many = Array.from({ length: MAX_STARRED + 5 }, (_, i) => ({
        ...entry,
        id: `m${i}`,
      }));
      assert.lengthOf(
        toggleStarred(many, { ...entry, id: 'new' }),
        MAX_STARRED
      );
    });
  });

  describe('metin kısayolları', () => {
    const snippets = sanitizeSnippets({
      adres: 'Atatürk Cad. No:1',
      'kötü anahtar': 'x',
      boş: '',
    });

    it('geçersiz kısayolları atar', () => {
      assert.deepEqual(Object.keys(snippets), ['adres']);
    });

    it('imleçten önceki /tetik kelimesini bulur', () => {
      assert.deepEqual(findSnippet('Gel: /adres', snippets), {
        start: 5,
        length: 6,
        text: 'Atatürk Cad. No:1',
      });
      assert.deepEqual(findSnippet('/adres', snippets)?.start, 0);
    });

    it('URL içinde, bilinmeyen tetikte veya prototip adında genişlemez', () => {
      assert.isUndefined(findSnippet('site.com/adres', snippets));
      assert.isUndefined(findSnippet('/yok', snippets));
      assert.isUndefined(findSnippet('/constructor', snippets));
      assert.isUndefined(findSnippet('/adres ', snippets));
    });
  });
});
