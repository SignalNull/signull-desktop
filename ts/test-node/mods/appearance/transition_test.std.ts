// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  dropIndex,
  edgeSpeed,
  lerpFrame,
  lerpValue,
  moveItem,
  parseTranslate,
  reorderSubset,
} from '../../../mods/appearance/transition.std.ts';
import {
  getModReducedMotion,
  setStudioCalm,
  subscribeModReducedMotion,
} from '../../../mods/appearance/hooks.std.ts';

describe('mods/appearance/motion', () => {
  it('kesilen geçişin ara karesini hesaplar', () => {
    assert.strictEqual(lerpValue('-100% 0px', '0% 0px', 0.25), '-75% 0px');
    assert.strictEqual(lerpValue(0.5, 1, 0.5), 0.75);
    assert.isUndefined(lerpValue('-100% 0px', '0px 0px', 0.5));
    assert.deepEqual(
      lerpFrame(
        { translate: '32px 0px', opacity: 0.5, easing: 'linear' },
        { translate: '0px 0px', opacity: 1 },
        0.5
      ),
      { translate: '16px 0px', opacity: 0.75 }
    );
  });

  it('translate değerini okur', () => {
    assert.deepEqual(parseTranslate('none'), [0, 0]);
    assert.deepEqual(parseTranslate('12px'), [12, 0]);
    assert.deepEqual(parseTranslate('0px -76.5px'), [0, -76.5]);
  });

  it('sürüklemede hedef sırayı ve yeni sırayı bulur', () => {
    const centers = [10, 30, 50, 70];
    assert.strictEqual(dropIndex(centers, 0, 2, 22), 0);
    assert.strictEqual(dropIndex(centers, 0, 15, 35), 1);
    assert.strictEqual(dropIndex(centers, 0, 60, 80), 3);
    assert.strictEqual(dropIndex(centers, 3, -5, 15), 0);
    // Büyük öğe küçük son öğenin ötesine geçemese de yer değiştirir.
    assert.strictEqual(dropIndex([50, 150, 190], 1, 179, 276), 2);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  });

  it('süzülmüş sabit listede gizli öğeler yerinde kalır', () => {
    assert.deepEqual(reorderSubset(['a', 'x', 'b', 'c'], ['c', 'a', 'b']), [
      'c',
      'x',
      'a',
      'b',
    ]);
  });

  it('kenar kaydırma hızı', () => {
    assert.strictEqual(edgeSpeed(200, 0, 400), 0);
    assert.isBelow(edgeSpeed(2, 0, 400), 0);
    assert.isAbove(edgeSpeed(398, 0, 400), 0);
    assert.strictEqual(edgeSpeed(-50, 0, 400), -14);
  });

  it('Sade profil Signal hareket kancasını da kapsar', () => {
    let calls = 0;
    const off = subscribeModReducedMotion(() => {
      calls += 1;
    });
    setStudioCalm(true);
    assert.isTrue(getModReducedMotion());
    setStudioCalm(false);
    off();
    assert.strictEqual(calls, 2);
  });
});
