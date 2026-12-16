// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import { BodyRange } from '../../../types/BodyRange.std.ts';
import {
  checkCustomCss,
  estimateIpcSize,
  findCodeBlocks,
  getModCodeBlockRanges,
  getModFlagOverride,
  hostOf,
  pushBounded,
  redactSecrets,
  setCodeBlocksEnabled,
  setModFlagOverrides,
} from '../../../mods/devtools/devtools.std.ts';

describe('mods/devtools', () => {
  describe('findCodeBlocks', () => {
    it('çitler dahil blokları bulur', () => {
      const text = 'a ```js\nx()\n``` b ```y```';
      assert.deepEqual(findCodeBlocks(text), [
        { start: 2, length: 13 },
        { start: 18, length: 7 },
      ]);
    });

    it('kapanmayan çiti yok sayar', () => {
      assert.deepEqual(findCodeBlocks('```açık kaldı'), []);
      assert.deepEqual(findCodeBlocks('düz metin'), []);
    });
  });

  describe('getModCodeBlockRanges', () => {
    afterEach(() => setCodeBlocksEnabled(false));

    it('kapalıyken hiçbir şey eklemez', () => {
      assert.deepEqual(getModCodeBlockRanges('```x```', 7), []);
    });

    it('açıkken MONOSPACE aralığı verir, textLength dışını almaz', () => {
      setCodeBlocksEnabled(true);
      assert.deepEqual(getModCodeBlockRanges('```x``` ```y```', 7), [
        { start: 0, length: 7, style: BodyRange.Style.MONOSPACE },
      ]);
    });
  });

  describe('checkCustomCss', () => {
    it('düz CSS kabul edilir', () => {
      assert.isUndefined(checkCustomCss('body { color: red; }'));
    });

    it('dışarıya istek atabilen her şey reddedilir', () => {
      for (const css of [
        'a { background: url(https://x) }',
        'a { background: URL (x) }',
        '@import "x.css";',
        'a { background: image-set("x" 1x) }',
        'a { background: u\\72l(x) }',
      ]) {
        assert.isString(checkCustomCss(css), css);
      }
    });

    it('çok büyük dosya reddedilir', () => {
      assert.isString(checkCustomCss('a'.repeat(300 * 1024)));
    });
  });

  describe('flag overrides', () => {
    afterEach(() => setModFlagOverrides({}));

    it('sadece güvenli bayraklar ve boolean değerler alınır', () => {
      setModFlagOverrides({
        'desktop.loggingErrorToasts': true,
        'desktop.internalUser': true,
        'desktop.heapSizeWarning': 'yes',
      });
      assert.isTrue(getModFlagOverride('desktop.loggingErrorToasts'));
      assert.isUndefined(getModFlagOverride('desktop.internalUser'));
      assert.isUndefined(getModFlagOverride('desktop.heapSizeWarning'));
    });
  });

  it('hostOf yol ve sorguyu atar', () => {
    assert.equal(
      hostOf('https://user:pw@cdn.signal.org:443/a/b?token=1'),
      'cdn.signal.org'
    );
    assert.equal(hostOf('file:///C:/x'), 'file:');
    assert.equal(hostOf('::'), '(geçersiz)');
  });

  it('estimateIpcSize içerik değil boyut döner', () => {
    assert.equal(estimateIpcSize(['abc', new Uint8Array(10), { a: 1 }]), 20);
  });

  it('pushBounded en eskiyi atar', () => {
    const list = [1, 2, 3];
    pushBounded(list, 4, 3);
    assert.deepEqual(list, [2, 3, 4]);
  });

  it('redactSecrets gizli alanları gizler', () => {
    assert.deepEqual(
      redactSecrets({ 'security.pin-hash': 'x', theme: 'a', n: [{ salt: 1 }] }),
      {
        'security.pin-hash': '[gizlendi]',
        theme: 'a',
        n: [{ salt: '[gizlendi]' }],
      }
    );
  });
});
